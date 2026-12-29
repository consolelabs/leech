// What the browser tests share: a headless Chrome, and a page to drive in it.
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const here = import.meta.dirname, dir = mkdtempSync(join(tmpdir(), 'leech-')), folder = join(dir, 'work')
execFileSync('mkdir', [folder])
const chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
export const sleep = ms => new Promise(r => setTimeout(r, ms))

// A port nothing is using.
export const openPort = async () => { const s = createServer().listen(0, '127.0.0.1'); await new Promise(r => s.on('listening', r)); const { port } = s.address(); await new Promise(r => s.close(r)); return String(port) }

export async function until(what, check, ms = 15000) {
  for (const end = Date.now() + ms; ;) {
    const got = await check()
    if (got) return got
    if (Date.now() > end) throw new Error('timed out: ' + what + '\n' + await page('document.body.innerText').catch(() => ''))
    await sleep(50)
  }
}

// Linux frees a hand's port a few milliseconds after the hand is gone, so one started again at once can't have it.
export const unused = port => until('port ' + port + ' is free', () => new Promise(r => {
  const s = createServer().on('error', () => r(false)).listen(port, '127.0.0.1', () => s.close(() => r(true)))
}))

export function certificate(...hosts) {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=' + hosts[0], '-addext', 'subjectAltName=' + hosts.map(h => 'DNS:' + h), '-keyout', join(dir, 'k'), '-out', join(dir, 'c')], { stdio: 'ignore' })
  return { key: readFileSync(join(dir, 'k')), cert: readFileSync(join(dir, 'c')) }
}

let browser, devtools
export async function launch(rules) {
  browser = spawn(chrome, ['--headless=new', '--disable-gpu', '--no-first-run', '--use-mock-keychain', '--remote-debugging-port=0', '--user-data-dir=' + join(dir, 'profile'), '--ignore-certificate-errors', '--window-size=900,900',
    '--host-resolver-rules=' + rules, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  devtools = await new Promise(ok => { let out = ''; browser.stderr.on('data', d => { out += d; const m = out.match(/ws:\/\/([^/]+)\S+/); if (m) ok(m[1]) }) })
}
// Something Chrome started can outlive it and hold its stderr open, which would keep the test from ending.
export const close = () => { browser?.kill(); browser?.stderr.destroy() }

export async function openTab(url) {
  const tab = await (await fetch('http://' + devtools + '/json/new?' + encodeURIComponent(url), { method: 'PUT' })).json()
  const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map(), problems = []
  let id = 0
  await new Promise(r => ws.onopen = r)
  ws.onmessage = m => { const d = JSON.parse(m.data); waiting.get(d.id)?.(d); if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description) }
  const send = (method, params = {}) => new Promise(r => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })) })
  await send('Runtime.enable'); await send('Page.enable')
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result?.result?.value }
  return Object.assign(run, { send, problems })
}

// The tab the helpers below work on. page(code) runs code in it.
let tab
export const use = t => { tab = t }
export const page = Object.assign(async code => tab ? tab(code) : '', { send: (...args) => tab.send(...args) })
Object.defineProperty(page, 'problems', { get: () => tab.problems })
export const shows = words => until('page shows ' + words, () => page('document.body.innerText.includes(' + JSON.stringify(words) + ')').catch(() => false))
export const click = words => page('[...document.querySelectorAll("button")].find(b => b.textContent === ' + JSON.stringify(words) + ').click()')
// Send is off until the last reply is saved, which is a little after its words show. A refresh before that asks for it again.
export const saved = () => until('Send is on', () => page('!document.querySelector("#send").disabled').catch(() => false))
export const tell = async words => {
  await saved()
  await page('document.querySelector("#text").value = ' + JSON.stringify(words) + '; document.querySelector("#say").requestSubmit()')
}
// Connects a company with a key, the way a person would, and picks one of its models: the first, unless named.
export const enter = async (company, key, model) => {
  if (!await page('document.querySelector("#connect").open')) {
    await click('Settings')
    await click('Companies')
    await page('[...document.querySelectorAll("#company-list button")].find(b => b.ariaLabel === ' + JSON.stringify('Connect ' + company) + ').click()')
  }
  await page('document.querySelector("#secret").value = ' + JSON.stringify(key) + '; document.querySelector("#key").requestSubmit(); document.querySelector("#settings").close()')
  if (model) await choose(company, model)
}
export const choose = async (company, model) => {
  await page('document.querySelector("#model").click(); document.querySelector("#find-model").value = ' + JSON.stringify(model) + '; document.querySelector("#find-model").oninput()')
  await page('(() => { let at = ""; for (const e of document.querySelector("#model-list").children) { if (e.tagName === "H3") at = e.textContent; else if ((at === ' + JSON.stringify(company) + ' || e.querySelector("span").textContent === ' + JSON.stringify(company) + ') && e.querySelector("b").textContent === ' + JSON.stringify(model) + ') return e.click() } throw new Error("no such model") })()')
}
export const chosen = () => page('document.querySelector("#model").textContent')
export const refresh = async () => { await page.send('Page.reload'); await sleep(300) }
export const shot = async name => { if (process.env.SHOTS) writeFileSync(join(process.env.SHOTS, name + '.png'), Buffer.from((await page.send('Page.captureScreenshot')).result.data, 'base64')) }
