// Runs the site from deploy/ as Cloudflare would, with a stand-in for OpenAI, and opens its page.
// Run ./build.sh first, then: node test/free.mjs. It needs wrangler, which npx fetches.
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { close, dir, folder, here, launch, openTab, page, shot, shows, sleep, tell, until, use } from './harness.mjs'

const openPort = async () => { const s = createServer().listen(0, '127.0.0.1'); await new Promise(r => s.on('listening', r)); const { port } = s.address(); await new Promise(r => s.close(r)); return String(port) }
const sitePort = await openPort(), handPort = await openPort(), site = 'http://127.0.0.1:' + sitePort, SECRET = 'sk-test-not-a-real-key', seen = [], script = []
const completed = (input_tokens, output_tokens) => ({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens, input_tokens_details: { cached_tokens: 0 }, output_tokens }, metadata: {} } })
const answer = (text, tokens = [1000, 100]) => ({ events: [{ type: 'response.output_text.delta', output_index: 0, delta: text }, { type: 'response.output_item.done', output_index: 0, item: { id: 'm', type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } }, completed(...tokens)] })
const openai = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  seen.push({ url: req.url, headers: req.headers, json: JSON.parse(body) })
  const turn = script.shift() ?? answer('Fine.')
  if (turn.status) return res.writeHead(turn.status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: turn.error }))
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const e of turn.events) { res.write('data: ' + JSON.stringify(e) + '\n\n'); await sleep(5) }
  res.end()
}).listen(0, '127.0.0.1')
await new Promise(r => openai.on('listening', r))

const words = text => ({ input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }] })
const ask = (body, headers = {}) => fetch(site + '/free/v1/responses', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers })
const refused = async (status, r) => { assert.equal(r.status, status); return (await r.json()).error.message }

let worker, hand, log = ''
async function serve(vars) {
  worker?.kill('SIGINT')
  if (worker) await new Promise(r => worker.on('exit', r))
  const wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4']
  worker = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--port', sitePort, '--ip', '127.0.0.1', '--persist-to', join(dir, 'state'), ...Object.entries({ OPENAI_URL: 'http://127.0.0.1:' + openai.address().port, ...vars }).flatMap(([k, v]) => ['--var', k + ':' + v])],
    { cwd: join(here, '../deploy'), env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const s of [worker.stdout, worker.stderr]) s.on('data', d => { log += d })
  await until('the site is up\n' + log, () => fetch(site + '/free').then(r => r.ok, () => false), 60000)
}

try {
  // Without a key there's no free model, and the page doesn't mention one.
  await serve({})
  assert.deepEqual(await (await fetch(site + '/free')).json(), { on: false })
  await refused(404, await ask(words('hi')))
  await launch('MAP nowhere.test 127.0.0.1')
  use(await openTab(site))
  await until('the page is up', () => page('document.querySelector("#provider")?.value === "claude"').catch(() => false))
  assert.ok(!(await page('document.querySelector("#provider").innerText')).includes('Free'))

  // Every way of serving the page sends the same policy.
  hand = spawn(join(here, '../dist/leech-hand'), ['--port', handPort, folder, join(here, '../dist')], { stdio: 'ignore' })
  const byHand = await until('the hand is up', () => fetch('http://127.0.0.1:' + handPort + '/').catch(() => null)), policy = byHand.headers.get('content-security-policy')
  assert.ok(policy.includes('https://api.openai.com'))
  for (const path of ['/', '/app.js', '/leech.wasm']) assert.equal((await fetch(site + path)).headers.get('content-security-policy'), policy, path)
  assert.equal(JSON.parse(readFileSync(join(here, '../page/vercel.json'))).headers[0].headers[0].value, policy)
  assert.equal((await fetch(site + '/leech.wasm')).headers.get('content-type'), 'application/wasm')
  for (const secret of ['leech-hand', 'leech', '_headers']) assert.equal((await fetch(site + '/' + secret)).status, 404, secret)

  // With a key it's the first choice, and needs nothing from whoever visits.
  await serve({ OPENAI_API_KEY: SECRET, ORIGINS: 'https://other.example' })
  await page.send('Page.reload')
  await until('free is chosen', () => page('document.querySelector("#provider")?.value === "free" && document.querySelector("#key").hidden').catch(() => false))
  await shows('goes through this site to OpenAI')
  await shot('9-free')
  script.push(answer('Hello from Luna.'))
  await tell('Hello')
  await shows('Hello from Luna.')
  await shows('Free model gpt-6-luna')
  const [first] = seen
  assert.equal(first.headers.authorization, 'Bearer ' + SECRET)
  assert.equal(first.json.input[0].type, 'additional_tools')
  assert.match(first.json.safety_identifier, /^[0-9a-f]{32}$/)
  assert.deepEqual(page.problems, [])

  // Whatever is asked for, this is what's sent.
  assert.equal((await ask({ ...words('hi'), model: 'gpt-6.3-astra', max_output_tokens: 1e6, store: true, service_tier: 'priority', tools: [{ type: 'web_search' }], reasoning: { effort: 'max' }, background: true })).status, 200)
  const { input, safety_identifier, ...rest } = seen.at(-1).json
  assert.deepEqual(rest, { model: 'gpt-6-luna', stream: true, store: false, include: ['reasoning.encrypted_content'], reasoning: { effort: 'low', summary: 'auto' }, max_output_tokens: 8192 })
  const count = seen.length
  for (const bad of ['', '{', '{}', '[]', 'null', { input: 'hi' }, { input: [] }, { input: [null] }, { input: [{ type: 'item_reference', id: 'x' }] }, { input: [{ type: 'toString' }] },
    { input: [{ type: 'message', role: 'user', content: [{ type: 'input_image', image_url: 'https://x' }] }] }, { input: [{ type: 'additional_tools', tools: [{ type: 'code_interpreter' }] }] }]) await refused(400, await ask(bad))
  assert.match(await refused(413, await ask(words('x'.repeat(200_000)))), /too long/)
  await refused(403, await ask(words('hi'), { Origin: 'https://evil.example' }))
  assert.equal((await fetch(site + '/free', { headers: { Origin: 'https://other.example' } })).headers.get('access-control-allow-origin'), 'https://other.example')
  assert.equal(seen.length, count, 'none of that reached OpenAI')

  // What OpenAI says about the key stays here.
  script.push({ status: 401, error: { message: 'Incorrect API key provided: ' + SECRET } }, { status: 429, error: { code: 'insufficient_quota', message: 'billing' } }, { status: 429, error: { message: 'slow down' } }, { status: 500, error: { message: 'oops' } })
  for (const status of [403, 403, 429, 502]) assert.ok(!(await refused(status, await ask(words('hi')))).includes(SECRET))

  // The limits count dollars. Ten cents buy 20 requests at once at most, since each might cost
  // half a cent, but many more one after another, since each gives back what it didn't use.
  for (let i = 0; i < 40; i++) { const r = await ask(words('hi')); assert.equal(r.status, 200, 'request ' + i); await r.text() }
  await serve({ OPENAI_API_KEY: SECRET, DOLLARS_EACH: '0.0137' })
  const rush = await Promise.all(Array.from({ length: 8 }, () => ask(words('hi'))))
  const through = rush.filter(r => r.ok).length
  assert.ok(through >= 1 && through <= 2, through + ' got through')
  assert.match(await refused(403, rush.find(r => !r.ok)), /today's share/)
  await Promise.all(rush.map(r => r.bodyUsed || r.text()))
  // A count made up by whoever asks doesn't get their money back.
  await serve({ OPENAI_API_KEY: SECRET, DOLLARS_EACH: '0.0300' })
  const lie = { type: 'response.completed', response: { tools: [{ parameters: { usage: { input_tokens: 0, output_tokens: 0 } } }], usage: { input_tokens: 100000, output_tokens: 8000 } } }
  let sent = 0
  for (; sent < 10; sent++) {
    script.push({ events: [lie] })
    const r = await ask(words('x'.repeat(120_000)))
    await r.text()
    if (!r.ok) { script.pop(); break }
  }
  assert.ok(sent <= 1, sent + ' costly requests got through')
  await serve({ OPENAI_API_KEY: SECRET, DOLLARS_A_DAY: '0.004' })
  assert.match(await refused(403, await ask(words('hi'))), /used up for today/)
  await serve({ OPENAI_API_KEY: SECRET, DOLLARS_A_DAY: 'oops' })
  await refused(403, await ask(words('hi')))
  assert.ok(!log.includes(SECRET))
  console.log('ok: a free model that sends only what it should, and stops at its limits')
} catch (e) { console.error(log.slice(-3000)); throw e } finally {
  close(); hand?.kill(); worker?.kill('SIGINT'); openai.close(); openai.closeAllConnections()
}
