// How much memory many open agents take. See README.md.
//   node bench/swarm.mjs [--agents 1000] [--turns 1,10] [--repeats 3] [--rivals DIR] [--only leech] [--out FILE]
// Every program opens one agent and stops, then opens the rest and stops again. In between, its memory is read
// from outside, the same way for all: macOS's physical footprint, the number Activity Monitor shows.
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const here = import.meta.dirname, root = join(here, '..'), dir = mkdtempSync(join(tmpdir(), 'leech-swarm-'))
const flags = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(f => f.trim().split(/[ =]+/)))
const AGENTS = Number(flags.agents ?? 1000), REPEATS = Number(flags.repeats ?? 3), TURNS = (flags.turns ?? '1,10').split(',').map(Number)

const FOOTPRINT = `import ctypes, sys
info = (ctypes.c_uint64 * 40)()
assert ctypes.CDLL('/usr/lib/libproc.dylib').proc_pid_rusage(int(sys.argv[1]), 4, info) == 0
print(info[9])`
const footprint = pid => Number(execFileSync('python3', ['-c', FOOTPRINT, String(pid)], { encoding: 'utf8' }))

const leech = join(dir, 'leech-bench')
execFileSync('blood', ['build', 'leech.bench.main', '--release', '-o', leech], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
execFileSync('blood', ['build', 'leech.web.chat_open', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--release', '-o', join(dir, 'leech.wasm')], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
const at = join(flags.rivals ?? '', 'bench'), rival = (command, arm) => (turns, work) => [...command, '--arm', arm, '--mode', 'idle', '--turns', turns, '--work', work]
const nanocode = [join(at, 'nanocode-driver/bin/nanocode-driver')], node = driver => ['node', '--expose-gc', join(at, driver, 'drive.mjs')]
const ours = (...more) => (turns, work) => [leech, '--mode', 'swarm', '--agents', AGENTS, '--turns', turns, ...more.map(m => m ?? work)]
const ARMS = {
  'leech, not saved': ours(),
  'leech, saved': ours('--store', null),
  'leech.wasm in Node, not saved': turns => ['node', '--expose-gc', join(here, 'swarm-wasm.mjs'), join(dir, 'leech.wasm'), AGENTS, turns],
  ...(flags.rivals && {
    'nanocode, not saved': rival(nanocode, 'nc-mem'),
    'nanocode, SQLite': rival(nanocode, 'nc-gatelog-sqlite-strict'),
    'fx, not saved': rival(node('fx-driver'), 'fx-mem'),
    'fx, files': rival(node('fx-driver'), 'fx-durable'),
    'pi-durable, not saved': rival(node('pi-driver'), 'pi-mem'),
    'pi-durable, SQLite': rival(node('pi-driver'), 'pi-sqlite-strict'),
  }),
}

function measure(command) {
  return new Promise((ok, fail) => {
    const p = spawn(command[0], command.slice(1).map(String), { stdio: ['pipe', 'ignore', 'pipe'], env: { ...process.env, BENCH_HOLD: '1', BENCH_IDLE_K: String(AGENTS) } })
    const seen = {}
    let said = '', began
    p.stderr.on('data', d => {
      said += d
      for (const what of ['one', 'all']) if (!(what in seen) && said.includes('hold ' + what + '\n')) {
        seen[what] = 0
        if (what === 'all') seen.seconds = (performance.now() - began) / 1000
        // Whatever was just freed gets a moment to go back to the system.
        setTimeout(() => { seen[what] = footprint(p.pid); began = performance.now(); what === 'all' ? p.stdin.end('\n') : p.stdin.write('\n') }, 1500)
      }
    })
    p.on('exit', code => 'all' in seen && !code ? ok(seen) : fail(new Error(command.join(' ') + ' exited ' + code + '\n' + said.slice(-2000))))
  })
}

const results = []
const middle = list => list.sort((a, b) => a - b)[list.length >> 1]
for (const turns of TURNS) for (const [arm, command] of Object.entries(ARMS)) {
  if (flags.only && !arm.startsWith(flags.only)) continue
  const runs = []
  for (let i = 0; i < REPEATS; i++) {
    const work = join(dir, 'work')
    rmSync(work, { recursive: true, force: true })
    try { runs.push(await measure(command(turns, work))) } catch (e) { console.error(e.message); break }
  }
  if (!runs.length) continue
  const each = runs.map(r => (r.all - r.one) / AGENTS / 1024)
  const row = { arm, turns, agents: AGENTS, kib_each: +middle([...each]).toFixed(1), kib_each_runs: each.map(n => +n.toFixed(1)), one_mb: +(middle(runs.map(r => r.one)) / 2 ** 20).toFixed(1), all_mb: +(middle(runs.map(r => r.all)) / 2 ** 20).toFixed(1), seconds: +middle(runs.map(r => r.seconds)).toFixed(1) }
  results.push(row)
  console.log(JSON.stringify(row))
}
if (flags.out) writeFileSync(flags.out, JSON.stringify(results, null, 1) + '\n')
rmSync(dir, { recursive: true, force: true })
