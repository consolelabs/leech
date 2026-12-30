// Tests the "People poke it" server-side insertion in deploy/worker.js using Cloudflare's local server.
// Run: node test/said.mjs
import { spawn } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const here = import.meta.dirname, root = join(here, '..'), deploy = join(root, 'deploy')
const dir = mkdtempSync(join(tmpdir(), 'leech-said-'))
const sleep = ms => new Promise(r => setTimeout(r, ms))
const openPort = async () => {
  const s = createServer().listen(0, '127.0.0.1')
  await new Promise(r => s.on('listening', r))
  const { port } = s.address()
  await new Promise(r => s.close(r))
  return String(port)
}
async function until(what, check, ms = 60000) {
  for (const end = Date.now() + ms; ;) {
    const got = await check()
    if (got) return got
    if (Date.now() > end) throw new Error('timed out: ' + what)
    await sleep(100)
  }
}

// Build a temporary static site folder identical to build.sh's dist/site (without needing blood/wasm).
const siteDir = join(dir, 'site')
cpSync(join(root, 'page'), siteDir, { recursive: true })
for (const name of ['index.html', 'app.html', 'docs.html']) {
  const html = readFileSync(join(root, 'page', name), 'utf8').split('\n').filter(l => !l.includes('@SITE@')).join('\n')
  writeFileSync(join(siteDir, name), html)
}
const rawIndex = readFileSync(join(siteDir, 'index.html'))

// Local upstream standing in for https://go.console.so/said/leech.json.
const hits = new Map()
const count = path => hits.set(path, (hits.get(path) ?? 0) + 1)
const goodPosts = {
  posts: [
    { channel: 'x', by: 'alice', url: 'https://x.com/alice/status/1', words: 'refreshed mid-command and it kept going', day: '2026-12-24', points: 42 },
    { channel: 'hn', by: 'bob', url: 'https://news.ycombinator.com/item?id=123', words: 'small enough to keep around in a tab', day: '2026-12-25', points: 133 },
    { channel: 'reddit', by: 'carol', url: 'https://www.reddit.com/r/LocalLLaMA/comments/abc/leech/', words: 'runs local models without drama', day: '2026-12-26', points: 1 },
    { channel: 'threads', by: 'dave', url: 'https://www.threads.com/@dave/post/xyz', words: 'asking before every edit feels right', day: '2026-12-27', points: null },
  ],
}
const upstream = createServer((req, res) => {
  count(req.url)
  const json = data => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  if (req.url === '/good' || req.url === '/cached') return json(goodPosts)
  if (req.url === '/empty') return json({ posts: [] })
  if (req.url === '/xss') {
    return json({
      posts: [{
        channel: 'x',
        by: '<b>"mallory"&\'</b>',
        url: 'https://x.com/mallory/status/2',
        words: '<script>alert(1)</script><img src=x onerror=alert(2)> & "quoted"',
        day: '2026-12-24',
        points: null,
      }],
    })
  }
  if (req.url === '/many') {
    const longWords = 'a\u0000b\u001bc\u007fd\u202eevil\u202c \u2066dir\u2069\u200e\u200f\u061c\n\t' + 'x'.repeat(350)
    return json({
      posts: Array.from({ length: 8 }, (_, i) => ({
        channel: 'hn',
        by: i === 0 ? 'u\u202ename\u0007' : 'user' + i,
        url: 'https://news.ycombinator.com/item?id=' + (1000 + i),
        words: i === 0 ? longWords : 'post number ' + i,
        day: '2026-12-28',
        points: i === 0 ? 0 : 10 + i,
      })),
    })
  }
  if (req.url === '/bad-urls') {
    return json({
      posts: [
        { channel: 'x', by: 'bad1', url: 'javascript:alert(1)', words: 'js link', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'bad2', url: 'https://evil.example/foo', words: 'wrong host', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'bad3', url: 'https://x.com.evil.example/foo', words: 'prefix trick', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'bad4', url: 'http://x.com/foo', words: 'not https', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'bad5', url: 'https://user@x.com/foo', words: 'userinfo', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'bad6', url: 'https://x.com/foo\nbar', words: 'newline in url', day: '2026-12-24', points: 5 },
        { channel: 'mastodon', by: 'bad7', url: 'https://x.com/ok', words: 'unknown channel', day: '2026-12-24', points: 5 },
        { channel: 'toString', by: 'bad8', url: 'https://x.com/ok', words: 'proto channel', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'bad9', url: 'https://x.com/ok', words: ' \u202e\n\t ', day: '2026-12-24', points: 5 },
        { channel: 'x', by: 'good', url: 'https://x.com/good/status/9', words: 'the one real post', day: '2026-12-24', points: 7 },
      ],
    })
  }
  if (req.url === '/all-bad') {
    return json({
      posts: [
        { channel: 'x', by: 'bad1', url: 'javascript:alert(1)', words: 'nope', day: '2026-12-24', points: 5 },
        { channel: 'hn', by: 'bad2', url: 'https://evil.example/item?id=1', words: 'nope', day: '2026-12-24', points: 5 },
      ],
    })
  }
  if (req.url === '/redirect') {
    return res.writeHead(302, { Location: `http://127.0.0.1:${upstream.address().port}/redirect-target` }).end()
  }
  if (req.url === '/redirect-target') return json(goodPosts)
  if (req.url === '/error' || req.url === '/cached-error') return res.writeHead(500).end('boom')
  if (req.url === '/bad-json') return res.writeHead(200, { 'Content-Type': 'application/json' }).end('{broken')
  if (req.url === '/slow') {
    const t = setTimeout(() => { if (!res.writableEnded) json(goodPosts) }, 4000)
    req.on('close', () => clearTimeout(t))
    return
  }
  if (req.url === '/slow-body') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.write('{"posts":[')
    const t = setTimeout(() => { if (!res.writableEnded) res.end(']}') }, 4000)
    req.on('close', () => clearTimeout(t))
    return
  }
  res.writeHead(404).end()
}).listen(0, '127.0.0.1')
await new Promise(r => upstream.on('listening', r))
const upAt = 'http://127.0.0.1:' + upstream.address().port
const deadPort = await openPort(), sitePort = await openPort(), site = 'http://127.0.0.1:' + sitePort

// Wrap deploy/worker.js so each test request can point SAID_URL at a different local route.
const config = JSON.parse(readFileSync(join(deploy, 'wrangler.jsonc'), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
delete config.ai
writeFileSync(join(dir, 'site.js'), `import site, { Meter } from ${JSON.stringify(join(deploy, 'worker.js'))}
export { Meter }
export default {
  fetch(request, env, ctx) {
    const override = request.headers.get('X-Test-Said')
    return site.fetch(request, override !== null ? { ...env, SAID_URL: override } : env, ctx)
  },
}`)
writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({
  ...config,
  main: join(dir, 'site.js'),
  assets: { ...config.assets, directory: siteDir },
}))

const wrangler = process.env.WRANGLER ? [process.env.WRANGLER] : ['npx', '--yes', 'wrangler@4']
let log = ''
const worker = spawn(wrangler[0], [...wrangler.slice(1), 'dev', '--config', join(dir, 'wrangler.json'), '--port', sitePort, '--ip', '127.0.0.1', '--persist-to', join(dir, 'state'), '--var', 'SAID_URL:'],
  { cwd: deploy, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
for (const s of [worker.stdout, worker.stderr]) s.on('data', d => { log += d })

const getPage = (saidUrl, path = '/') => fetch(site + path, saidUrl === undefined ? {} : { headers: { 'X-Test-Said': saidUrl } })
const expectedPolicy = JSON.parse(readFileSync(join(root, 'page/vercel.json'), 'utf8')).headers[0].headers[0].value

try {
  await until('the site is up\n' + log, () => fetch(site + '/free').then(r => r.ok, () => false))

  // 1. Good answer: inserted after hero and before "It doesn't die", all 4 channels, CSP unchanged, no new scripts.
  const goodRes = await getPage(upAt + '/good')
  assert.equal(goodRes.status, 200)
  assert.equal(goodRes.headers.get('content-security-policy'), expectedPolicy)
  assert.equal(goodRes.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(goodRes.headers.get('referrer-policy'), 'no-referrer')
  const goodHtml = await goodRes.text()
  assert.ok(goodHtml.includes('<h2>People poke it</h2>'))
  assert.ok(goodHtml.includes('<p>it answers. so do we.</p>'))
  const heroAt = goodHtml.indexOf('</section>')
  const saidAt = goodHtml.indexOf('<section class="sec said">')
  const dieAt = goodHtml.indexOf("<h2>It doesn't die</h2>")
  assert.ok(heroAt > 0 && saidAt > heroAt && saidAt < dieAt, 'section stands after hero and before It does not die')
  assert.equal((goodHtml.match(/<script\b/g) ?? []).length, 1, 'no new script added')
  assert.equal((goodHtml.match(/class="said-row"/g) ?? []).length, 4)
  assert.equal((goodHtml.match(/rel="noopener nofollow"/g) ?? []).length, 4)
  assert.ok(goodHtml.includes('on X, HN, Reddit, Threads'))
  assert.ok(goodHtml.includes('27 December 2026'))
  assert.ok(goodHtml.includes('42 points'))
  assert.ok(goodHtml.includes('133 points'))
  assert.ok(goodHtml.includes('1 point'))
  assert.ok(!goodHtml.includes('0 points'))
  assert.ok(!goodHtml.includes('null'))
  for (const url of ['https://x.com/alice/status/1', 'https://news.ycombinator.com/item?id=123', 'https://www.reddit.com/r/LocalLLaMA/comments/abc/leech/', 'https://www.threads.com/@dave/post/xyz']) {
    assert.ok(goodHtml.includes(`href="${url}"`), 'links to ' + url)
  }

  // 2. At most 6 posts, 280 chars each, control and direction letters removed.
  const manyHtml = await (await getPage(upAt + '/many')).text()
  assert.equal((manyHtml.match(/class="said-row"/g) ?? []).length, 6)
  assert.ok(!manyHtml.includes('post number 6'))
  assert.ok(manyHtml.includes('<span>uname</span>'), 'bidi and bell control removed from author')
  const firstWords = manyHtml.match(/class="said-words">([^<]+)<\/span>/)?.[1] ?? ''
  assert.ok(firstWords.startsWith('abcdevil dir '))
  assert.ok(firstWords.endsWith('…'))
  assert.ok([...firstWords].length <= 280, 'words length ' + [...firstWords].length)
  assert.ok(!/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(firstWords))
  assert.ok(!manyHtml.includes('0 points'), 'zero points not shown')

  // 3. HTML in words and author is escaped as text.
  const xssHtml = await (await getPage(upAt + '/xss')).text()
  assert.equal((xssHtml.match(/<script\b/g) ?? []).length, 1, 'no injected script tag')
  assert.ok(!xssHtml.includes('<img src=x'))
  assert.ok(xssHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=alert(2)&gt; &amp; &quot;quoted&quot;'))
  assert.ok(xssHtml.includes('&lt;b&gt;&quot;mallory&quot;&amp;&#39;&lt;/b&gt;'))

  // 4. Bad URLs (javascript:, wrong host, prefix trick, http, userinfo, control chars) and bad channels are dropped.
  const badUrlHtml = await (await getPage(upAt + '/bad-urls')).text()
  assert.equal((badUrlHtml.match(/class="said-row"/g) ?? []).length, 1)
  assert.ok(badUrlHtml.includes('the one real post'))
  assert.ok(!badUrlHtml.includes('javascript:'))
  assert.ok(!badUrlHtml.includes('evil.example'))

  // 5. Empty, all-bad, redirect, 500, malformed JSON, server away: byte-for-byte unchanged!
  for (const [label, url] of [
    ['disabled', ''],
    ['empty', upAt + '/empty'],
    ['all-bad', upAt + '/all-bad'],
    ['redirect', upAt + '/redirect'],
    ['500', upAt + '/error'],
    ['bad-json', upAt + '/bad-json'],
    ['server-away', `http://127.0.0.1:${deadPort}/said/leech.json`],
  ]) {
    const res = await getPage(url)
    assert.equal(res.status, 200, label)
    assert.equal(res.headers.get('content-security-policy'), expectedPolicy, label + ' CSP')
    const buf = Buffer.from(await res.arrayBuffer())
    assert.ok(buf.equals(rawIndex), label + ' must be byte-for-byte identical to static index.html')
  }
  assert.equal(hits.get('/redirect-target') ?? 0, 0, 'redirect was not followed')

  // 6. Slow server (> 2s) aborts around 2s and returns byte-for-byte unchanged page.
  for (const route of ['/slow', '/slow-body']) {
    const t0 = Date.now()
    const res = await getPage(upAt + route)
    const elapsed = Date.now() - t0
    assert.equal(res.status, 200, route)
    assert.ok(elapsed < 3200, `${route} took ${elapsed}ms, expected <= ~2s`)
    const buf = Buffer.from(await res.arrayBuffer())
    assert.ok(buf.equals(rawIndex), route + ' must be byte-for-byte identical')
  }

  // 7. Worker cache: asks at most once in 5 minutes (both good and failed responses).
  const c1 = await getPage(upAt + '/cached')
  const c2 = await getPage(upAt + '/cached')
  assert.ok((await c1.text()).includes('People poke it'))
  assert.ok((await c2.text()).includes('People poke it'))
  assert.equal(hits.get('/cached'), 1, 'good response cached')

  const e1 = await getPage(upAt + '/cached-error')
  const e2 = await getPage(upAt + '/cached-error')
  assert.ok(Buffer.from(await e1.arrayBuffer()).equals(rawIndex))
  assert.ok(Buffer.from(await e2.arrayBuffer()).equals(rawIndex))
  assert.equal(hits.get('/cached-error'), 1, 'error response cached')

  // 8. Other routes remain untouched and carry the same policy.
  for (const path of ['/app', '/docs', '/site.css']) {
    const r = await fetch(site + path)
    assert.equal(r.status, 200, path)
    assert.equal(r.headers.get('content-security-policy'), expectedPolicy, path + ' CSP')
  }
  // Cross-origin GET to / is still served (not blocked by /free's Origin check).
  const cross = await fetch(site + '/', { headers: { Origin: 'https://other.example', 'X-Test-Said': '' } })
  assert.equal(cross.status, 200)
  assert.ok(Buffer.from(await cross.arrayBuffer()).equals(rawIndex))

  console.log('ok: what people say is inserted safely, cached, bounded to 2s, and leaves the page unchanged on any failure')
} catch (e) {
  console.error(log.slice(-3000))
  throw e
} finally {
  worker.kill('SIGINT')
  await new Promise(r => worker.on('exit', r))
  upstream.close()
  upstream.closeAllConnections()
  rmSync(dir, { recursive: true, force: true })
}
