// Drives the real page and hand against stand-ins for the other companies.
// Run ./build.sh first, then: node test/providers.mjs
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createServer as plain } from 'node:http'
import { createServer } from 'node:https'
import { connect } from 'node:net'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { certificate, choose, chosen, click, close, dir, enter, folder, here, launch, openTab, page, refresh, saved, shot, shows, sleep, tell, until, unused, use } from './harness.mjs'

const HOSTS = ['api.openai.com', 'auth.openai.com', 'api.deepseek.com', 'api.z.ai', 'opencode.ai']
const seen = [], script = [], logins = []
let codes = 0, hungUp = 0
const item = (output_index, item) => ({ type: 'response.output_item.done', output_index, item })
const said = (i, text) => [{ type: 'response.output_text.delta', output_index: i, delta: text }, item(i, { id: 'msg_' + i, type: 'message', status: 'completed', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] })]
const completed = { type: 'response.completed', response: { status: 'completed', usage: { input_tokens: 5, output_tokens: 5 } } }
const delta = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] })

const companies = createServer(certificate(...HOSTS), async (req, res) => {
  const host = req.headers.host, url = new URL('https://' + host + req.url)
  // OpenCode answers no preflight, as the real one doesn't. That's what the relay is for.
  const cors = host === 'opencode.ai' ? {} : { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '' }
  if (req.method === 'OPTIONS') return res.writeHead(host === 'opencode.ai' ? 404 : 204, cors).end()
  let body = ''
  for await (const part of req) body += part
  const json = (status, value, more) => res.writeHead(status, { ...cors, 'Content-Type': 'application/json', ...more }).end(JSON.stringify(value))
  if (url.pathname === '/api/accounts/authorize') {
    logins.push(Object.fromEntries(url.searchParams))
    return res.writeHead(302, { Location: url.searchParams.get('redirect_uri') + '?' + new URLSearchParams({ code: 'code-1', state: url.searchParams.get('state'), client_id: 'issued-1' }) }).end()
  }
  if (url.pathname === '/api/accounts/oauth/token') {
    logins.push(Object.fromEntries(new URLSearchParams(body)))
    codes++
    // Three minutes and a second: the page renews three minutes early, so it does so almost at once.
    return json(200, { access_token: 'access-' + codes, refresh_token: 'refresh-' + codes, id_token: 'x', expires_in: codes === 1 ? 181 : 3600, scope: 'openid chatgpt.tokens.use.direct' })
  }
  if (url.pathname === '/v1/models') return json(200, { models: [{ slug: 'gpt-plan', visibility: 'list' }, { slug: 'hidden', visibility: 'hide' }] })
  seen.push({ url: String(url), body, headers: req.headers })
  const turn = script.shift()
  if (!turn || turn.status) return json(turn?.status ?? 400, turn?.body ?? { error: { message: 'off script' } }, turn?.headers)
  res.on('close', () => { if (!res.writableEnded) hungUp++ })
  res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
  for (const e of turn.events) { res.write('data: ' + (typeof e === 'string' ? e : JSON.stringify(e)) + '\n\n'); await sleep(turn.slow ?? 3) }
  res.end()
}).listen(0, '127.0.0.1')
await new Promise(r => companies.on('listening', r))
const port = companies.address().port

// The hand's curl checks certificates, and gets here through a proxy, as it might on a company network.
const proxied = []
const proxy = plain().on('connect', (req, from) => {
  proxied.push(req.url)
  const to = connect(port, '127.0.0.1', () => { from.write('HTTP/1.1 200 Connection established\r\n\r\n'); to.pipe(from); from.pipe(to) })
  for (const s of [to, from]) s.on('error', () => {})
}).listen(0, '127.0.0.1')
await new Promise(r => proxy.on('listening', r))

let hand
async function startHand(...flags) {
  await unused(8377)
  const env = { ...process.env, https_proxy: 'http://127.0.0.1:' + proxy.address().port, CURL_CA_BUNDLE: join(dir, 'c') }
  hand = spawn(join(here, '../dist/leech-hand'), [...flags, folder, join(here, '../dist')], { env, stdio: ['ignore', 'ignore', 'pipe'] })
  return new Promise((ok, fail) => { let out = ''; hand.on('exit', c => fail(new Error('hand exited ' + c + ' ' + out))); hand.stderr.on('data', d => { out += d; const m = out.match(/http:\S+/); if (m) ok(m[0]) }) })
}
const fresh = async () => { await click('New chat'); await until('new chat', () => page('document.querySelector("#log").children.length === 0 && document.body.innerText.includes("laptop ")').catch(() => false)) }
const sent = n => until('request ' + n, () => seen[n - 1]).then(r => ({ ...r, json: JSON.parse(r.body) }))

try {
  const link = await startHand()
  await launch(HOSTS.map(h => 'MAP ' + h + ' 127.0.0.1:' + port).join(','))
  use(await openTab(link))
  await shows('laptop ')

  // OpenAI with a key: a wrong one is asked for again, then a call and its result make a round trip.
  await enter('OpenAI', 'sk-wrong')
  assert.equal(await chosen(), 'gpt-6.3-astra · OpenAI')
  // Any other name works too, and the choice can be taken back.
  await choose('OpenAI', 'gpt-7-someday')
  assert.equal(await chosen(), 'gpt-7-someday · OpenAI')
  await shot('6-choose')
  await choose('OpenAI', 'gpt-6.3-astra')
  const thought = { id: 'rs_1', type: 'reasoning', summary: [{ type: 'summary_text', text: 'A note first.' }], encrypted_content: 'Zm9v' }
  const call = { id: 'fc_1', type: 'function_call', status: 'completed', call_id: 'call_1', name: 'write_file', arguments: '{"path":"a.md","text":"é"}' }
  script.push({ status: 401, body: { error: { message: 'Incorrect API key' } } }, { events: [item(0, thought), item(1, call), completed] }, { events: [...said(0, 'Noted, by OpenAI.'), completed] })
  await tell('Note this')
  await shows('OpenAI rejected that API key.')
  await click('Connect OpenAI')
  await enter('OpenAI', 'sk-right')
  await shows('Noted, by OpenAI.')
  const [first, second] = [await sent(2), await sent(3)]
  assert.equal(first.url, 'https://api.openai.com/v1/responses')
  assert.equal(first.headers.authorization, 'Bearer sk-right')
  assert.equal(first.json.input[0].type, 'additional_tools')
  assert.ok(second.body.startsWith(first.body.slice(0, -2)))
  assert.deepEqual(second.json.input.slice(-3), [thought, call, { type: 'function_call_output', call_id: 'call_1', output: 'Saved a.md.' }])
  await saved()
  await refresh()
  await shows('Noted, by OpenAI.')
  await shows('gpt-6.3-astra · OpenAI')
  await shot('7-openai')
  await click('Settings'); await page('[...document.querySelectorAll("#company-list button")].find(b => b.ariaLabel === "Disconnect OpenAI").click()'); await click('Back to the chat')

  // Signed in with ChatGPT instead. The page comes back to the same tab, and the tokens are renewed.
  await fresh()
  assert.equal(JSON.parse(await page('localStorage.used')).provider, 'openai', 'the last choice is remembered')
  await click('Settings'); await page('[...document.querySelectorAll("#company-list button")].find(b => b.ariaLabel === "Connect OpenAI").click()')
  await click('Continue with ChatGPT')
  await until('signed in', () => page('!!sessionStorage.chatgpt').catch(() => false))
  assert.equal(await page('location.href'), link.split('#')[0])
  const [ask, code] = logins
  assert.equal(code.client_id, 'issued-1')
  assert.equal(code.redirect_uri, ask.redirect_uri)
  assert.equal(createHash('sha256').update(code.code_verifier).digest('base64url'), ask.code_challenge)
  assert.match(ask.ext_agent_host_id, /^urn:uuid:[0-9a-f-]{36}$/)
  await until('the plan’s models', async () => (await chosen().catch(() => '')) === 'gpt-plan · OpenAI')
  await sleep(1100)
  script.push({ events: [...said(0, 'On your plan.'), completed] })
  await tell('Hello')
  await shows('On your plan.')
  const plan = await sent(4)
  assert.equal(plan.json.model, 'gpt-plan')
  assert.equal(logins.at(-1).refresh_token, 'refresh-1')
  assert.equal(plan.headers.authorization, 'Bearer access-2')
  for (const no of ['max_output_tokens', 'temperature', 'metadata', 'previous_response_id', 'truncation']) assert.ok(!(no in plan.json), no)
  // A link someone else made can't sign this tab in.
  const count = logins.length
  await page('location.assign("/auth/callback?code=evil&state=evil&client_id=evil")')
  await shows("wasn't started in this tab")
  assert.equal(logins.length, count)

  // DeepSeek speaks Anthropic's format.
  await fresh(); await enter('DeepSeek', 'sk-deep')
  script.push({ events: [{ type: 'message_start', message: { usage: { input_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Hi from DeepSeek.' } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }, { type: 'message_stop' }] })
  await tell('Hello')
  await shows('Hi from DeepSeek.')
  const deep = await sent(5)
  assert.equal(deep.url, 'https://api.deepseek.com/anthropic/v1/messages')
  assert.equal(deep.headers.authorization, 'Bearer sk-deep')

  // GLM speaks Chat Completions, like most others.
  await fresh(); await enter('GLM', 'glm-key')
  script.push({ events: [delta({ reasoning_content: 'Which file?' }), delta({ tool_calls: [{ index: 0, id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path"' } }] }), delta({ tool_calls: [{ index: 0, function: { arguments: ':"x"}' } }] }, 'tool_calls'), '[DONE]'] }, { events: [delta({ content: 'No such file, says GLM.' }), delta({}, 'stop'), { choices: [], usage: { prompt_tokens: 3, completion_tokens: 3 } }, '[DONE]'] })
  await tell('Read x')
  await shows('No such file, says GLM.')
  const glm = await sent(7)
  assert.deepEqual(glm.json.messages.slice(-2), [
    { role: 'assistant', content: null, reasoning_content: 'Which file?', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'read_file', arguments: '{"path":"x"}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'Error: No such file. This chat has no files yet.' },
  ])
  // Another company goes on with the same chat. DeepSeek gets GLM's part as a text, and GLM gets its own back as it was.
  const same = await page('sessionStorage.chat')
  const claudish = words => ({ events: [{ type: 'message_start', message: { usage: { input_tokens: 1 } } }, { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }, { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: words } }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 1 } }, { type: 'message_stop' }] })
  await saved(); await choose('DeepSeek', deep.json.model)
  assert.equal(seen.length, 7, 'picking sends nothing')
  script.push(claudish('Taking over, says DeepSeek.'))
  await tell('Over to you')
  await shows('From here on, ' + deep.json.model + ' answers.'); await shows('Taking over, says DeepSeek.')
  const over = await sent(8)
  assert.equal(over.url, deep.url); assert.equal(over.headers.authorization, 'Bearer sk-deep')
  assert.ok(over.json.messages.every(m => m.role === 'user'))
  for (const has of ['This chat began with another model', 'Read x', 'read_file', 'No such file, says GLM.', 'Over to you']) assert.ok(over.body.includes(has), has)
  assert.ok(!over.body.includes('Which file?'), 'what GLM thought stays out')
  await saved(); await shot('8-company'); await refresh(); await shows('Taking over, says DeepSeek.')
  assert.equal(await chosen(), deep.json.model + ' · DeepSeek')
  await choose('GLM', glm.json.model)
  script.push({ events: [delta({ content: 'Back with GLM.' }), delta({}, 'stop'), '[DONE]'] })
  await tell('And back')
  await shows('Back with GLM.')
  const home = await sent(9)
  assert.equal(home.headers.authorization, 'Bearer glm-key')
  assert.deepEqual(home.json.messages.slice(0, glm.json.messages.length), glm.json.messages)
  assert.ok(home.body.includes('Taking over, says DeepSeek.'))
  assert.equal(await page('sessionStorage.chat'), same)
  assert.equal(proxied.length, 0, 'the hand has sent nothing')

  // OpenCode turns browsers away, so it takes a hand that was told to relay.
  await fresh(); await enter('OpenCode Go', 'oc-key')
  await shows('Start a hand with --relay')
  await tell('Hello')
  await sleep(500)
  assert.equal(seen.length, 9)
  const gone = new Promise(r => hand.on('exit', r)); hand.kill(); await gone
  const again = await startHand('--relay')
  script.push({ status: 429, headers: { 'Retry-After': '1' }, body: { error: { message: 'Slow down' } } }, { slow: 250, events: [delta({ content: 'Slowly, ' }), delta({ content: 'through ' }), delta({ content: 'the hand ✓' }), delta({}, 'stop'), '[DONE]'] })
  await page('location.hash = ' + JSON.stringify(again.split('/#')[1]))
  await shows('Trying again: Slow down')
  await shows('Slowly, ')
  assert.ok(!await page('document.body.innerText.includes("the hand ✓")'), 'it streams')
  await shows('Slowly, through the hand ✓')
  const relayed = await sent(11)
  assert.equal(relayed.url, 'https://opencode.ai/inference/go/openai/v1/chat/completions')
  assert.equal(relayed.headers.authorization, 'Bearer oc-key')
  assert.equal(relayed.headers['user-agent'], 'leech/0.1')
  assert.equal(relayed.headers['x-opencode-session'], await page('sessionStorage.chat'))
  assert.equal(relayed.body, seen[9].body)
  await until('nothing is left on the hand', () => execFileSync('ls', [join(folder, '.leech/.asks')], { encoding: 'utf8' }) === '')
  await shot('8-relay')

  // Stop ends a request on the hand too, and a refresh doesn't send it again.
  const asks = () => execFileSync('ls', [join(folder, '.leech/.asks')], { encoding: 'utf8' })
  script.push({ slow: 400, events: Array(40).fill(delta({ content: 'on and on ' })) })
  const cutOff = hungUp
  await tell('Go on')
  await shows('on and on')
  assert.notEqual(asks(), '')
  await page('document.querySelector("#stop").click()')
  await shows('You stopped this.')
  await until('the hand let go', () => asks() === '')
  await until('the request ended', () => hungUp === cutOff + 1)
  await refresh()
  await shows('You stopped this.')
  await sleep(1500)
  assert.equal(seen.length, 12, 'nothing was sent again')
  script.push({ events: [delta({ content: 'Fresh start.' }), delta({}, 'stop'), '[DONE]'] })
  await tell('Again')
  await shows('Fresh start.')

  // The relay goes nowhere else, and only for its own page.
  const base = again.split('/#')[0], token = again.split('/#')[1]
  const post = (url, auth = token) => fetch(base + '/asks/t-1', { method: 'POST', headers: { Authorization: 'Bearer ' + auth }, body: JSON.stringify({ url, headers: [], body: '{}' }) }).then(r => r.status)
  assert.equal(await post('https://evil.example/'), 400)
  assert.equal(await post('https://opencode.ai/inference/openai/v1/chat/completions', 'x'), 401)
  assert.deepEqual(page.problems, [])
  console.log('ok: OpenAI by key and by ChatGPT, DeepSeek, GLM, and OpenCode through the hand, also stopped')
} finally {
  hand.kill(); close(); companies.close(); companies.closeAllConnections(); proxy.close(); proxy.closeAllConnections()
}
