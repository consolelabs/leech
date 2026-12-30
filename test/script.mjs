// Scripts on the real page, in headless Chrome, with a stand-in for Claude.
// Run ./build.sh first, then: node test/script.mjs
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { certificate, click, close, enter, folder, here, launch, openPort, openTab, page, refresh, shot, shows, sleep, tell, until, use } from './harness.mjs'

const seen = []
const uses = code => [{ type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_' + seen.length, name: 'script', input: {} } }, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify({ code }) } }, { type: 'content_block_stop', index: 0 }]
const say = text => [{ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }, { type: 'content_block_stop', index: 0 }]
const script = [
  () => uses(`await tools.write_file({ path: 'list.md', text: 'one two' })
const words = (await tools.read_file({ path: 'list.md' })).split(' ')
const out = await Promise.all(words.map(w => tools.laptop_shell({ command: 'echo ' + w + ' >> ran; echo ' + w + '-done' })))
await tools.laptop_shell({ command: 'echo last >> ran; sleep 2; echo ' + out.length })
return out.map(o => o.trim()).join('+') + ' ' + ['fetch', 'document', 'postMessage', 'indexedDB'].filter(n => n in globalThis).length`),
  () => say('Both are done.'),
  () => uses("await tools.laptop_shell({ command: 'echo a >> no' }); await tools.laptop_shell({ command: 'echo b >> no' })"),
  () => say('As you like.'),
  () => uses("for (const n of [1, 2]) { try { await tools.laptop_shell({ command: 'echo ' + n + ' >> stop; sleep 60' }) } catch {} }"),
  () => say('Stopped it.'),
  () => uses("return (await tools.laptop_shell({ command: 'echo q >> quick; sleep 1; echo quick-done' })).trim()"),
  () => say('It was quick.'),
  () => uses('for (;;) {}'),
  () => say('That one never ended.'),
]
const claude = createServer(certificate('api.anthropic.com'), async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '' }
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  let body = ''
  for await (const part of req) body += part
  const events = script[seen.length]()
  seen.push(JSON.parse(body))
  res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
  const all = [{ type: 'message_start', message: { id: 'msg', type: 'message', role: 'assistant', content: [] } }, ...events, { type: 'message_delta', delta: { stop_reason: events[0].content_block.type === 'text' ? 'end_turn' : 'tool_use' }, usage: { output_tokens: 1 } }, { type: 'message_stop' }]
  res.end(all.map(e => 'event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n').join(''))
}).listen(0, '127.0.0.1')
await new Promise(r => claude.on('listening', r))

const hand = spawn(join(here, '../dist/leech-hand'), ['--port', await openPort(), folder, join(here, '../dist')], { stdio: ['ignore', 'ignore', 'pipe'] })
const link = await new Promise((ok, fail) => { let out = ''; hand.on('exit', c => fail(new Error('hand exited ' + c + ' ' + out))); hand.stderr.on('data', d => { out += d; const m = out.match(/http:\S+/); if (m) ok(m[0]) }) })
const ran = name => existsSync(join(folder, name)) ? readFileSync(join(folder, name), 'utf8') : ''
const answer = () => seen.at(-1).messages.at(-1).content[0]
const asking = n => until(n + ' calls ask', () => page('[...document.querySelectorAll("button")].filter(b => b.textContent === "Run").length === ' + n).catch(() => false))
try {
  await launch('MAP api.anthropic.com 127.0.0.1:' + claude.address().port)
  use(await openTab(link))
  await shows('laptop ')
  await enter('Claude', 'sk-test-not-a-real-key')

  // Notes in the tab need no yes. Then two calls ask at once, and nothing has run.
  await tell('Do both')
  await shows('from the script')
  await asking(2)
  assert.equal(seen[0].tools.at(-1).name, 'script')
  assert.equal(ran('ran'), '')
  await shot('script-asks')
  // Refreshed after one of the two, and while the last one runs.
  await click('Run')
  await until('it ran', () => ran('ran') === 'one\n')
  await asking(1)
  await refresh()
  await asking(1)
  await click('Run')
  await until('both ran', () => ran('ran') === 'one\ntwo\n')
  await asking(1)
  await refresh()
  await asking(1)
  await click('Run')
  await until('the last one runs', () => ran('ran').endsWith('last\n'))
  await refresh()
  await shows('Both are done.')
  assert.equal(ran('ran'), 'one\ntwo\nlast\n', 'nothing ran twice')
  assert.deepEqual(answer(), { type: 'tool_result', tool_use_id: 'toolu_0', content: 'one-done+two-done 0' })
  assert.equal(seen[1].messages.length, 3)

  // A no ends it.
  await tell('And this')
  await asking(1)
  await click('Run')
  await until('the first ran', () => ran('no') === 'a\n')
  await asking(1)
  await click("Don't")
  await shows('As you like.')
  assert.equal(ran('no'), 'a\n')
  assert.ok(answer().is_error && answer().content.startsWith('The script was ended. The user turned down one of its calls.') && answer().content.includes('echo a >> no'))

  // So does Stop, though the script would have carried on.
  await tell('Go')
  await asking(1)
  await click('Run')
  await until('it runs', () => ran('stop'))
  await shows('Running')
  await page('[...document.querySelectorAll(".tool button")].find(b => b.textContent === "Stop").click()')
  await shows('Stopped it.')
  assert.equal(ran('stop'), '1\n')
  assert.ok(answer().content.includes('The user stopped it.'))

  // The first answer counts, also when the other button is clicked before the page is drawn again.
  await tell('Quick')
  await asking(1)
  await page('for (const words of ["Run", "Don\'t"]) [...document.querySelectorAll("button")].find(b => b.textContent === words).click()')
  await shows('It was quick.')
  assert.equal(ran('quick'), 'q\n')
  assert.deepEqual(answer(), { type: 'tool_result', tool_use_id: answer().tool_use_id, content: 'quick-done' })

  // One that never ends is ended, and the page stays usable meanwhile.
  await tell('Try')
  await shows('That one never ended.')
  assert.ok(answer().content.includes('ran for too long'))
  await sleep(100)
  assert.deepEqual(page.problems, [])
  console.log('ok: scripts on the page asked for each call, were refreshed halfway, refused and stopped, and ran nothing twice')
} finally { hand.kill(); close(); claude.close(); claude.closeAllConnections() }
