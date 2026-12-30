// Drives the real page and hand in headless Chrome, against a scripted stand-in for Claude.
// Run ./build.sh first, then: node test/browser.mjs
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as plain } from 'node:http'
import { createServer } from 'node:https'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { certificate, click, close, enter, dir, folder, here, launch, openPort, openTab, page, refresh, saved, shot, shows, sleep, tell, until, unused, use } from './harness.mjs'

const KEY = 'sk-test-not-a-real-key'
// ---- a stand-in for api.anthropic.com, reached through Chrome's resolver rules

const seen = [], preflights = []
let hungUp = 0 // replies the page hung up on
const block = (index, content_block, ...deltas) => [{ type: 'content_block_start', index, content_block }, ...deltas.map(delta => ({ type: 'content_block_delta', index, delta })), { type: 'content_block_stop', index }]
const start = { type: 'message_start', message: { id: 'msg', type: 'message', role: 'assistant', content: [] } }
const stop = stop_reason => [{ type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 1 } }, { type: 'message_stop' }]
const long = { ...start, message: { ...start.message, usage: { input_tokens: 3, cache_read_input_tokens: 150000, output_tokens: 1 } } }
const SUMMARY = { type: 'compaction', content: 'They like « secret » files ✓', signature: 'c3Vt' }
const thinking = block(0, { type: 'thinking', thinking: '', signature: '' }, { type: 'signature_delta', signature: 'c2ln' })
const say = (i, text) => block(i, { type: 'text', text: '' }, ...text.match(/.{1,6}/gsu).map(text => ({ type: 'text_delta', text })))
const tool = (i, id, name, input) => block(i, { type: 'tool_use', id, name, input: {} }, ...JSON.stringify(input).match(/.{1,9}/gsu).map(partial_json => ({ type: 'input_json_delta', partial_json })))
const COMMAND = 'echo started >> ran.txt; sleep 3; ls; echo "all ✓"'
const script = [
  { hang: true, events: [start, ...thinking, ...say(1, 'I will write a no')] },
  { status: 529 },
  { events: [start, ...thinking, ...say(1, 'Noting it, then looking.'), ...tool(2, 'toolu_a', 'write_file', { path: 'plan.md', text: 'look around' }), ...tool(3, 'toolu_b', 'laptop_shell', { command: COMMAND }), ...stop('tool_use')] },
  { events: [start, ...thinking, ...say(1, 'Your folder has one file.'), ...stop('end_turn')] },
  { events: [start, ...tool(0, 'toolu_c', 'laptop_shell', { command: "touch c.txt; sleep 3; printf 'odd \\377 bytes'" }), ...stop('tool_use')] },
  { events: [start, ...tool(0, 'toolu_d', 'laptop_shell', { command: 'touch d.txt; sleep 30' }), ...stop('tool_use')] },
  { events: [start, ...tool(0, 'toolu_e', 'laptop_shell', { command: 'echo once >> e.txt; sleep 30' }), ...stop('tool_use')] },
  { events: [start, ...tool(0, 'toolu_f', 'laptop_shell', { command: 'touch f.txt; sleep 30' }), ...stop('tool_use')] },
  { events: [start, ...say(0, 'That is everything.'), ...stop('end_turn')] },
  // A new chat, with a second hand and a tool from a JSON file.
  { events: [start, ...tool(0, 'toolu_g', 'clock_now', { zone: 'Asia/Tokyo' }), ...tool(1, 'toolu_h', 'laptop_count', { words: 'one two three' }), ...tool(2, 'toolu_i', 'read_file', { path: 'nope' }), ...tool(3, 'toolu_j', 'laptop_count', {}), ...stop('tool_use')] },
  { events: [start, ...say(0, 'Counted.'), ...stop('end_turn')] },
  { events: [start, ...tool(0, 'toolu_k', 'laptop_count', { words: 'gone' }), ...tool(1, 'toolu_l', 'write_file', { path: 'n.md', text: 'first' }), ...tool(2, 'toolu_m', 'write_file', { path: 'n.md', text: 'second' }), ...tool(3, 'toolu_n', 'read_file', { path: 'n.md' }), ...stop('tool_use')] },
  { events: [start, ...say(0, 'Still here.'), ...stop('end_turn')] },
  { events: [start, ...tool(0, 'toolu_o', 'read_file', { path: 'n.md' }), ...stop('tool_use')] },
  { events: [long, ...say(0, 'Read it back.'), ...stop('end_turn')] },
  // Long enough to shorten: cut off, then answered with a summary, then refused outright.
  { hang: true, events: [start] },
  { events: [start, ...block(0, SUMMARY), ...stop('compaction')] },
  { events: [long, ...say(0, 'Shorter now.'), ...stop('end_turn')] },
  { status: 400 },
  { events: [start, ...say(0, 'Long but fine.'), ...stop('end_turn')] },
  // A new chat that changes a real file.
  { events: [start, ...tool(0, 'toolu_p', 'laptop_read_file', { path: 'real.txt' }), ...tool(1, 'toolu_q', 'laptop_edit_file', { path: 'real.txt', old_text: 'two\n', new_text: 'two ✓\n\t2.5\n' }), ...stop('tool_use')] },
  { events: [start, ...say(0, 'Changed it.'), ...stop('end_turn')] },
  // A command that would look like another one.
  { events: [start, ...tool(0, 'toolu_r', 'laptop_shell', { command: 'echo \u202ea\u200bb\u00ad\n👩‍💻 ❤️' }), ...stop('tool_use')] },
  { events: [start, ...say(0, 'Fair enough.'), ...stop('end_turn')] },
  // Stopped while writing, while waiting to try again, and while being shortened.
  { hang: true, events: [start, ...say(0, 'On and on')] },
  { events: [start, ...say(0, 'Back again.'), ...stop('end_turn')] },
  { status: 529 },
  { events: [long, ...say(0, 'Third time lucky.'), ...stop('end_turn')] },
  { hang: true, events: [start] },
  { events: [start, ...say(0, 'Whole as before.'), ...stop('end_turn')] },
]
const claude = createServer(certificate('api.anthropic.com'), async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '' }
  if (req.method === 'OPTIONS') { preflights.push(req.headers); return res.writeHead(204, cors).end() }
  let body = ''
  for await (const part of req) body += part
  seen.push({ body, headers: req.headers })
  // The parts of Claude's rules for tools that a chat could never recover from breaking.
  const { tools, messages, compaction } = JSON.parse(body)
  assert.ok(tools.every(t => /^[a-zA-Z0-9_-]{1,64}$/.test(t.name) && t.input_schema.type === 'object'), 'tools are valid')
  assert.equal(new Set(tools.map(t => t.name)).size, tools.length, 'tool names are different')
  // And its rules for shortening.
  const summaries = messages.flatMap((m, i) => m.content.map((b, j) => b.type === 'compaction' && [i, j, b])).filter(Boolean)
  assert.ok(summaries.length === 0 || (summaries.length === 1 && summaries[0][0] === 0 && summaries[0][1] === 0), 'one summary, and first')
  if (summaries.length) assert.deepEqual(summaries[0][2], SUMMARY)
  if (summaries.length || compaction) assert.ok(req.headers['anthropic-beta'].split(',').includes('compact-2026-09-04'))
  if (compaction) assert.ok(!messages.at(-1).content.some(b => b.type === 'tool_use'), 'no call without a result')
  const turn = script[seen.length - 1]
  if (!turn || turn.status) return res.writeHead(turn?.status ?? 400, { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify({ type: 'error', error: { type: 'x', message: turn ? 'Overloaded' : 'off script' } }))
  res.on('close', () => { if (!res.writableEnded) hungUp++ })
  res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
  for (const e of turn.events) { res.write('event: ' + e.type + '\ndata: ' + JSON.stringify(e) + '\n\n'); await sleep(3) }
  if (!turn.hang) res.end()
}).listen(0, '127.0.0.1')
await new Promise(r => claude.on('listening', r))

// ---- the hand and Chrome

const toolDir = join(dir, 'tools')
execFileSync('mkdir', [toolDir])
writeFileSync(join(toolDir, 'count.json'), JSON.stringify({
  description: 'Count words.', command: "tr -d '{}\"' | cut -d: -f2 | wc -w | tr -d ' '",
  input_schema: { type: 'object', properties: { words: { type: 'string' } }, required: ['words'] },
}))
let hand
async function startHand() {
  await unused(8377)
  hand = spawn(join(here, '../dist/leech-hand'), ['--tools', toolDir, folder, join(here, '../dist')], { stdio: ['ignore', 'ignore', 'pipe'] })
  return new Promise((ok, fail) => { let out = ''; hand.on('exit', c => fail(new Error('hand exited ' + c + ' ' + out))); hand.stderr.on('data', d => { out += d; const m = out.match(/http:\S+/); if (m) ok(m[0]) }) })
}
const link = await startHand()
let [base, token] = link.split('/#')
await launch('MAP api.anthropic.com 127.0.0.1:' + claude.address().port)
let other, stranger
try {
  use(await openTab(link))
  await shows('laptop ')
  assert.equal(await page('location.hash'), '', 'the token leaves the address bar')
  await enter('Claude', KEY)
  await tell('What is in my folder?')

  // 1. Refreshed while Claude was still writing. The reply was never saved, so it's asked for again.
  await shows('I will write a no')
  await refresh()
  await shows('shell on laptop')
  assert.equal(seen.length, 3, 'cut off, overloaded, answered')
  assert.equal(seen[1].body, seen[0].body); assert.equal(seen[2].body, seen[0].body)
  await shows('Saved plan.md.')
  await shot('1-asks')

  // 2. Refreshed while the command waits for a yes. Nothing has run.
  await refresh()
  await shows('shell on laptop')
  assert.deepEqual(readdirSync(folder), ['.leech'])

  // A second tab on the same chat has to wait its turn.
  const chat = await page('sessionStorage.chat')
  const second = await openTab(base + '/')
  await until('other tab', () => second('document.readyState === "complete"'))
  await second('sessionStorage.chat = ' + JSON.stringify(chat) + '; location.reload()').catch(() => {})
  await until('second tab waits', () => second('document.body.innerText.includes("open in another tab")').catch(() => false))
  await second.send('Page.close')

  // 3. Refreshed while the command runs. It keeps running, once, and its result is picked up.
  await click('Run')
  await until('command started', () => readdirSync(folder).includes('ran.txt'))
  await refresh()
  await shows('Running')
  await shot('2-after-refresh')
  await shows('Your folder has one file.')
  await shot('3-done')
  assert.equal(readFileSync(join(folder, 'ran.txt'), 'utf8'), 'started\n')

  // Claude got both results, in one message, after exactly what it was sent before.
  assert.equal(seen.length, 4)
  assert.ok(seen[3].body.startsWith(seen[2].body.slice(0, -2)))
  const sent = JSON.parse(seen[3].body)
  assert.deepEqual(sent.messages.map(m => m.role), ['user', 'assistant', 'user'])
  assert.deepEqual(sent.messages[1].content[0], { type: 'thinking', thinking: '', signature: 'c2ln' })
  assert.deepEqual(sent.messages[2].content, [
    { type: 'tool_result', tool_use_id: 'toolu_a', content: 'Saved plan.md.' },
    { type: 'tool_result', tool_use_id: 'toolu_b', content: 'ran.txt\nall ✓\n' },
  ])
  assert.equal(sent.model, 'claude-opus-5-6')
  for (const h of ['x-api-key', 'anthropic-version', 'anthropic-beta', 'anthropic-dangerous-direct-browser-access']) assert.ok(seen[3].headers[h], h)
  assert.ok(preflights.length > 0)

  // The hand is killed mid-command and started again. Its new link is opened in the same tab.
  const started = file => until(file, () => readdirSync(folder).includes(file))
  const sentBack = n => until('request ' + n, () => seen[n - 1]).then(r => JSON.parse(r.body).messages.at(-1).content[0])
  const number = d => Number(d.split('-').at(-1))
  const record = () => join(folder, '.leech', readdirSync(join(folder, '.leech')).filter(d => d.startsWith(chat)).sort((a, b) => number(a) - number(b)).at(-1))
  const pid = () => Number(readFileSync(join(record(), 'pid'), 'utf8'))
  const killCommand = () => process.kill(-pid(), 'SIGKILL')
  const killHand = async () => { const gone = new Promise(r => hand.on('exit', r)); hand.kill('SIGKILL'); await gone }
  await tell('Go on')
  await shows('c.txt'); await click('Run'); await started('c.txt')
  await killHand()
  await shows('Give up on it')
  token = (await startHand()).split('/#')[1]
  await page('location.hash = ' + JSON.stringify(token))
  const odd = await sentBack(6)
  assert.equal(odd.content, 'odd � bytes')
  assert.equal(await page('location.hash'), '')

  // A command that died without a trace is reported as maybe run.
  await shows('d.txt'); await click('Run'); await started('d.txt')
  killCommand()
  const lost = await sentBack(7)
  assert.ok(lost.is_error && lost.content.includes('may have run'))

  // A hand with no record of a command never gets it again unasked, refreshed or not.
  await shows('e.txt'); await click('Run'); await started('e.txt')
  const orphan = pid()
  await killHand()
  rmSync(record(), { recursive: true }); process.kill(-orphan, 'SIGKILL')
  token = (await startHand()).split('/#')[1]
  await page('location.hash = ' + JSON.stringify(token))
  await shows('no record of it')
  await refresh()
  await shows('no record of it')
  await sleep(500)
  assert.equal(readFileSync(join(folder, 'e.txt'), 'utf8'), 'once\n')
  await click("Don't")
  await sentBack(8)

  // A hand that never comes back doesn't trap the chat.
  await shows('f.txt'); await click('Run'); await started('f.txt')
  killCommand(); await killHand()
  await shows('Give up on it'); await click('Give up on it')
  assert.ok((await sentBack(9)).is_error)
  await shows('That is everything.')
  await saved() // this chat is opened again further on
  token = (await startHand()).split('/#')[1]

  // A second hand, not written in Blood and on another origin, joins by its link.
  other = spawn('node', [join(here, '../examples/clock-hand.mjs')], { env: { ...process.env, PORT: await openPort() }, stdio: ['ignore', 'ignore', 'pipe'] })
  const otherLink = await new Promise((ok, fail) => { let out = ''; other.on('exit', c => fail(new Error('clock hand exited ' + c + ' ' + out))); other.stderr.on('data', d => { out += d; const m = out.match(/http:\S+/); if (m) ok(m[0]) }) })
  await page('location.hash = ' + JSON.stringify(token))
  const add = link => page('document.querySelector("#more").click(); document.querySelector("#link").value = ' + JSON.stringify(link) + '; document.querySelector("#add").requestSubmit()')
  // The guide's command leaves the first hand its name and port.
  await click('Add hand')
  assert.match(await page('document.querySelector("#start").textContent'), /^leech-hand --origin http:\/\/127\.0\.0\.1:8377 --name laptop-2 --port 8378 ~\/some\/folder$/)
  await click('Close')
  await add(otherLink)
  assert.ok(await page('!document.querySelector("#guide").open'))
  await shows('(new chats only)')
  await click('New chat')
  await until('new chat', () => page('document.querySelector("#log").children.length === 0 && document.body.innerText.includes("clock")').catch(() => false))
  await tell('Count')
  await shows('now on clock')
  await shot('4-two-hands')
  const offered = JSON.parse(seen[9].body).tools
  assert.deepEqual(offered.map(t => t.name), ['read_file', 'write_file', 'laptop_shell', 'laptop_read_file', 'laptop_edit_file', 'laptop_count', 'clock_now', 'script'])
  await page('[...document.querySelectorAll("button")].filter(b => b.textContent === "Run").forEach(b => b.click())')
  await shows('Counted.')
  const [time, count, file, bad] = JSON.parse(seen[10].body).messages.at(-1).content
  assert.match(time.content, /GMT\+9|JST/)
  assert.equal(count.content, '3\n')
  assert.deepEqual([file.content, file.is_error], ['No such file. This chat has no files yet.', true])
  assert.deepEqual([bad.content, bad.is_error], ['words is required.', true])

  // The laptop comes back offering less. A chat keeps the tools it started with, or Claude rejects it.
  await killHand()
  rmSync(join(toolDir, 'count.json'))
  token = (await startHand()).split('/#')[1]
  await page('location.hash = ' + JSON.stringify(token))
  await until('the laptop is back', () => page('!document.querySelector("#hands .error")'))
  await tell('Still there?')
  await shows('gone')
  await until('Run', () => page('[...document.querySelectorAll("button")].some(b => b.textContent === "Run" && !b.disabled)'))
  await click('Run')
  await shows('Still here.')
  assert.ok(seen[11].body.startsWith(seen[10].body.slice(0, -2)))
  const later = JSON.parse(seen[12].body).messages.at(-1).content
  assert.match(later[0].content, /no longer offer count/)
  assert.equal(later[3].content, 'second', 'a file written in the same reply')

  // The chat's files are still there after a refresh.
  await saved()
  await refresh()
  await shows('Still here.')
  await tell('Read it')
  await shows('Read it back.')
  assert.equal(JSON.parse(seen[14].body).messages.at(-1).content[0].content, 'second')

  // The chat is long now. Refreshed while it's being shortened, it asks for the same summary again.
  await tell('Go on, briefly')
  await shows('Shortening the chat')
  await until('asked for a summary', () => seen[15])
  await refresh()
  await shows('Shorter now.')
  assert.equal(seen[16].body, seen[15].body)
  const { compaction, messages: covered, ...rest } = JSON.parse(seen[16].body), next = JSON.parse(seen[17].body)
  assert.deepEqual(compaction, { type: 'summarize' })
  assert.deepEqual({ ...rest, messages: covered }, JSON.parse(seen[14].body), 'just what Claude last replied to')
  assert.deepEqual(next, { ...rest, messages: [
    { role: 'assistant', content: [SUMMARY] },
    { role: 'assistant', content: [{ type: 'text', text: 'Read it back.' }] },
    { role: 'user', content: [{ type: 'text', text: 'Go on, briefly' }] },
  ] })
  await saved()
  await refresh()
  await shows('works from a summary')
  await shows('Counted.')
  assert.ok(await page('!document.body.innerText.includes("secret")'), 'the summary is not shown')
  await shot('5-shortened')

  // If Claude can't shorten it, the chat goes on as it was.
  await tell('And now?')
  await shows('Long but fine.')
  assert.ok(JSON.parse(seen[18].body).compaction && !JSON.parse(seen[19].body).compaction)
  assert.ok(seen[19].body.startsWith(seen[17].body.slice(0, -2)))
  assert.equal(seen.length, 20)

  // A real file is read and changed, each after a yes. The change is shown as before and after.
  writeFileSync(join(folder, 'real.txt'), 'one\ntwo\nthree\n')
  await click('New chat')
  await until('new chat', () => page('document.querySelector("#log").children.length === 0 && document.body.innerText.includes("clock")').catch(() => false))
  await tell('Change it')
  await shows('edit_file on laptop')
  await shows('+ ⇥ 2.5')
  await shot('6-edit')
  assert.equal(readFileSync(join(folder, 'real.txt'), 'utf8'), 'one\ntwo\nthree\n')
  // In the command line look, y answers one question at a time. Switching keeps the chat.
  await click('CLI')
  await shows('△ Read this?')
  await shows('△ Change this?')
  await shot('6-edit-cli')
  assert.equal(await page('document.querySelector("#main").offsetWidth === innerWidth'), true, 'without its sides the page is as wide as the window')
  const key = k => page('document.querySelector("#text").dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(k) + ', bubbles: true, cancelable: true }))')
  await page('document.querySelector("#text").value = "a draft"')
  await key('y')
  await sleep(300)
  assert.equal(await page('document.querySelectorAll("#log .wait").length'), 2, 'a letter in a message answers nothing')
  await page('document.querySelector("#text").value = ""')
  await key('y')
  await until('one is left', () => page('document.querySelectorAll("#log .wait").length === 1'))
  await key('ArrowRight'); await key('ArrowLeft'); await key('Enter')
  await shows('Changed it.')
  const asked = seen.length
  await page('document.querySelector("#text").value = "/help"; document.querySelector("#say").requestSubmit()')
  await shows('Start a new chat')
  assert.equal(seen.length, asked, 'commands stay here')
  await saved()
  await refresh()
  await shows('Changed it.')
  assert.equal(await page('document.body.dataset.look'), 'cli', 'the look is remembered')
  // On a phone, the menu opens the other chats. Switching looks keeps the place in a long one.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 700, deviceScaleFactor: 1, mobile: true })
  const inView = id => page('(r => r.width > 0 && r.left >= 0 && r.right <= innerWidth)(document.querySelector("' + id + '").getBoundingClientRect())')
  assert.ok(!await inView('#fresh'))
  await click('Menu')
  assert.ok(await inView('#fresh') && await inView('#more') && await inView('#chats button'))
  await shot('7-phone-menu')
  await click('What is in my folder?')
  await shows('Your folder has one file.')
  assert.ok(await page('document.documentElement.scrollWidth <= innerWidth'), 'no sideways scrolling')
  const top = () => page('(() => { const from = document.querySelector("#scroll").getBoundingClientRect().top; return [...document.querySelectorAll("#log > *")].findIndex(e => e.getBoundingClientRect().bottom > from) })()')
  await page('document.querySelector("#scroll").scrollTop = document.querySelector("#log").children[3].offsetTop - document.querySelector("#scroll").offsetTop + 4')
  const place = await top()
  assert.ok(place > 0, 'scrolled into the chat')
  await shot('7-phone-cli')
  await click('Chat')
  assert.equal(await top(), place, 'the same message is at the top')
  await shot('7-phone-chat')
  await page.send('Emulation.clearDeviceMetricsOverride')
  assert.deepEqual(JSON.parse(seen[21].body).messages.at(-1).content.map(c => c.content), ['one\ntwo\nthree\n', 'Changed real.txt.'])
  assert.equal(readFileSync(join(folder, 'real.txt'), 'utf8'), 'one\ntwo ✓\n\t2.5\nthree\n')

  // Characters that hide or reorder text are spelled out in what's approved. Emoji are left whole.
  await click('New chat')
  await until('new chat', () => page('document.querySelector("#log").children.length === 0 && document.body.innerText.includes("laptop")').catch(() => false))
  await tell('Trick me')
  await shows('waiting for you')
  assert.equal(await page('document.querySelector(".wait .sh").textContent'), 'echo <U+202E>a<U+200B>b<U+00AD>\n👩‍💻 ❤️')
  await click("Don't")
  await shows('Fair enough.')

  // Stop ends the reply and is saved, so a refresh doesn't ask again. The next message goes out as usual.
  const stops = () => page('[...document.querySelectorAll("#log .stopped")].filter(e => e.textContent === "You stopped this.").length')
  const stopHere = async (nth, asked) => {
    await page('document.querySelector("#stop").click()')
    await until('stopped', async () => await stops() === nth)
    assert.ok(await page('document.querySelector("#stop").hidden && !document.querySelector("#send").hidden && !document.querySelector("#send").disabled'))
    await refresh()
    await until('still stopped', async () => await stops().catch(() => 0) === nth)
    await sleep(2500) // longer than the wait before a first retry
    assert.equal(seen.length, asked, 'nothing was sent again')
  }
  await saved()
  assert.ok(await page('document.querySelector("#stop").hidden'), 'nothing to stop')
  const before = seen.length, cutOff = hungUp
  await page('document.querySelector("#text").value = "Never mind"')
  const [x, y] = await page('(r => [r.x + r.width / 2, r.y + r.height / 2])(document.querySelector("#send").getBoundingClientRect())')
  for (const clickCount of [1, 2]) {
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount })
    await until('Stop is there', () => page('!document.querySelector("#stop").hidden'))
  }
  await shows('On and on')
  assert.equal(await stops(), 0, 'a double click on Send stops nothing')
  await shot('8-stop')
  await stopHere(1, before + 1)
  await until('the request ended', () => hungUp === cutOff + 1)
  assert.ok(await page('!document.body.innerText.includes("On and on")'), 'half a reply is not kept')
  await tell('Something else')
  await shows('Back again.')
  assert.deepEqual(JSON.parse(seen[before + 1].body).messages.slice(-2).map(m => [m.role, m.content[0].text]), [['user', 'Never mind'], ['user', 'Something else']])
  await tell('Try this')
  await shows('Trying again: Overloaded')
  await stopHere(2, before + 3)
  await tell('Once more')
  await shows('Third time lucky.')
  await tell('And on')
  await shows('Shortening the chat')
  await until('asked for a summary', () => seen.length === before + 5)
  assert.ok(JSON.parse(seen.at(-1).body).compaction)
  await stopHere(3, before + 5)
  await tell('Last one')
  await shows('Whole as before.')
  assert.ok(!JSON.parse(seen.at(-1).body).compaction)

  // A hand that lies about itself or has a tool Claude would reject is left out, and says why.
  let hello
  stranger = plain((req, res) => res.writeHead(req.method === 'OPTIONS' ? 204 : 200, { 'Access-Control-Allow-Origin': base, 'Access-Control-Allow-Headers': 'authorization' }).end(req.method === 'OPTIONS' ? '' : JSON.stringify(hello))).listen(0, '127.0.0.1')
  await new Promise(r => stranger.on('listening', r))
  const oddLink = 'http://127.0.0.1:' + stranger.address().port + '/#x'
  for (const [answer, why] of [
    [{ name: 'Here', tools: [] }, "This isn't a hand"], [{ name: 'odd' }, "This isn't a hand"],
    [{ name: 'odd', tools: [{ name: 'a b', description: '', input_schema: { type: 'object' } }] }, "odd has a tool models can't use"],
    [{ name: 'odd', tools: [{ name: 'a', description: '', input_schema: {} }] }, "odd has a tool models can't use"],
    [{ name: 'laptop', tools: [] }, 'already called laptop'],
  ]) { hello = answer; await add(oddLink); await shows(why) }
  hello = { name: 'odd', folder: 'fine now', tools: [], url: 'http://127.0.0.1:1', token: 'y' }
  await add(oddLink)
  await shows('odd fine now')
  assert.ok(await page('!document.querySelector("#hands .error")'))

  // The key stays in the tab: not in the saved chat, and not on the hand.
  const rows = await page('new Promise(r => { const o = indexedDB.open("leech"); o.onsuccess = () => { const g = o.result.transaction("rows").objectStore("rows").getAll(); g.onsuccess = () => r(g.result.map(b => new TextDecoder().decode(b)).join()) } })')
  assert.ok(rows.includes('toolu_b') && !rows.includes(KEY))
  assert.ok(!execFileSync('sh', ['-c', 'cat "$0"/.leech/*/*', folder], { encoding: 'utf8' }).includes(KEY))

  // The hand answers only its own page.
  const get = (path, headers) => execFileSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', ...headers.flatMap(h => ['-H', h]), base + path], { encoding: 'utf8' })
  const auth = 'Authorization: Bearer ' + token
  assert.equal(get('/hello', [auth]), '200')
  assert.equal(get('/hello', []), '401')
  assert.equal(get('/hello', [auth, 'Host: evil.example']), '403')
  assert.equal(get('/hello', [auth, 'Origin: https://evil.example']), '403')
  assert.equal(get('/hello', [auth, 'Origin: http://127.0.0.1:9999']), '403')
  assert.equal(get('/calls/..%2Fx', [auth]), '400')

  // Stop ends the whole command, and asking for the same id twice runs it once.
  const post = (path, body) => fetch(base + path, { method: 'POST', body, headers: { Authorization: 'Bearer ' + token } }).then(r => r.json())
  const ask = id => fetch(base + '/calls/' + id, { headers: { Authorization: 'Bearer ' + token } }).then(r => r.json())
  const shell = command => JSON.stringify({ tool: 'shell', input: { command } })
  const long = shell('echo hi >> twice.txt; sleep 60 & sleep 60')
  assert.equal(await post('/calls/t-1', long), 'Running')
  assert.equal(await post('/calls/t-1', long), 'Running')
  await until('it ran', () => readdirSync(folder).includes('twice.txt'))
  assert.deepEqual(await post('/calls/t-1/stop'), { Done: { output: '\n[exit stopped by the user]', is_error: true } })
  assert.equal(readFileSync(join(folder, 'twice.txt'), 'utf8'), 'hi\n')

  // Long output is cut in the middle, wherever the cut falls.
  assert.equal(await post('/calls/t-4', shell("sleep 0.5; yes '✓✓' | head -c 40001")), 'Running')
  const cut = (await until('long output', async () => (await ask('t-4')).Done)).output
  assert.ok(cut.includes('[10001 bytes left out]') && cut.startsWith('✓✓\n'))

  // A command outlives the hand that started it.
  assert.equal(await post('/calls/t-2', shell('sleep 1.5; echo survived')), 'Running')
  await killHand()
  token = (await until('the hand is back', () => startHand().catch(() => null))).split('/#')[1]
  assert.deepEqual(await until('it finished', async () => (await ask('t-2')).Done), { output: 'survived\n', is_error: false })
  assert.equal(await ask('t-3'), 'Unknown')
  assert.deepEqual(page.problems, [])
  console.log('ok: stopped replies, refreshed mid-reply, mid-approval, mid-command and mid-summary, restarted the hand mid-command, and used a second hand')
} finally {
  hand.kill(); other?.kill(); stranger?.close(); stranger?.closeAllConnections(); close(); claude.close(); claude.closeAllConnections()
}
