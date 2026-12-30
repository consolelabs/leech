// Runs the site from deploy/ as Cloudflare would, with stand-ins for its models and OpenAI, and opens its page.
// Run ./build.sh first, then: node test/free.mjs. It needs wrangler, which npx fetches.
import { spawn, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { click, close, dir, folder, here, launch, openPort, openTab, page, shot, shows, sleep, tell, until, use } from './harness.mjs'

const sitePort = await openPort(), handPort = await openPort(), site = 'http://127.0.0.1:' + sitePort, SECRET = 'sk-test-not-a-real-key', seen = [], script = []
const completed = (input_tokens, output_tokens) => ({ type: 'response.completed', response: { status: 'completed', usage: { input_tokens, input_tokens_details: { cached_tokens: 0 }, output_tokens }, metadata: {} } })
const answer = (text, tokens = [1000, 100]) => ({ events: [{ type: 'response.output_text.delta', output_index: 0, delta: text }, { type: 'response.output_item.done', output_index: 0, item: { id: 'm', type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] } }, completed(...tokens)] })
const chunk = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }], usage: null })
const spent = (prompt_tokens, completion_tokens) => ({ choices: [], usage: { prompt_tokens, completion_tokens, prompt_tokens_details: { cached_tokens: 0 } } })
const reply = (text, tokens = [1000, 100]) => ({ events: [chunk({ role: 'assistant', reasoning_content: 'Hm.' }), chunk({ content: text }), chunk({}, 'stop'), spent(...tokens)] })
// Answers as OpenAI, and as Cloudflare's gateway for what the Worker below passes on.
const models = createServer(async (req, res) => {
  let body = ''
  for await (const part of req) body += part
  seen.push({ url: req.url, headers: req.headers, json: JSON.parse(body) })
  const turn = script.shift() ?? (req.url === '/gateway' ? reply : answer)('Fine.')
  if (turn.status) return res.writeHead(turn.status, { 'Content-Type': 'application/json' }).end(JSON.stringify(turn.body ?? { error: turn.error }))
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  for (const e of turn.events) { res.write('data: ' + JSON.stringify(e) + '\n\n'); await sleep(5) }
  res.end()
}).listen(0, '127.0.0.1')
await new Promise(r => models.on('listening', r))
const modelsAt = 'http://127.0.0.1:' + models.address().port

// Cloudflare's models only run on Cloudflare, so this puts a stand-in where the Worker expects them. The
// rest is what gets deployed.
const deploy = join(here, '../deploy'), config = JSON.parse(readFileSync(join(deploy, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
assert.deepEqual(config.ai, { binding: 'AI' })
delete config.ai
writeFileSync(join(dir, 'site.js'), `import site, { Meter } from ${JSON.stringify(join(deploy, 'worker.js'))}
export { Meter }
const AI = { gateway: id => ({ run: what => fetch('${modelsAt}/gateway', { method: 'POST', body: JSON.stringify({ id, ...what }) }) }) }
export default { fetch: (request, env, ctx) => site.fetch(request, { ...env, AI }, ctx) }`)
writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ ...config, main: join(dir, 'site.js'), assets: { ...config.assets, directory: join(deploy, config.assets.directory) } }))

const words = text => ({ input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }] })
const says = (content, more = {}) => ({ model: 'glm-4.7-flash', messages: [{ role: 'user', content }], ...more })
const chat = (body, headers = {}) => fetch(site + '/free/v1/chat/completions', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers })
const ask = (body, headers = {}) => fetch(site + '/free/v1/responses', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers })
const refused = async (status, r) => { assert.equal(r.status, status); return (await r.json()).error.message }

let worker, hand, log = ''
async function serve(vars) {
  // Give what was just asked time to be counted.
  if (worker) await sleep(500)
  worker?.kill('SIGINT')
  if (worker) await new Promise(r => worker.on('exit', r))
  const wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4']
  worker = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--config', join(dir, 'wrangler.json'), '--port', sitePort, '--ip', '127.0.0.1', '--persist-to', join(dir, 'state'), ...Object.entries({ OPENAI_URL: modelsAt, SAID_URL: '', ...vars }).flatMap(([k, v]) => ['--var', k + ':' + v])],
    { cwd: deploy, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const s of [worker.stdout, worker.stderr]) s.on('data', d => { log += d })
  await until('the site is up\n' + log, () => fetch(site + '/free').then(r => r.ok, () => false), 60000)
}

try {
  // They can be turned off, and then the page doesn't mention them.
  const offered = async () => (await (await fetch(site + '/free')).json()).models
  await serve({ NEURONS_A_DAY: '0' })
  assert.deepEqual(await offered(), [])
  await refused(404, await ask(words('hi')))
  await refused(404, await chat(says('hi')))
  await launch('MAP nowhere.test 127.0.0.1')
  use(await openTab(site + '/app'))
  await until('the page is up', () => page('document.querySelector("#model")?.textContent === "Connect a company"').catch(() => false))
  await click('Settings')
  assert.ok(!(await page('document.querySelector("#company-list").innerText')).includes('Free'))

  // Every way of serving the page sends the same policy.
  hand = spawn(join(here, '../dist/leech-hand'), ['--port', handPort, folder, join(here, '../dist')], { stdio: 'ignore' })
  const byHand = await until('the hand is up', () => fetch('http://127.0.0.1:' + handPort + '/').catch(() => null)), policy = byHand.headers.get('content-security-policy')
  assert.ok(policy.includes('https://api.openai.com'))
  for (const path of ['/', '/app', '/docs', '/app.js', '/leech.wasm']) assert.equal((await fetch(site + path)).headers.get('content-security-policy'), policy, path)
  assert.equal(JSON.parse(readFileSync(join(here, '../page/vercel.json'))).headers[0].headers[0].value, policy)
  assert.equal((await fetch(site + '/leech.wasm')).headers.get('content-type'), 'application/wasm')
  // Everything these pages link to on their own site is there.
  for (const at of ['/', '/docs', '/app']) for (const [, to] of (await (await fetch(site + at)).text()).matchAll(/(?:href|src)="(?!https:|#)([^"]+)"/g)) assert.equal((await fetch(new URL(to, site + at))).status, 200, at + ' links to ' + to)
  for (const [, to] of (await (await fetch(site + '/style.css')).text()).matchAll(/url\((fonts[^)]+)\)/g)) for (const from of [site, 'http://127.0.0.1:' + handPort]) assert.equal((await fetch(from + '/' + to)).status, 200, from + to)
  for (const secret of ['leech-hand', 'leech', '_headers']) assert.equal((await fetch(site + '/' + secret)).status, 404, secret)

  // As it's deployed, a free model is the first choice, and needs nothing from whoever visits.
  await serve({})
  const nine = await offered()
  assert.equal(nine.length, 9)
  assert.equal(nine[0], 'glm-4.7-flash')
  await refused(400, await ask(words('hi')))
  await page.send('Page.reload')
  await until('free is chosen', () => page('document.querySelector("#model")?.textContent === "glm-4.7-flash · Free model"').catch(() => false))
  assert.deepEqual(await page('document.querySelector("#model").click(); [...document.querySelectorAll("#model-list .row b")].map(o => o.textContent)'), nine, 'all of them can be picked')
  await page('document.querySelector("#models").close()')
  await shows('goes through this site to Cloudflare')
  await shot('9-free')
  script.push(reply('Hello from Cloudflare.'))
  await tell('Hello')
  await shows('Hello from Cloudflare.')
  await shows('glm-4.7-flash · Free model')
  const sent1 = seen.at(-1)
  assert.equal(sent1.url, '/gateway')
  assert.equal(sent1.json.id, 'default')
  assert.equal(sent1.json.provider + '/' + sent1.json.endpoint, 'workers-ai/v1/chat/completions')
  assert.equal(sent1.json.headers['cf-aig-collect-log'], 'false')
  assert.deepEqual(sent1.json.query.messages.map(m => m.role), ['system', 'user'])
  assert.ok(sent1.json.query.tools.length)
  // The reply goes back with the next message.
  await tell('And again')
  await until('the second request', () => seen.length === 2)
  assert.equal(seen[1].json.query.messages[2].content, 'Hello from Cloudflare.')

  // Whatever is asked for, this is what's sent. The replies are read to the end: one that's dropped stays
  // charged for the most it could cost, which can be more than the limits below.
  const plain = await chat(says('hi', { model: 'qwen3.8-27b', max_tokens: 1e6, n: 9, tools: [] }))
  assert.equal(plain.status, 200)
  await plain.text()
  assert.deepEqual(seen.at(-1).json.query, { model: '@cf/qwen/qwen3.8-27b', messages: [{ role: 'user', content: 'hi' }], stream: true, stream_options: { include_usage: true }, max_tokens: 4096 })
  // A reply that was only a tool call has no words, which some of the models refuse.
  await (await chat({ model: 'gpt-oss-20b', messages: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: null, tool_calls: [] }] })).text()
  assert.equal(seen.at(-1).json.query.messages[1].content, '')
  const before = seen.length
  for (const bad of ['', '{', '[]', 'null', { messages: [] }, says(null, { messages: [null] }), says('hi', { model: 5 }), says('hi', { model: 'glm-5.3' }), says('hi', { model: '@cf/zai-org/glm-4.7-flash' }), says('hi', { model: 'toString' }), says('hi', { model: 'gpt-6-luna' }),
    says([{ type: 'image_url', image_url: { url: 'https://x' } }]), says('hi', { tools: [{ type: 'web_search' }] }), says('hi', { tools: {} })]) await refused(400, await chat(bad))
  await refused(413, await chat(says('x'.repeat(200_000))))
  await refused(403, await chat(says('hi'), { Origin: 'https://evil.example' }))
  assert.equal(seen.length, before, 'none of that reached a model')

  // What goes wrong there. The free amount can run out early, since the whole account shares it.
  const wrong = code => ({ errors: [{ code, message: 'account 123' }], success: false })
  script.push({ status: 429, body: wrong(3036) }, { status: 429, body: wrong(3040) }, { status: 403, body: wrong(3041) }, { status: 410, body: wrong(5028) }, { status: 500, body: wrong(1) }, { status: 400, error: { message: 'Too "long"' } })
  assert.match(await refused(403, await chat(says('hi'))), /used up for today/)
  for (const status of [429, 403, 400, 502]) assert.ok(!(await refused(status, await chat(says('hi')))).includes('123'))
  assert.equal(await refused(400, await chat(says('hi'))), 'Too "long"')

  // The limits count neurons. One request might use 300, and each gives back what it didn't use,
  // sometimes only after the next one has started.
  await serve({ NEURONS_EACH: '1000' })
  for (let i = 0; i < 20; i++) { const r = await chat(says('hi')); assert.equal(r.status, 200, 'request ' + i); await r.text() }
  const many = await Promise.all(Array.from({ length: 6 }, () => chat(says('hi')))), some = many.filter(r => r.ok).length
  assert.ok(some >= 1 && some <= 3, some + ' got through')
  assert.match(await refused(403, many.find(r => !r.ok)), /today's share/)
  await Promise.all(many.map(r => r.bodyUsed || r.text()))
  // One that used more than was counted is charged for all of it.
  script.push(reply('Long.', [200_000, 0]))
  await (await chat(says('hi'))).text()
  await until('it is all counted', async () => { const r = await chat(says('hi')); await r.text(); return r.status === 403 })
  await serve({ NEURONS_A_DAY: '200' })
  assert.match(await refused(403, await chat(says('hi'))), /used up for today/)
  await serve({ NEURONS_A_DAY: 'oops' })
  assert.deepEqual(await offered(), [])

  // With a key there's OpenAI's model too.
  await serve({ NEURONS_A_DAY: '0', OPENAI_API_KEY: SECRET, ORIGINS: 'https://other.example' })
  assert.deepEqual(await offered(), ['gpt-6-luna'])
  seen.length = 0
  await page('sessionStorage.clear(), localStorage.clear()')
  await page.send('Page.reload')
  await until('free is chosen', () => page('document.querySelector("#model")?.textContent === "gpt-6-luna · Free model"').catch(() => false))
  await shows('goes through this site to OpenAI')
  script.push(answer('Hello from Luna.'))
  await tell('Hello')
  await shows('Hello from Luna.')
  await shows('gpt-6-luna · Free model')
  const [first] = seen
  assert.equal(first.headers.authorization, 'Bearer ' + SECRET)
  assert.equal(first.json.input[0].type, 'additional_tools')
  assert.match(first.json.safety_identifier, /^[0-9a-f]{32}$/)
  assert.deepEqual(page.problems, [])

  // Whatever is asked for, this is what's sent.
  const luna = await ask({ ...words('hi'), model: 'gpt-6.3-astra', max_output_tokens: 1e6, store: true, service_tier: 'priority', tools: [{ type: 'web_search' }], reasoning: { effort: 'max' }, background: true })
  assert.equal(luna.status, 200)
  await luna.text()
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
  console.log('ok: free models that send only what they should, and stop at their limits')
} catch (e) { console.error(log.slice(-3000)); throw e } finally {
  close(); hand?.kill(); worker?.kill('SIGINT'); models.close(); models.closeAllConnections()
}
