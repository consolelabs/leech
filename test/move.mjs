// The browser's half of move.py: opens the chat it's given, goes on with it, and saves it again.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { certificate, click, close, dir, enter, folder, here, launch, openPort, openTab, page, refresh, saved, shot, shows, sleep, tell, until, use } from './harness.mjs'

const [from, to, KEY] = process.argv.slice(2)
const seen = [], script = [], delta = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] })
const says = text => [delta({ content: text }), delta({}, 'stop')]
const uses = (...calls) => [delta({ tool_calls: calls.map(([name, input], index) => ({ index, id: 'b' + seen.length + index, type: 'function', function: { name, arguments: JSON.stringify(input) } })) }), delta({}, 'tool_calls')]
const glm = createServer(certificate('api.z.ai'), async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '' }
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  let body = ''
  for await (const part of req) body += part
  seen.push(JSON.parse(body))
  res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
  for (const e of [...(script.shift() ?? says('off script')), '[DONE]']) res.write('data: ' + (typeof e === 'string' ? e : JSON.stringify(e)) + '\n\n')
  res.end()
}).listen(0, '127.0.0.1')
await new Promise(r => glm.on('listening', r))

const downloads = join(dir, 'downloads')
mkdirSync(downloads)
const downloaded = name => until(name, () => existsSync(join(downloads, name)) && readFileSync(join(downloads, name)))
const give = (bytes, name) => page(`(() => {
  const d = new DataTransfer()
  d.items.add(new File([Uint8Array.from(atob('${bytes.toString('base64')}'), c => c.charCodeAt(0))], ${JSON.stringify(name)}))
  const f = document.querySelector('#file')
  f.files = d.files
  return void f.onchange()
})()`)
const hand = spawn(join(here, '../dist/leech-hand'), ['--port', await openPort(), folder, join(here, '../dist')], { stdio: ['ignore', 'ignore', 'pipe'] })
const link = await new Promise((ok, fail) => { let out = ''; hand.on('exit', c => fail(new Error('hand exited ' + c + ' ' + out))); hand.stderr.on('data', d => { out += d; const m = out.match(/http:\S+/); if (m) ok(m[0]) }) })
const token = link.split('#')[1]

await launch('MAP api.z.ai 127.0.0.1:' + glm.address().port)
try {
  use(await openTab(link))
  await shows('laptop ')
  await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
  await enter('GLM', KEY)

  // Something that isn't a chat changes nothing.
  await give(Buffer.from('not a chat'), 'odd.leech')
  await shows("odd.leech isn't a saved chat")

  // The terminal's chat. Its command was approved and running when it was saved, and nothing happens with it here.
  await give(readFileSync(from), 'chat.leech')
  await shows('moved here')
  await shows('Where should this chat work now?')
  await shows('It may have run, fully or in part.')
  await sleep(1000)
  assert.equal(seen.length, 0, 'opening a chat asks no model')
  assert.deepEqual(readdirSync(folder).filter(f => f !== '.leech'), [], 'and runs nothing')
  await shot('move-place')
  // Its tools have nowhere to go until a hand is picked. The model hears that, and nobody is asked.
  script.push(uses(['computer_shell', { command: 'touch early.txt' }]), says('Nothing to work with.'))
  await tell('Look around')
  await shows('Nothing to work with.')
  assert.match(seen[0].messages.at(-1).content[0]?.text ?? seen[0].messages.at(-1).content, /computer_ don't work for now/)
  assert.match(seen[1].messages.at(-1).content, /No computer is connected/)
  await saved()
  await page('[...document.querySelectorAll("button")].find(b => b.textContent.startsWith("On laptop, in ")).click()')
  await shows('Its computer tools now work on laptop')
  await refresh()
  await shows('Its computer tools now work on laptop')
  assert.ok(!await page('document.body.innerText.includes("Where should this chat work now?")'))

  // From here on they work, still after a yes, and with the names the chat began with.
  script.push(uses(['computer_shell', { command: 'echo here > browser.txt; cat browser.txt' }], ['computer_edit_file', { path: 'new.txt', old_text: '', new_text: 'made' }]), says('Both done.'))
  await tell('Work')
  await shows('shell on laptop')
  await shows('new.txt (new file)')
  assert.deepEqual(readdirSync(folder).filter(f => f !== '.leech'), [])
  await shot('move-works')
  await click('Run'); await click('Change it')
  await shows('Both done.')
  assert.deepEqual(readdirSync(folder).filter(f => f !== '.leech').sort(), ['browser.txt', 'new.txt'])
  assert.deepEqual(seen[2].tools, seen[0].tools)
  assert.deepEqual(seen[3].messages.slice(0, seen[2].messages.length), seen[2].messages)
  assert.ok(JSON.stringify(seen[2].messages.at(-1)).includes('computer called laptop, in the folder ' + realpathSync(folder)))
  await saved()

  // So does a script, which calls them by those names too.
  script.push(uses(['script', { code: "return (await tools.computer_shell({ command: 'echo by script | tee script.txt' })).trim().toUpperCase()" }]), says('Script done.'))
  await tell('Script it')
  await shows('from the script')
  assert.ok(!existsSync(join(folder, 'script.txt')))
  await click('Run')
  await shows('Script done.')
  assert.equal(seen.at(-1).messages.at(-1).content, 'BY SCRIPT')
  await saved()

  // A chat that began here, with a file of its own, saved while a command waits for a yes.
  await click('New chat')
  await until('new chat', () => page('document.querySelector("#log").children.length === 0 && document.body.innerText.includes("laptop ")').catch(() => false))
  script.push(uses(['write_file', { path: 'plan.md', text: 'step one' }], ['laptop_shell', { command: 'touch waiting.txt' }]))
  await tell('Plan & go!')
  await shows('Saved plan.md.')
  await shows('waiting.txt')
  await page('document.querySelector("#text").value = "/export"; document.querySelector("#say").requestSubmit()')
  await shows('Saved to your downloads.')
  const bytes = await downloaded('plan-go.leech')
  for (const secret of [KEY, token]) assert.ok(!bytes.includes(secret), 'no key and no way to a hand')
  assert.ok(!existsSync(join(folder, 'waiting.txt')))
  writeFileSync(to, bytes)
  assert.deepEqual(page.problems, [])
} finally { hand.kill(); close(); glm.close(); glm.closeAllConnections() }
