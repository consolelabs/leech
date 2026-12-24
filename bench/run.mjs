// Times leech on workload W of nanocode's durability benchmark. See README.md.
//   node bench/run.mjs [--turns 1,10,100,250] [--long 1000,6400] [--repeats 3] [--rivals DIR] [--only fx] [--out FILE]
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { cpus, release, tmpdir, totalmem } from 'node:os'
import { extname, join } from 'node:path'
import assert from 'node:assert/strict'
import { ANSWER, TOOL_OUTPUT, prompt } from './w.js'

const here = import.meta.dirname, root = join(here, '..'), dir = mkdtempSync(join(tmpdir(), 'leech-bench-'))
const flags = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map(f => f.trim().split(/[ =]+/)))
const sizes = s => s.split(',').filter(Boolean).map(Number)
const REPEATS = Number(flags.repeats ?? 3), WINDOW = 200_000
// Past the window a chat can't go on unless it is shortened, which leech can't do. Those sizes run with no limit.
const CELLS = [...sizes(flags.turns ?? '1,10,100,250').map(turns => ({ turns, window: WINDOW })), ...sizes(flags.long ?? '1000,6400').map(turns => ({ turns, window: 0 }))]
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const say = (...words) => console.error(...words)
const exe = join(dir, 'leech-bench')

// ---- checks: the last request must hold exactly the chat the workload describes

function check(request, turns, reopened) {
  const body = JSON.parse(request), want = []
  const text = t => [{ type: 'text', text: t }]
  for (let t = 0; t < turns; t++) {
    want.push({ role: 'user', content: text(prompt(t)) },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_' + t, name: 'read', input: { path: 'docs/settlement-notes.txt' } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_' + t, content: TOOL_OUTPUT }] })
    if (reopened || t < turns - 1) want.push({ role: 'assistant', content: text(ANSWER) })
  }
  if (reopened) want.push({ role: 'user', content: text(prompt(turns)) })
  assert.deepEqual(body.messages, want)
}

// ---- arms. Each returns { run, reopen } in the same units: ms and bytes.

const timed = (command, args) => { // peak memory, from macOS's time
  const r = spawnSync('/usr/bin/time', ['-l', command, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error(command + ' ' + args.join(' ') + '\n' + r.stderr.slice(-3000))
  return { out: JSON.parse(r.stdout.trim().split('\n').at(-1)), peak_mb: Number(r.stderr.match(/(\d+)\s+maximum resident/)[1]) / 1048576 }
}
const bytesIn = path => readdirSync(path, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).reduce((n, f) => n + statSync(join(f.parentPath, f.name)).size, 0)
function stats(turn_ms) {
  const s = [...turn_ms].sort((a, b) => a - b), at = p => s[Math.max(0, Math.ceil(p * s.length) - 1)]
  return { turn_ms: s.reduce((a, b) => a + b, 0) / s.length, turn_ms_p50: at(0.5), turn_ms_p99: at(0.99) }
}

function native(save) {
  return async ({ turns, window }, work) => {
    const dump = join(work, 'request.json'), store = join(work, 'rows')
    const { out, peak_mb } = timed(exe, ['--turns', turns, '--window', window, '--dump', dump, ...(save ? ['--store', store] : [])].map(String))
    assert.equal(out.overflow_turn, null)
    assert.equal(out.rows, 4 * turns + 1)
    check(readFileSync(dump, 'utf8'), turns, false)
    const run = { ...stats(out.turn_ns.map(n => n / 1e6)), request_ms: out.request_ns / 1e6 / turns, rows: out.rows, row_bytes: out.row_bytes, max_tokens: out.max_tokens, peak_mb }
    if (!save) return { run }
    run.stored_bytes = bytesIn(store)
    const from = performance.now()
    const first = await new Promise((ok, fail) => {
      const p = spawn(exe, ['--mode', 'reopen', '--turns', turns, '--store', store, '--dump', dump].map(String))
      let line = '', at
      p.stdout.on('data', d => { at ??= performance.now() - from; line += d })
      p.on('close', code => code === 0 ? ok({ ...JSON.parse(line), at }) : fail(new Error('reopen failed')))
    })
    check(readFileSync(dump, 'utf8'), turns, true)
    return { run, reopen: { load_ms: first.load_ns / 1e6, replay_ms: first.replay_ns / 1e6, first_request_ms: first.first_request_ns / 1e6, from_start_ms: first.at } }
  }
}

function browser(save) {
  return async ({ turns, window }, work) => {
    const profile = join(work, 'profile')
    let result
    await inChrome(profile, async page => {
      const out = await page('bench.run(' + [turns, save, window] + ')')
      assert.equal(out.overflow_turn, null)
      check(await page('bench.request()'), turns, false)
      result = { run: { ...stats(out.turn_ms), request_ms: out.request_ms / turns, rows: out.rows, row_bytes: out.row_bytes, max_tokens: out.max_tokens } }
    })
    if (save) await inChrome(profile, async page => {
      result.reopen = await page('bench.reopen(' + turns + ')')
      check(await page('bench.request()'), turns, true)
    })
    return result
  }
}

/// Another agent, through nanocode's own driver. rivals.sh sets these up.
function rival(command, arm, save) {
  return async ({ turns }, work) => {
    const store = join(work, 'rival'), args = mode => [...command.slice(1), '--arm', arm, '--mode', mode, '--turns', turns, '--work', store].map(String)
    const { out, peak_mb } = timed(command[0], args('run'))
    // Two requests a turn, none refused: so it kept the whole chat, as leech does. fx's driver doesn't count requests,
    // and fx shortens a chat of 250 turns, so how often it did is kept with the result.
    if (!arm.startsWith('fx')) { assert.equal(out.model_requests, 2 * turns); assert.equal(out.overflows, 0); assert.equal(out.compactions ?? 0, 0) }
    const run = { turn_ms: out.turn_ms_mean, turn_ms_p50: out.turn_ms_p50, turn_ms_p99: out.turn_ms_p99, max_tokens: out.max_input_tokens, stored_bytes: out.disk_bytes_after_close, peak_mb, compactions: out.compactions || undefined }
    if (!save) return { run }
    const back = timed(command[0], args('resume')).out
    return { run, reopen: { first_request_ms: back.resume_ms } }
  }
}
const drivers = join(flags.rivals ?? '', 'bench'), pi = ['node', '--expose-gc', join(drivers, 'pi-driver/drive.mjs')], fx = ['node', '--expose-gc', join(drivers, 'fx-driver/drive.mjs')], nanocode = [join(drivers, 'nanocode-driver/bin/nanocode-driver')]

// ---- Chrome

const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm' }
const site = createServer((req, res) => {
  const name = req.url.slice(1), at = { 'bench.html': here, 'bench.js': here, 'w.js': here, 'chat.js': join(here, '../page'), 'leech.wasm': dir }[name]
  if (!at) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': types[extname(name)] }).end(readFileSync(join(at, name)))
}).listen(0, '127.0.0.1')
await new Promise(r => site.on('listening', r))

async function inChrome(profile, use) {
  const p = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--use-mock-keychain', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const closed = new Promise(r => p.on('exit', r))
  try {
    const devtools = await new Promise(ok => { let out = ''; p.stderr.on('data', d => { out += d; const m = out.match(/ws:\/\/([^/]+)/); if (m) ok(m[1]) }) })
    const tab = await (await fetch('http://' + devtools + '/json/new?about:blank', { method: 'PUT' })).json()
    const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map()
    let id = 0
    await new Promise(r => ws.onopen = r)
    let loaded
    const load = new Promise(r => loaded = r)
    ws.onmessage = m => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); if (d.method === 'Page.loadEventFired') loaded() }
    const send = (method, params) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
    const page = async expression => {
      const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (!result) throw new Error('Chrome went away')
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description)
      return result.result.value
    }
    await send('Page.enable')
    // An answer asked for while the page is still changing never comes, so wait for it to load.
    await send('Page.navigate', { url: 'http://127.0.0.1:' + site.address().port + '/bench.html' })
    await load
    while (!await page('!!window.bench')) await new Promise(r => setTimeout(r, 20))
    await use(page)
    // Quit properly, so the profile is complete when it is opened again.
    const version = await (await fetch('http://' + devtools + '/json/version')).json()
    const whole = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise(r => whole.onopen = r)
    whole.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
    await closed
  } finally { p.kill('SIGKILL') }
}

// ---- run everything

const ARMS = {
  'leech, nothing stored': native(false),
  'leech + clot.file': native(true),
  'leech.wasm, nothing stored': browser(false),
  'leech.wasm + IndexedDB': browser(true),
}
const RIVALS = flags.rivals ? {
  'nanocode, nothing stored': rival(nanocode, 'nc-mem', false),
  'nanocode + SQLite': rival(nanocode, 'nc-gatelog-sqlite-strict', true),
  'fx, nothing stored': rival(fx, 'fx-mem', false),
  'fx + files': rival(fx, 'fx-durable', true),
  'pi-durable, nothing stored': rival(pi, 'pi-mem', false),
  'pi-durable + SQLite': rival(pi, 'pi-sqlite-strict', true),
  'pi-durable + JSONL': rival(pi, 'pi-jsonl-strict', true),
} : {}
const base = arm => arm.replace(/ \+ .*/, ', nothing stored')

try {
  execFileSync('blood', ['build', 'leech.bench.main', '--release', '-o', exe], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
  execFileSync('blood', ['build', 'leech.web.chat_open', '--target', 'wasm32-unknown-unknown', '--emit', 'cdylib', '--release', '-o', join(dir, 'leech.wasm')], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })

  const results = []
  for (const cell of CELLS) for (let repeat = 0; repeat < REPEATS; repeat++) {
    // The others would shorten a chat this long, so there is nothing to compare.
    const arms = cell.window ? { ...ARMS, ...RIVALS } : ARMS, names = Object.keys(arms).filter(a => a.startsWith(flags.only ?? ''))
    for (let i = 0; i < names.length; i++) { // another arm goes first each time
      const arm = names[(i + repeat) % names.length], work = mkdtempSync(join(dir, 'w-'))
      say(cell.turns + ' turns, repeat ' + (repeat + 1) + ': ' + arm)
      results.push({ arm, ...cell, repeat, ...await arms[arm](cell, work) })
      rmSync(work, { recursive: true, force: true })
    }
  }

  const median = list => { const s = list.filter(x => x !== undefined).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : undefined }
  const show = x => x === undefined ? '' : x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2)
  const table = (title, columns) => {
    console.log('\n### ' + title + '\n\n| Turns | | ' + columns.map(c => c[0]).join(' | ') + ' |\n|---:|---|' + columns.map(() => '---:|').join(''))
    for (const { turns } of CELLS) for (const arm of Object.keys({ ...ARMS, ...RIVALS })) {
      const mine = results.filter(r => r.turns === turns && r.arm === arm), values = columns.map(([, get]) => show(median(mine.map(get))))
      if (values.some(Boolean)) console.log('| ' + turns + ' | ' + arm + ' | ' + values.join(' | ') + ' |')
    }
  }
  const beside = r => r.reopen && results.find(o => o.arm === base(r.arm) && o.turns === r.turns && o.repeat === r.repeat)
  table('Opening a saved chat, ms', [['From process start', r => r.reopen?.from_start_ms], ['From opening the store', r => r.reopen?.first_request_ms], ['Of that, loading', r => r.reopen?.load_ms], ['Of that, replaying rows', r => r.reopen?.replay_ms], ['Before that, starting the wasm', r => r.reopen?.wasm_ms]])
  table('One turn, ms', [['Mean', r => r.run.turn_ms], ['p50', r => r.run.turn_ms_p50], ['p99', r => r.run.turn_ms_p99], ['Cost of saving', r => beside(r) && r.run.turn_ms - beside(r).run.turn_ms], ['Building requests', r => r.run.request_ms]])
  table('Space', [['Stored bytes per turn', r => r.run.stored_bytes && r.run.stored_bytes / r.turns], ['Peak memory, MB', r => r.run.peak_mb], ['Last request, thousand tokens', r => r.run.max_tokens && r.run.max_tokens / 1000]])

  const machine = { cpu: cpus()[0].model, memory_gb: totalmem() / 2 ** 30, darwin: release(), node: process.version, chrome: execFileSync(chrome, ['--version'], { encoding: 'utf8' }).trim(), blood: execFileSync('blood', ['--version'], { encoding: 'utf8' }).trim() }
  const out = flags.out ?? join(here, 'results.json')
  writeFileSync(out, JSON.stringify({ machine, repeats: REPEATS, results }, null, 1) + '\n')
  say('\nEvery run is in ' + out)
} finally {
  site.close()
  rmSync(dir, { recursive: true, force: true })
}
