// Uses the page as a person would: connecting a company, picking a model and an effort, hints, files, pictures,
// skills, commands of one's own, and both sides. A stand-in answers for GLM.
// Run ./build.sh first, then: node test/page.mjs
import { spawn, execFileSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { createServer as plain } from 'node:http'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { certificate, click, close, dir, folder, here, launch, openTab, page, refresh, shot, shows, sleep, tell, until, use } from './harness.mjs'

const seen = [], script = [], delta = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] })
const says = (text, used = 12000) => [delta({ content: text }), delta({}, 'stop'), { choices: [], usage: { prompt_tokens: used, completion_tokens: 400 } }, '[DONE]']
const uses = (name, input) => [delta({ tool_calls: [{ index: 0, id: 'c' + seen.length, type: 'function', function: { name, arguments: JSON.stringify(input) } }] }), delta({}, 'tool_calls'), '[DONE]']
const glm = createServer(certificate('api.z.ai'), async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '' }
  if (req.method === 'OPTIONS') return res.writeHead(204, cors).end()
  let body = ''
  for await (const part of req) body += part
  seen.push(JSON.parse(body))
  res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
  for (const e of script.shift() ?? says('off script')) res.write('data: ' + (typeof e === 'string' ? e : JSON.stringify(e)) + '\n\n')
  res.end()
}).listen(0, '127.0.0.1')
await new Promise(r => glm.on('listening', r))

// What the hand finds: a file, a skill, a command and instructions.
for (const d of ['src', '.claude/skills/tidy', '.claude/commands']) mkdirSync(join(folder, d), { recursive: true })
writeFileSync(join(folder, 'src/app.ts'), 'export const app = 1\n')
writeFileSync(join(folder, 'src/apple.ts'), 'x\n')
writeFileSync(join(folder, 'AGENTS.md'), 'Speak like a leech.\n')
writeFileSync(join(folder, '.claude/skills/tidy/SKILL.md'), '---\nname: tidy\ndescription: Tidies a folder\n---\nPut things away.\n')
writeFileSync(join(folder, '.claude/commands/explain.md'), '---\ndescription: Explains something\n---\nExplain $ARGUMENTS in one line.\n')

// A stand-in for Tailscale, which only says what the real one would.
const bin = join(dir, 'bin')
mkdirSync(bin)
writeFileSync(join(bin, 'tailscale'), '#!/bin/sh\nif [ "$1" = status ]; then echo \'{"Self":{"DNSName":"box.tail1234.ts.net."}}\'; exit; fi\necho "$@" >>"' + dir + '/served"\necho "Available within your tailnet: https://box.tail1234.ts.net:' + 0 + '"\nexec sleep 600\n')
chmodSync(join(bin, 'tailscale'), 0o755)

const port = await new Promise(r => { const s = plain().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)) }) })
const home = join(dir, 'home')
mkdirSync(home)
let hand
const startHand = (...flags) => {
  hand = spawn(join(here, '../dist/leech-hand'), ['--port', String(port), ...flags, folder, join(here, '../dist')], { env: { ...process.env, HOME: home, PATH: bin + ':' + process.env.PATH }, stdio: ['ignore', 'ignore', 'pipe'] })
  return new Promise((ok, fail) => { let out = ''; hand.on('exit', c => fail(new Error('hand exited ' + c + ' ' + out))); hand.stderr.on('data', d => { out += d; if (/commands run in[^]*#\w+\n/.test(out)) setTimeout(() => ok(out), 200) }) })
}
const stopHand = async () => { const gone = new Promise(r => hand.on('exit', r)); hand.kill(); await gone }
const value = () => page('document.querySelector("#text").value')
const type = words => page('(t => { t.focus(); t.value = ' + JSON.stringify(words) + '; t.setSelectionRange(t.value.length, t.value.length); t.oninput() })(document.querySelector("#text"))')
const key = (k, id = 'text') => page('document.querySelector("#' + id + '").dispatchEvent(new KeyboardEvent("keydown", { key: ' + JSON.stringify(k) + ', bubbles: true, cancelable: true }))')
const hint = words => until('the hint ' + words, () => page('!document.querySelector("#hints").hidden && document.querySelector("#hints").innerText.includes(' + JSON.stringify(words) + ')'))
const sent = n => until('request ' + n, () => seen[n - 1])
const fresh = async () => { await click('New chat'); await until('new chat', () => page('document.querySelector("#log").children.length === 0 && document.body.innerText.includes("laptop ")').catch(() => false)) }
const press = (id, words) => page('[...document.querySelectorAll("#' + id + ' button")].find(b => b.innerText.includes(' + JSON.stringify(words) + ')).click()')
const last = r => r.messages.at(-1).content

try {
  const link = (await startHand()).match(/http:\S+/)[0]
  await launch('MAP api.z.ai 127.0.0.1:' + glm.address().port)
  use(await openTab(link))
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  await shows('laptop ')
  await shot('p1-first')

  // Nothing is connected, so the message stays in the box and the companies show up.
  await shows('Connect a company')
  await tell('Hello')
  await shows('Who runs the models.')
  await shows('Not connected')
  assert.equal(await value(), 'Hello')
  await shot('p2-companies')
  await page('[...document.querySelectorAll("#company-list button")].find(b => b.ariaLabel === "Connect GLM").click()')
  await shows('goes only to GLM')
  await shot('p3-connect')
  await page('document.querySelector("#secret").value = "glm-key"; document.querySelector("#key").requestSubmit()')
  await until('GLM is connected', () => page('document.querySelector("#company-list").innerText.startsWith("Connected")'))
  // One model is turned off, and a name nobody listed is added.
  await press('settings', 'Models')
  await shows('glm-5.3-flash')
  await shot('p4-offer')
  await page('[...document.querySelectorAll("#offer-list label")].find(l => l.innerText.startsWith("glm-5.3\\n")).querySelector("input").click()')
  await page('document.querySelector("#find-offer").value = "glm-6-secret"; document.querySelector("#find-offer").oninput()')
  await press('offer-list', 'Add')
  await click('Back to the chat')
  await page('document.querySelector("#model").click()')
  await until('the picker', () => page('document.querySelector("#models").open'))
  const names = await page('[...document.querySelectorAll("#model-list .row b")].map(b => b.textContent)')
  assert.deepEqual(names, ['glm-5.4', 'glm-5.3-flash', 'glm-6-secret'])
  await shot('p5-models')
  await page('document.querySelector("#find-model").value = "flash"; document.querySelector("#find-model").oninput()')
  await key('Enter', 'find-model')
  assert.match(await page('document.querySelector("#model").textContent'), /^glm-5\.3-flash · GLM$/)
  await page('document.querySelector("#effort").value = "high"; document.querySelector("#effort").onchange()')

  // Hints, with the keyboard. A command that comes with the app runs at once.
  await type('/')
  await hint('Start a new chat'); await hint('Explains something')
  await shot('p6-commands')
  await type('/expl'); await hint('explain'); await key('Tab')
  assert.equal(await value(), '/explain ')
  await type('look at @app'); await hint('src/apple.ts')
  await shot('p7-files')
  await key('ArrowDown'); await key('ArrowUp'); await key('Enter')
  assert.equal(await value(), 'look at @src/app.ts ')
  // The folder is read again meanwhile. What was chosen stays chosen when that's done.
  await page('{ const real = fetch; self.held = new Promise(r => { self.letGo = () => { self.fetch = real; r() } }); self.fetch = (url, how) => String(url).endsWith("/around") ? held.then(() => real(url, how)) : real(url, how) }')
  await type('see @app'); await hint('src/apple.ts'); await key('ArrowDown')
  await page('self.row = document.querySelector("#hints").firstChild; letGo()')
  await until('the list is drawn again', () => page('!row.isConnected'))
  await key('Enter')
  assert.equal(await value(), 'see @src/apple.ts ')
  await type('look at @src/app.ts with $ti'); await hint('Tidies a folder'); await key('Enter')
  assert.equal(await value(), 'look at @src/app.ts with $tidy ')
  // A picture that's too wide is made smaller, and a text file goes as it is.
  await page('(async () => { const c = document.createElement("canvas"); c.width = 3000; c.height = 30; c.getContext("2d").fillRect(0, 0, 9, 9); const b = await new Promise(r => c.toBlob(r)); const d = new DataTransfer(); d.items.add(new File([b], "wide.png", { type: "image/png" })); d.items.add(new File(["a,b"], "t.csv")); d.items.add(new File([new Uint8Array([0, 255])], "x.bin")); document.querySelector("#file").files = d.files; await document.querySelector("#file").onchange() })()')
  await shows("x.bin isn't text or a picture.")
  await shows('wide.png')
  await shot('p8-attached')
  script.push(says('Looked at **all** of it.'))
  await page('document.querySelector("#say").requestSubmit()')
  await shows('Looked at all of it.')
  const first = await sent(1)
  assert.equal(first.model, 'glm-5.3-flash'); assert.equal(first.reasoning_effort, 'high')
  assert.match(first.messages[0].content, /Speak like a leech/); assert.match(first.messages[0].content, /tidy/)
  const parts = last(first), text = JSON.stringify(parts)
  for (const has of ['export const app = 1', 'Put things away.', 'a,b', 'look at @src/app.ts with $tidy']) assert.ok(text.includes(has), has)
  const picture = parts.find(p => p.type === 'image_url').image_url.url
  assert.match(picture, /^data:image\/jpeg;base64,/)
  assert.equal(await page('(async () => { const i = new Image(); i.src = ' + JSON.stringify(picture) + '; await i.decode(); return i.width })()'), 2000)

  // How much it holds, at the top and on the right.
  await shows('12.4k')
  await shows('12.4k of 1M tokens, 1%')
  await shot('p9-chat')

  // A command of one's own runs once, without a question, even if the page is refreshed. The model hears of it next time.
  await tell('!echo once >> own.txt; sleep 2; echo leeches')
  await shows('You ran'); await until('it runs', () => { try { return readFileSync(join(folder, 'own.txt'), 'utf8') } catch {} })
  await refresh()
  await shows('Running')
  await until('it is done', () => page('[...document.querySelectorAll(".ran .out")].some(o => o.textContent.includes("leeches"))'))
  assert.equal(readFileSync(join(folder, 'own.txt'), 'utf8'), 'once\n')
  assert.equal(seen.length, 1, 'nobody else was told')
  await refresh()
  await until('it is still there, once', () => page('document.querySelectorAll(".ran").length === 1'))

  // The effort can change halfway. A command from a file is filled in.
  await page('document.querySelector("#effort").value = "max"; document.querySelector("#effort").onchange()')
  script.push(uses('laptop_edit_file', { path: 'src/app.ts', old_text: 'app = 1', new_text: 'app = 2' }), uses('write_file', { path: 'plan.md', text: '# A plan' }), says('Changed it.', 500000))
  await tell('/explain the ring')
  await shows('edit_file on laptop')
  const second = await sent(2)
  assert.equal(second.reasoning_effort, 'max')
  assert.match(JSON.stringify(last(second)), /Explain the ring in one line\./)
  assert.match(JSON.stringify(second.messages), /leeches/)
  await click('Change it')
  await shows('Changed it.')
  await shows('50%')
  await press('tabs', 'Changes 1')
  await shows('+ app = 2')
  await shot('p10-changes')
  await press('tabs', 'Files 1')
  await shows('# A plan')
  assert.equal(readFileSync(join(folder, 'src/app.ts'), 'utf8'), 'export const app = 2\n')

  // The sides can be put away, and stay away.
  await click('Details'); await click('Menu')
  await refresh(); await shows('Changed it.')
  const wide = id => page('document.querySelector("#' + id + '").getBoundingClientRect().width > 0')
  assert.ok(!await wide('side') && !await wide('panel'))
  await shot('p11-no-sides')
  await click('Details'); await click('Menu')
  assert.ok(await wide('side') && await wide('panel'))
  // On a phone, each opens over the chat.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 760, deviceScaleFactor: 1, mobile: true })
  assert.ok(!await wide('side') && !await wide('panel'))
  assert.ok(await page('document.documentElement.scrollWidth <= innerWidth'), 'no sideways scrolling')
  await shot('p12-phone')
  await click('Details'); assert.ok(await wide('panel')); await shot('p13-phone-details')
  await click('Details'); await click('Menu'); assert.ok(await wide('side') && !await wide('panel'))
  await click('Settings'); await shot('p14-phone-settings'); await click('Back to the chat')
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

  // Another model of the same company goes on with this chat, from the next message. It can't look at pictures, so it's
  // told there was one, and the one that can gets it back.
  const pickModel = async name => { await page('document.querySelector("#model").click()'); await until('the picker', () => page('document.querySelector("#models").open')); await press('model-list', name) }
  const addPicture = () => page('(async () => { const c = document.createElement("canvas"); const b = await new Promise(r => c.toBlob(r)); const d = new DataTransfer(); d.items.add(new File([b], "p.png", { type: "image/png" })); document.querySelector("#file").files = d.files; await document.querySelector("#file").onchange() })()')
  await fresh()
  const asked = seen.length + 1, here1 = await page('sessionStorage.chat')
  await addPicture(); await shows('p.png')
  script.push(says('A black square.'))
  await type('what is this?'); await page('document.querySelector("#say").requestSubmit()')
  await shows('A black square.')
  const saw = await sent(asked)
  assert.ok(JSON.stringify(saw).includes('image_url'))
  await page('document.querySelector("#model").click()'); await shows('If it\'s not from GLM, all of this chat goes to its company'); await shot('p14-switch')
  await page('document.querySelector("#models").close()')
  await pickModel('glm-5.4'); await pickModel('glm-6-secret')
  assert.match(await page('document.querySelector("#model").textContent'), /^glm-6-secret/)
  assert.equal(await page('sessionStorage.chat'), here1); assert.equal(seen.length, asked, 'picking sends nothing')
  script.push(says('I took over.'))
  await type('who are you?'); await page('document.querySelector("#say").requestSubmit()')
  await shows('From here on, glm-6-secret answers.'); await shows('I took over.')
  const switched = await sent(asked + 1)
  assert.equal(switched.model, 'glm-6-secret'); assert.ok(!JSON.stringify(switched).includes('image_url')); assert.match(JSON.stringify(switched), /this one was left out/)
  assert.match(switched.messages[0].content, /Speak like a leech/); assert.deepEqual(switched.tools, saw.tools)
  await shot('p14-switched')
  await refresh(); await shows('From here on, glm-6-secret answers.')
  assert.match(await page('document.querySelector("#model").textContent'), /^glm-6-secret/)
  await pickModel('glm-5.3-flash')
  script.push(says('And back.'))
  await type('and now?'); await page('document.querySelector("#say").requestSubmit()')
  await shows('And back.')
  const back = await sent(asked + 2)
  assert.equal(back.model, 'glm-5.3-flash'); assert.ok(JSON.stringify(back.messages[1]) === JSON.stringify(saw.messages[1]), 'the picture is back')

  // One that can't look at pictures says so before anything is sent.
  await fresh()
  assert.match(await page('document.querySelector("#model").textContent'), /flash/)
  await page('document.querySelector("#model").click()'); await press('model-list', 'glm-6-secret')
  await type('hi'); const before = seen.length
  await addPicture()
  await shows("can't look at pictures")
  assert.equal(seen.length, before)

  // Where another computer's folder is, the command for it is shown.
  await click('Add hand'); await click('Over SSH')
  assert.match(await page('document.querySelector("#start").textContent'), /^ssh -t -L 8378:127\.0\.0\.1:8378 you@server \.leech\/bin\/leech-hand --origin http:\S+ --name server --port 8378 some\/folder$/)
  await shot('p15-ssh')
  await click('Over Tailscale')
  assert.match(await page('document.querySelector("#start").textContent'), /--share tailscale ~\/some\/folder$/)

  // The window changes size while the page is still being read.
  const early = await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'new MutationObserver(() => { if (document.body?.dataset.look && !document.querySelector("#menu")) { self.early = true; dispatchEvent(new Event("resize")) } }).observe(document, { subtree: true, childList: true, attributes: true })' })
  await refresh()
  await until('the page is back', () => page('document.readyState === "complete"').catch(() => false))
  assert.ok(await page('self.early'), 'it was early enough')
  await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: early.result.identifier })
  assert.deepEqual(page.problems, [])

  // Shared on a tailnet, the hand answers to that name and no other, and stops sharing when it ends.
  await stopHand()
  writeFileSync(join(bin, 'tailscale'), readFileSync(join(bin, 'tailscale'), 'utf8').replace('ts.net:0', 'ts.net:' + port))
  const out = await startHand('--share', 'tailscale')
  const token = out.match(/https:\/\/box\.tail1234\.ts\.net:\d+\/#(\w+)/)?.[1]
  assert.ok(token, out)
  assert.match(readFileSync(join(dir, 'served'), 'utf8'), new RegExp('^serve --https=' + port + ' http://127.0.0.1:' + port + '$', 'm'))
  const status = host => new Promise((ok, fail) => { import('node:http').then(h => h.get({ port, host: '127.0.0.1', path: '/hello', headers: { Host: host, Authorization: 'Bearer ' + token } }, r => { r.resume(); ok(r.statusCode) }).on('error', fail)) })
  assert.equal(await status('127.0.0.1:' + port), 200)
  assert.equal(await status('box.tail1234.ts.net:' + port), 200)
  assert.notEqual(await status('evil.example:' + port), 200)
  assert.equal((await fetch('http://127.0.0.1:' + port + '/around')).status, 401)
  await stopHand()
  await until('sharing has stopped', () => { try { execFileSync('pgrep', ['-f', join(bin, 'tailscale') + ' serve']); return false } catch { return true } })
  console.log('ok: companies, models, effort, hints, files, pictures, skills, commands, both sides, and sharing')
} finally {
  hand?.kill(); close(); glm.close(); glm.closeAllConnections()
}
