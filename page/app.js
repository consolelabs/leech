// Moves bytes for leech.wasm: rows to IndexedDB, requests to a model, approved calls to the hands.
// What happens next is always decided in there.

import tabTools from './tools.js'
import * as chatgpt from './chatgpt.js'
import { Leech, OP, pack, read, reopen, store, unpack, write } from './chat.js'
import { Hints, attach, best, hasWord, trigger } from './compose.js'
import { $, company, el, firstPick, forget, hasKey, keyFor, look, onPlan, openConnect, openModels, openSettings, page, pick, picked, ready, relayHelp, saveUsed, short, usable } from './settings.js'

const sleep = ms => new Promise(r => setTimeout(r, ms))

// ---- hands: anything that answers the calls described in the README

// By name: { url, token, folder, tools, relay }. The links are kept for this tab only.
let hands = new Map(), unreachable = []
const links = () => JSON.parse(sessionStorage.hands ?? '[]')
function addLink(link) {
  const { origin, hash } = new URL(link)
  sessionStorage.hands = JSON.stringify([...links().filter(l => l.url !== origin), { url: origin, token: hash.slice(1) }])
}

const offer = (list, place) => list.map(({ name, description, input_schema }) => ({ name, description, input_schema, place }))

// Takes only what it needs from a hand's answer, and refuses tools a model would. A chat can't drop a
// bad tool once it has started.
function checked({ name, folder, tools, relay }) {
  if (!/^[a-z0-9-]{1,32}$/.test(name) || !Array.isArray(tools)) throw new Error("This isn't a hand, or its name isn't made of a-z, 0-9 and -.")
  const trial = new Leech()
  try { trial.call(OP.setUp, JSON.stringify({ provider: 'claude', model: '', tools: offer(tools, name) })) } catch (e) { throw new Error(name + " has a tool models can't use. " + e.message) } finally { trial.close() }
  return { name, folder: String(folder ?? ''), tools, relay: relay === true }
}

async function connect() {
  if (location.hash) { addLink(location.href); history.replaceState(null, '', location.pathname) }
  const found = new Map(), missing = []
  const answers = await Promise.allSettled(links().map(async l => ({ ...l, ...checked(await talk(l, '/hello')) })))
  answers.forEach((a, i) => {
    const { url } = links()[i]
    if (a.status === 'rejected') missing.push(url + ': ' + a.reason.message)
    else if (found.has(a.value.name)) missing.push(url + ': another hand is already called ' + a.value.name)
    else found.set(a.value.name, a.value)
  })
  hands = found
  unreachable = missing
  for (const name of around.keys()) if (!hands.has(name)) around.delete(name)
  await lookAround()
}

// What's in each hand's folder to point at: { files, skills, notes }. Not every hand can say.
const around = new Map()
let looked = 0
async function lookAround() {
  looked = Date.now()
  await Promise.all([...hands.values()].map(async h => {
    if (!h.tools.some(t => t.name === 'shell')) return
    const a = await talk(h, '/around').catch(() => null)
    if (Array.isArray(a?.files) && Array.isArray(a.skills)) around.set(h.name, { files: a.files.map(String), skills: a.skills, notes: String(a.notes ?? '') })
  }))
}
const skills = () => [...around].flatMap(([place, a]) => a.skills.map(s => ({ ...s, place })))

// Safari counts a hand's http address as unsafe on an https page, even on this computer (WebKit bug 171934).
const blocked = url => location.protocol === 'https:' && url.startsWith('http:') && navigator.vendor.startsWith('Apple')

async function send({ url, token }, path, method = 'GET', body) {
  const r = await fetch(url + path, { method, body, headers: { Authorization: 'Bearer ' + token } }).catch(() => { throw new Error(blocked(url) ? "Safari doesn't let websites reach a hand on your computer. Open this page in Chrome and add the link there." : 'No answer from ' + url + '.') })
  if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'Open or add the link this hand printed last.' : 'The hand answered ' + r.status + '.'), { status: r.status })
  return r
}
const talk = async (...args) => (await send(...args)).json()
const hand = (name, ...rest) => {
  if (!hands.has(name)) throw new Error(name + " isn't connected.")
  return talk(hands.get(name), ...rest)
}

// ---- the model

const core = new Leech(), all = JSON.parse(core.text(OP.providers))
// The site may offer models that need no key. deploy/worker.js answers here if so.
const free = all.find(p => p.id === 'free')
free.models = await fetch(free.ways[0].url.replace('/v1/chat/completions', '')).then(async r => r.ok ? (await r.json()).models ?? [] : []).catch(() => [])
page.providers = free.models.length ? all : all.filter(p => p !== free)
page.facts = (provider, model) => JSON.parse(core.text(OP.facts, JSON.stringify({ provider, model })))
page.now = () => ({ provider: provider().id, model: model() })
page.relay = () => [...hands.values()].find(h => h.relay)
page.changed = p => { if (p) problem = ''; render(); wake() }
page.guide = relay => guide(relay)
page.picked = (id, name) => {
  next = state.set_up && (id !== state.provider || name !== state.model) ? { provider: id, model: name } : null
  pick(id, name)
  problem = ''
  render()
  $('text').focus()
}
const relay = page.relay
// Picked for the next message, which is what makes it count.
let next = null
// Whom the next request goes to: whoever this chat is with, or was just picked for its next message.
const whom = () => !state.set_up ? picked : state.phase === 'Idle' && next ? next : state
const provider = () => company(whom().provider) ?? { id: '', name: whom().provider === 'free' ? free.name : whom().provider, ways: [], models: [] }
const model = () => whom().model
const facts = () => whom() === state ? state.facts : page.facts(whom().provider, whom().model)

const RETRY = new Set([408, 429, 500, 502, 503, 504, 529])

// Once `signal` says to stop, nothing here touches the chat any more: another request may have begun.
async function ask(body, show, signal) {
  const p = provider(), way = JSON.parse(leech.text(OP.way, JSON.stringify({ key: await keyFor(p), chat })))
  signal.throwIfAborted()
  const r = p.relay ? await throughHand(way, body, signal) : await fetch(way.url, { method: 'POST', body, signal, headers: { 'Content-Type': 'application/json', ...Object.fromEntries(way.headers.map(h => [h.name, h.value])) } })
    .catch(e => { throw new Error('No answer from ' + new URL(way.url, location).host + '. ' + e.message) })
  if (!r.ok) {
    const why = await r.json().catch(() => null), said = why?.error?.message ?? why?.message ?? why?.error
    throw Object.assign(new Error(typeof said === 'string' ? said : p.name + ' answered ' + r.status + '.'), { status: r.status, wait: Number(r.headers.get('retry-after')) * 1000 })
  }
  signal.throwIfAborted()
  leech.call(OP.streamStart)
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read()
    signal.throwIfAborted()
    if (done) break
    show(leech.text(OP.streamPush, value))
  }
  const broken = leech.text(OP.streamBroken)
  if (broken) throw new Error(broken)
}

// The same request, sent by a hand, for companies that turn browsers away.
async function throughHand({ url, headers }, body, signal) {
  const via = relay(), path = '/asks/' + crypto.randomUUID()
  const drop = () => send(via, path + '/stop', 'POST').catch(() => {})
  const sent = send(via, path, 'POST', JSON.stringify({ url, headers, body: new TextDecoder().decode(body) }))
  // The hand can only end a request it already has.
  signal.addEventListener('abort', () => { removeEventListener('pagehide', drop); sent.then(drop, drop) })
  await sent
  signal.throwIfAborted()
  addEventListener('pagehide', drop)
  let from = 0
  const next = async () => {
    for (;;) {
      signal.throwIfAborted()
      const r = await send(via, path + '/' + from), bytes = new Uint8Array(await r.arrayBuffer())
      const done = r.headers.get('x-ask-done') === 'true', status = Number(r.headers.get('x-ask-status'))
      from += bytes.length
      if (done && !bytes.length) { removeEventListener('pagehide', drop); drop() }
      if (done && !bytes.length && r.headers.get('x-ask-error')) throw new Error(r.headers.get('x-ask-error'))
      if (status && (bytes.length || done)) return { bytes, done: done && !bytes.length, status, wait: r.headers.get('x-ask-wait') ?? '' }
      await sleep(100)
    }
  }
  let part = await next()
  return new Response(new ReadableStream({
    async pull(to) { if (part.done) return to.close(); to.enqueue(part.bytes); part = await next() },
    cancel: drop,
  }), { status: part.status, headers: { 'retry-after': part.wait } })
}

// ---- the chat

const chat = sessionStorage.chat ??= crypto.randomUUID()
let leech, state, partial = '', problem = '', note = '', again = false, resume = () => {}
const wake = () => { again = true; resume() }
// The request on its way, and whether the person wants the reply to end.
let asking, stopping = false
// Calls to send because Run was just clicked, calls being watched, calls their hand turned out to
// know nothing about, and what went wrong with the rest.
const toSend = new Set(), watched = new Set(), unsure = new Set(), deciding = new Set(), trouble = new Map()
const isOpen = call => state.calls.some(c => c.call === call)

// Makes a row, stores it, and only then lets it count. One at a time.
let last = Promise.resolve()
const commit = (...args) => last = last.catch(() => {}).then(() => commitNow(...args))
async function commitNow(op, input, arg) {
  const seq = state.next_seq
  const row = leech.call(op, input, arg)
  if (!row.length) return
  await store(row, chat, seq)
  leech.call(OP.saved)
  state = leech.state()
  render()
}
const finish = (call, words, is_error) => commit(OP.finish, JSON.stringify({ text: words, is_error }), call)

async function askModel() {
  const { signal } = asking = new AbortController()
  // Stop never waits for a slow answer, whatever is being waited for.
  const stopped = new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason)))
  stopped.catch(() => {})
  for (let tries = 0; ; tries++) {
    partial = ''
    render()
    try {
      await Promise.race([ask(leech.call(OP.request), fresh => { partial += fresh; render() }, signal), stopped])
      partial = ''
      return await commit(OP.reply)
    } catch (e) {
      partial = ''
      if (signal.aborted) return
      if (e.status === 401) { const p = provider(); problem = p.name + (onPlan(p) ? ' ended your ChatGPT sign-in.' : ' rejected that API key.'); forget(p); return }
      // A chat that can't be shortened goes on whole. An empty stream says there's no summary.
      if (state.shortening && (e.status === 400 || e.status === 413)) { console.warn('Not shortened: ' + e.message); leech.call(OP.streamStart); return await commit(OP.reply) }
      if (e.name === 'ConstraintError' || (e.status && !RETRY.has(e.status)) || tries === 4) { problem = e.message; return }
      status('Trying again: ' + e.message)
      await Promise.race([sleep(e.wait || 1000 * 2 ** tries), stopped]).catch(() => {})
      if (signal.aborted) return
    }
  }
}

// Ends the reply, also one that waits to be tried again or that went wrong. `run` saves that it ended.
function stop() {
  stopping = true
  problem = ''
  asking?.abort()
  render()
  wake()
}

// Settles a call that was approved, or reports that nobody can know.
async function follow({ call, ask }) {
  const path = '/calls/' + chat + '-' + call
  let now = await hand(ask.place, path)
  const send = toSend.delete(call)
  if (now === 'Unknown' && send) {
    try { now = await hand(ask.place, path, 'POST', JSON.stringify({ tool: ask.tool, input: ask.input })) } catch (e) {
      if (e.status !== 400) throw e
      return finish(call, ask.place + " can't run this. It may no longer offer " + ask.tool + '.', true)
    }
  }
  while (now === 'Running' && isOpen(call)) { await sleep(500); now = await hand(ask.place, path) }
  if (!isOpen(call)) return
  if (now === 'Unknown') { unsure.add(call); return }
  if (now === 'Lost') return finish(call, 'This was interrupted. It may have run, fully or in part.', true)
  await finish(call, now.Done.output, now.Done.is_error)
}

// Runs a script up to its next calls, or to its end. script.js says what a worker is for.
let runner
const inWorker = work => new Promise((ok, no) => {
  runner ??= new Worker('script.js')
  const over = why => { runner.terminate(); runner = null; no(new Error(why)) }
  runner.onmessage = ({ data }) => data.wrong ? over("The script couldn't be run. " + data.wrong) : ok(data.said)
  runner.onerror = () => over("The part of leech that runs scripts couldn't be loaded.")
  runner.postMessage(work)
})
async function runScript(call) {
  const work = leech.text(OP.work, String(Date.now()), call), outcome = JSON.parse(await inWorker(work))
  await commit(OP.scripted, JSON.stringify({ at: JSON.parse(work).at, outcome }), call)
}

async function runHere({ call, ask }) {
  if (ask.tool === 'script') return runScript(call)
  const past = state.shown.flatMap(s => s.Tool?.answer ? [{ ...s.Tool, input: JSON.parse(s.Tool.input) }] : [])
  let answer, failed = false
  try {
    const tool = tabTools.find(t => t.name === ask.tool)
    if (!tool) throw new Error('This tool is no longer available.')
    answer = String(await Promise.race([tool.run(ask.input, past), sleep(60000).then(() => { throw new Error('It took longer than a minute.') })]))
  } catch (e) { answer = e.message; failed = true }
  await finish(call, answer, failed)
}

// A command the person runs on a hand themselves. What came out goes along with their next message. Its
// name is stored before it's sent, so a refresh finds it again and never sends it twice.
let own = JSON.parse(sessionStorage['own:' + chat] ?? 'null'), ownTrouble = ''
const dropOwn = () => { own = null; ownTrouble = ''; delete sessionStorage['own:' + chat] }
async function runOwn(command) {
  const h = [...hands.values()].find(h => h.tools.some(t => t.name === 'shell'))
  if (!h) { note = 'Connect a hand to run commands. Add hand shows how.'; return false }
  await begin('! ' + command)
  own = { seq: state.next_seq, id: 'own-' + crypto.randomUUID(), place: h.name, command }
  sessionStorage['own:' + chat] = JSON.stringify(own)
  followOwn(true)
  return true
}
async function followOwn(start) {
  const { id, place, command } = own, path = '/calls/' + id
  ownTrouble = ''
  render()
  try {
    let now = start ? await hand(place, path, 'POST', JSON.stringify({ tool: 'shell', input: { command } })).catch(() => hand(place, path)) : await hand(place, path)
    while (now === 'Running') { await sleep(300); now = await hand(place, path) }
    if (now === 'Unknown') note = place + ' has no record of ' + command + '. It may not have run.'
    else await commit(OP.aside, JSON.stringify({ kind: 'Ran', name: command, media: '', body: now === 'Lost' ? 'This was interrupted. It may have run, fully or in part.' : now.Done.output }))
    dropOwn()
  } catch (e) { ownTrouble = e.message }
  render()
}

async function run() {
  for (;;) {
    again = false
    for (const c of state.calls) {
      if (!['Result', 'Check'].includes(c.need) || watched.has(c.call) || unsure.has(c.call) || trouble.has(c.call)) continue
      watched.add(c.call)
      follow(c).catch(e => trouble.set(c.call, e.message)).finally(() => { watched.delete(c.call); render(); wake() })
    }
    const here = state.calls.find(c => c.need === 'Here')
    try {
      if (here && !problem) await runHere(here)
      else if (stopping) {
        stopping = false
        while (state.phase === 'Model') await commit(OP.stop)
      }
      else if (state.phase === 'Model' && ready(provider()) && !problem) await askModel()
      else if (!again) await new Promise(r => { resume = r })
    } catch (e) { problem = e.message }
    render()
  }
}

// ---- drawing

const status = words => { $('status').textContent = words }
function button(words, act, name = 'btn no') {
  const b = el('button', name, words)
  b.onclick = async () => { b.disabled = true; try { await act() } catch (e) { problem = e.message } b.disabled = false; render(); wake() }
  return b
}

// The parts of Markdown that models use most. Anything else is shown as it was written, links included.
function markdown(words) {
  const box = el('div', 'text'), marks = (to, line) => { for (const part of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) { if (/^\*\*[^*]+\*\*$/.test(part)) to.append(el('b', '', part.slice(2, -2))); else if (/^`[^`]+`$/.test(part)) to.append(el('code', '', part.slice(1, -1))); else to.append(part) } return to }
  let code, para
  for (const line of words.trim().split('\n')) {
    const [, title] = line.match(/^#{1,6} (.+)/) ?? [], [, indent, item] = line.match(/^(\s*)[-*] (.+)/) ?? []
    if (/^\s*```/.test(line)) { if (code) code = null; else box.append(code = el('pre')); para = null }
    else if (code) code.append((code.firstChild ? '\n' : '') + line)
    else if (!line.trim()) para = null
    else if (title) { box.append(marks(el('h3'), title)); para = null }
    else if (item) { const li = marks(el('div', 'li'), item); li.style.marginLeft = indent.length + 'ch'; box.append(li); para = null }
    else if (para) marks(para, '\n' + line)
    else box.append(para = marks(el('p'), line))
  }
  return box
}

// Characters that reorder, hide or don't show in text are spelled out, so what's approved is what's seen.
// The joiners and selectors inside an emoji stay.
const spell = words => words.replace(/\p{Extended_Pictographic}[\u200d\ufe0f\u{1f3fb}-\u{1f3ff}\p{Extended_Pictographic}]*|(?![\n\t])[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu,
  c => /^\p{Extended_Pictographic}/u.test(c) ? c : '<U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '>')

// An edit reads best as before and after. One with anything else in it, or with characters that wouldn't
// show, isn't drawn this way.
function drawEdit(args) {
  const { path, old_text, new_text } = args, texts = [path, old_text, new_text]
  if (Object.keys(args).length !== 3 || !texts.every(t => typeof t === 'string') || /[\n\t]/.test(path) || /[\0-\x08\x0b-\x1f\x7f-\x9f]/.test(texts.join(''))) return
  const box = el('div'), side = (mark, name, text) => el('pre', name, spell(text).split('\n').map(l => mark + l.replaceAll('\t', '⇥ ')).join('\n'))
  box.append(el('pre', 'path', spell(path) + (old_text ? '' : ' (new file)')))
  if (old_text) box.append(side('- ', 'before', old_text))
  if (new_text) box.append(side('+ ', 'after', new_text))
  return box
}

function drawTool({ call, name, tool, input, place, answer, script }) {
  const open = state.calls.find(c => c.call === call), here = place === 'Here'
  const asks = !answer && open && !here && (open.need === 'Approval' || unsure.has(call))
  const box = el('div', asks ? 'tool wait' : 'tool'), title = el('header'), what = el('span')
  let args = {}
  try { args = JSON.parse(input) } catch {}
  const entries = Object.entries(args), short = here ? name : tool
  what.append(el('b', '', short), here ? ' in this tab' : ' on ' + place, script === null || script === undefined ? '' : ', from the script')
  title.append(what, el('em', '', asks ? 'waiting for you' : answer ? answer.is_error ? "didn't work" : 'done' : ''))
  // One text field reads best as it is. Anything else is shown whole, so nothing is approved unseen.
  box.append(title, (!here && short === 'edit_file' && drawEdit(args)) || el('pre', short === 'shell' ? 'sh' : '', spell(entries.length === 1 && typeof entries[0][1] === 'string' ? entries[0][1] : JSON.stringify(args, null, 2))))
  if (answer) { box.append(el('pre', answer.is_error ? 'out error' : 'out', answer.text)); return box }
  if (!open || here) return box
  const acts = el('div', 'acts')
  box.append(acts)
  const giveUp = () => button('Give up on it', () => finish(call, 'The connection to ' + place + ' was lost. This may have run, fully or in part.', true))
  if (asks) {
    const [ask, does] = { edit_file: ['Change this?', 'Change it'], read_file: ['Read this?', 'Read it'] }[short] ?? ['Run this?', 'Run']
    acts.append(el('div', 'q', '△ ' + ask))
    if (unsure.has(call)) acts.append(el('div', 'error', 'You approved this before, but ' + place + ' has no record of it. If it ran somewhere else, it would run twice.'))
    if (!hands.has(place)) acts.append(el('div', 'error', place + " isn't connected."))
    // Only the first answer counts. An approval is still being saved when the buttons are there to click again.
    const once = act => async () => { if (deciding.has(call)) return; deciding.add(call); try { await act() } finally { deciding.delete(call) } }
    const yes = button(unsure.has(call) ? 'Run it anyway' : does, once(async () => {
      if (open.need !== 'Result') await commit(OP.approve, '', call)
      toSend.add(call)
      unsure.delete(call)
    }), 'btn yes')
    yes.disabled = !hands.has(place)
    acts.append(yes, button("Don't", once(() => commit(OP.refuse, '', call)), 'btn no'))
  } else if (trouble.has(call)) {
    acts.append(el('div', 'error', trouble.get(call)), button('Try again', () => trouble.delete(call), 'btn'), giveUp())
  } else {
    acts.append(el('div', 'soft cur', 'Running '), button('Stop', async () => { await commit(OP.endScript, '', call); await hand(place, '/calls/' + chat + '-' + call + '/stop', 'POST') }))
  }
  return box
}

function drawHands() {
  const inChat = new Set(state.places.map(p => p.now))
  const rows = [...hands.values()].map(h => { const row = el('div', 'hand'); row.append(el('b', '', h.name), ' ' + h.folder + (state.set_up && !state.moved && !inChat.has(h.name) ? ' (new chats only)' : '')); return row })
  if (!rows.length && !unreachable.length) rows.push(el('div', 'none', 'No hand connected'))
  $('hands').replaceChildren(...rows, ...unreachable.map(w => el('div', 'error', w)))
  $('menu').textContent = unreachable.length ? 'Menu (!)' : 'Menu'
}

// A chat that was moved here has tools from another computer, or from a hand that's called something else now.
// Which hand gets them is for the person to say: a hand with the same name may be another computer.
const homeless = () => state.moved && state.phase === 'Idle' ? state.places.filter(p => !hands.has(p.now)) : []
function drawPlace({ name }) {
  const box = el('div', 'tool'), acts = el('div', 'acts')
  box.append(el('header', '', 'Where should this chat work now?'), acts)
  acts.append(el('div', 'soft', hands.size ? 'It used a hand called ' + name + '. The hand you pick asks before every step, as always.' : 'It used a hand called ' + name + '. Connect one to go on working with files, or just keep talking.'))
  for (const h of hands.values()) acts.append(button('On ' + h.name + ', in ' + h.folder, () => state.phase === 'Idle' && !sending && commit(OP.move, JSON.stringify(state.places.map(p => p.name === name ? { name, now: h.name, folder: h.folder } : p))), 'btn'))
  if (!hands.size) acts.append(button('Add hand', () => guide(), 'btn'))
  return box
}

// A command the person ran, as it's running or done.
function drawRan(command, output) {
  const box = el('div', 'tool ran'), title = el('header')
  title.append(el('span', '', 'You ran'))
  box.append(title, el('pre', 'sh', spell(command)))
  if (output) box.append(el('pre', 'out', output))
  return box
}
const MARKS = { Image: '▣ ', File: '@', Skill: '$', Ran: '! ' }
function drawUser({ text, sent }) {
  const box = el('div', 'user', text)
  if (sent?.length) { const along = el('div', 'sent'); along.append(...sent.map(s => el('span', '', MARKS[s.kind] + s.name))); box.append(along) }
  return box
}

const draw = {
  User: drawUser,
  Ran: s => drawRan(s.command, s.output),
  Text: s => markdown(s.text),
  Thinking: s => { const box = el('details', 'thinking'); box.append(el('summary', '', 'Thought about it'), s.text); return box },
  Tool: drawTool,
  Stopped: s => el('div', 'stopped', s.reason),
  Switched: s => el('div', 'stopped', 'From here on, ' + s.model + ' answers.'),
  Shortened: () => el('div', 'stopped', 'This chat got long, so the model now works from a summary of the older messages.'),
}

function drawModel() {
  const p = provider(), can = facts(), none = !state.set_up && !usable()
  $('about').hidden = state.set_up || p !== free
  $('about').textContent = 'Free, up to a daily limit. What you send goes through this site to ' + (model().startsWith('gpt-6') ? 'OpenAI.' : 'Cloudflare.')
  $('model').textContent = none ? 'Connect a company' : model() ? model() + ' · ' + p.name : 'Pick a model'
  const now = state.set_up ? state.effort : picked.effort, effort = can.efforts.includes(now) ? now : ''
  const wanted = can.efforts.includes(nextEffort) ? nextEffort : effort
  // Once a chat has an effort, it can be changed but not taken back.
  const choices = [...(state.set_up && effort ? [] : ['']), ...can.efforts]
  if ($('effort').dataset.of !== choices.join()) { $('effort').dataset.of = choices.join(); $('effort').replaceChildren(...choices.map(e => new Option(e ? e[0].toUpperCase() + e.slice(1) : 'Default', e))) }
  $('effort').value = wanted
  $('effort').hidden = none || !can.efforts.length
}
// Picked for the next message, which is what makes it count.
let nextEffort = ''

// ---- the right side

const SHEETS = ['chat', 'changes', 'files']
let sheet = SHEETS.includes(localStorage.sheet) ? localStorage.sheet : 'chat', sheetFrom = ''
const calls = name => state.shown.flatMap(s => s.Tool && s.Tool.answer && !s.Tool.answer.is_error && (name === 'edit_file' ? s.Tool.place !== 'Here' && s.Tool.tool === 'edit_file' : s.Tool.place === 'Here' && s.Tool.name === name) ? [{ place: s.Tool.place, args: JSON.parse(s.Tool.input) }] : [])

function download(blob, name) {
  const a = el('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
async function save() {
  try {
    if (state.set_up) download(await pack(leech, chat), (state.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'chat') + '.leech')
    note = state.set_up ? 'Saved to your downloads. The file holds everything in this chat, so mind who you give it to.' : "There's nothing to save yet."
  } catch (e) { problem = e.message }
  render()
}

function drawPanel() {
  const changes = new Map(), files = new Map(calls('write_file').map(c => [c.args.path, c.args.text]))
  for (const c of calls('edit_file')) { const key = c.place + ': ' + c.args.path; changes.set(key, [...(changes.get(key) ?? []), c.args]) }
  const { used, context, limit, sent, wrote } = state.usage, full = context ? Math.min(100, Math.round(used * 100 / context)) : 0
  $('room').hidden = !used
  $('used').textContent = short(used)
  $('ring').setAttribute('stroke-dasharray', full + ' 100')
  $('room').ariaLabel = 'This chat holds ' + short(used) + ' tokens' + (context ? ', ' + full + '% of what fits' : '')
  for (const b of $('tabs').children) {
    const n = { changes: changes.size, files: files.size }[b.dataset.tab]
    b.textContent = { chat: 'This chat', changes: 'Changes', files: 'Files' }[b.dataset.tab] + (n ? ' ' + n : '')
    b.ariaSelected = String(b.dataset.tab === sheet)
  }
  const notes = [...around].filter(([, a]) => a.notes).map(([place]) => place), from = JSON.stringify([sheet, state.usage, state.shown.length, state.calls.length, model(), provider().name, state.set_up, usable(), $('effort').value, notes, skills().map(s => s.name)])
  // What someone unfolded or selected stays while nothing here changed.
  if (from === sheetFrom) return
  sheetFrom = from
  const out = []
  if (sheet === 'chat') {
    const meter = el('div', 'meter'), bar = el('i')
    bar.style.width = full + '%'
    meter.append(bar)
    out.push(el('h2', '', 'Context'), el('p', '', !used ? 'Counted once the first reply is in.' : short(used) + (context ? ' of ' + short(context) + ' tokens, ' + full + '%' : ' tokens')))
    if (used && context) out.push(meter)
    if (used && limit) out.push(el('p', 'soft', 'Past ' + short(limit) + ', older messages are summed up.'))
    const list = el('dl'), line = (a, b) => list.append(el('dt', '', a), el('dd', '', b))
    const known = state.set_up || (usable() && model())
    line('Model', known ? model() : 'none yet'); line('Company', known ? provider().name : 'none yet')
    if (known && facts().efforts.length) line('Effort', $('effort').value || 'default')
    line('Your messages', String(state.shown.filter(s => s.User).length))
    line('Sent in all', short(sent) + ' tokens'); line('Written in all', short(wrote) + ' tokens')
    out.push(el('h2', '', 'This chat'), list)
    if (notes.length) out.push(el('h2', '', 'Instructions'), el('p', 'soft', 'New chats read AGENTS.md or CLAUDE.md on ' + notes.join(', ') + '.'))
    if (state.set_up) { const b = el('button', 'plain', 'Save to a file'); b.onclick = save; out.push(el('h2', '', 'Move it'), el('p', 'soft', 'To go on in the terminal or another browser, save this chat and open the file there with /import.'), b) }
    const mine = skills().filter(s => !s.command)
    if (mine.length) out.push(el('h2', '', 'Skills'), ...mine.map(s => { const b = el('button', 'row'); b.append(el('b', '', '$' + s.name), el('span', '', s.about)); b.onclick = () => insert('$' + s.name + ' '); return b }))
  }
  if (sheet === 'changes') {
    if (!changes.size) out.push(el('p', 'soft', 'Files that leech changes on your hands show up here.'))
    for (const [key, all] of changes) { const d = el('details'), s = el('summary', '', key); d.open = changes.size < 4; d.append(s, ...all.map(a => { const box = drawEdit(a) ?? el('div', 'tool'); box.querySelector('.path')?.remove(); box.classList.add('tool'); return box })); out.push(d) }
  }
  if (sheet === 'files') {
    if (!files.size) out.push(el('p', 'soft', 'Notes and drafts that leech writes in this chat show up here. They stay in this browser.'))
    for (const [path, text] of files) {
      const d = el('details'), b = el('button', 'plain', 'Download')
      b.onclick = () => download(new Blob([text]), path.split('/').at(-1))
      d.append(el('summary', '', path), el('pre', '', text), b)
      out.push(d)
    }
  }
  $('sheet').replaceChildren(...out)
}
for (const b of $('tabs').children) b.onclick = () => { sheet = localStorage.sheet = b.dataset.tab; drawPanel() }
$('room').onclick = e => { e.stopPropagation(); sheet = localStorage.sheet = 'chat'; leechLook.panel(); drawPanel() }

// What was drawn for each entry, and from what. One that hasn't changed keeps its element, so what someone
// has selected, scrolled or unfolded in it stays.
const drawn = []
function drawEntry(s, i) {
  const [kind, body] = typeof s === 'string' ? [s] : Object.entries(s)[0], { call } = body ?? {}
  const from = JSON.stringify([s, kind === 'Tool' && [state.calls.find(c => c.call === call)?.need, unsure.has(call), trouble.get(call), hands.has(body.place)]])
  if (drawn[i]?.from !== from) drawn[i] = { from, box: draw[kind](body) }
  return drawn[i].box
}

function render() {
  const view = $('scroll'), low = view.clientHeight + view.scrollTop > view.scrollHeight - 80
  const boxes = state.shown.map(drawEntry)
  if (partial) { const now = markdown(partial); (now.lastElementChild ?? now).classList.add('cur'); boxes.push(now) }
  if (own) {
    const box = drawRan(own.command), acts = el('div', 'acts')
    if (ownTrouble) acts.append(el('div', 'error', ownTrouble), button('Try again', () => { followOwn() }, 'btn'), button('Give up on it', dropOwn))
    else acts.append(el('div', 'soft cur', 'Running '), button('Stop', () => hand(own.place, '/calls/' + own.id + '/stop', 'POST')))
    box.append(acts)
    boxes.push(box)
  }
  if (problem) { boxes.push(el('div', 'error', problem)); if (state.phase !== 'Idle') { const again = el('div', 'again'), p = provider(); again.append(!hasKey(p) && p.keys ? button('Connect ' + p.name, () => openConnect(p.id), 'btn') : button('Try again', () => { problem = '' }, 'btn')); boxes.push(again) } }
  boxes.push(...homeless().map(drawPlace))
  if (note) boxes.push(el('div', 'stopped', note))
  boxes.forEach((b, i) => { if ($('log').children[i] !== b) $('log').insertBefore(b, $('log').children[i] ?? null) })
  while ($('log').children.length > boxes.length) $('log').lastElementChild.remove()
  $('empty').hidden = boxes.length > 0
  drawHands()
  drawModel()
  drawPanel()
  const p = provider()
  // Chats from before tools were pluggable saved no list of them, so their calls have nowhere to go.
  const old = state.set_up && !state.tools.length && tabTools.length > 0
  // A tool that runs in the tab is part of the reply. One on a hand has its own Stop.
  const busy = state.phase === 'Model' || state.calls.some(c => c.need === 'Here')
  $('stop').hidden = !busy
  $('send').hidden = busy
  $('stop').disabled = stopping
  $('send').disabled = state.phase !== 'Idle' || old || !!own || sending
  status(old ? 'This chat was made by an older leech. You can read it, but start a new one to go on.' : problem ? '' : state.phase === 'Model' ? !hasKey(p) ? 'Waiting for ' + p.name + ' to be connected' : !ready(p) ? relayHelp(p) : state.shortening ? 'Shortening the chat' : 'Working' : !ready(p) && hasKey(p) ? relayHelp(p) : '')
  $('where').textContent = [[...hands.values()].map(h => h.folder.split('/').at(-1) || h.name)[0], title()].filter(Boolean).join(' / ')
  $('say').dataset.shell = $('text').value.startsWith('!') ? 'yes' : ''
  $('line').textContent = (state.calls.some(c => c.need === 'Approval') ? 'y to say yes, n to say no' : '/help') + '  ·  ' + ([...hands.keys()].join(', ') || 'no hand connected')
  if (low) view.scrollTop = view.scrollHeight
}

function go(id) { sessionStorage.chat = id; location.reload() }

$('fresh').onclick = () => go(crypto.randomUUID())
$('set').onclick = () => openSettings()
// Stop takes the place of Send, so the second click of a double click on Send lands on it.
$('stop').onclick = e => { if (e.detail > 1) return; stop(); $('text').focus() }
$('model').onclick = () => {
  if (!state.set_up && !usable()) return openSettings('companies')
  $('models-note').hidden = !state.set_up
  $('models-note').textContent = 'A model you pick answers from your next message. If it\'s not from ' + (company(state.provider)?.name ?? 'the same company') + ', all of this chat goes to its company then.'
  openModels()
}
$('effort').onchange = () => { nextEffort = $('effort').value; if (!state.set_up || nextEffort) picked.effort = nextEffort; saveUsed(); render() }
$('find').oninput = () => drawChats()
// The command fits this page: its address, a free name and port beside other hands, and --relay if the model needs it.
let far = 'here'
const FAR = {
  here: 'In a new terminal. Put the folder you want to work in at the end, and leave the terminal open.',
  ssh: 'For a folder on another computer. Install leech there first, then run this here with your server and folder. SSH carries everything, so nothing else has to be opened.',
  tailscale: 'For a folder on another computer on your tailnet. Install leech there, then run this on it. Only your own devices can reach it, and it stops when the hand does.',
}
function guide(relayToo = provider().relay && !relay()) {
  const n = hands.size, port = 8377 + (n || far !== 'here' ? Math.max(n, 1) : 0)
  const command = 'leech-hand --origin ' + location.origin + (n || far !== 'here' ? ' --name ' + (far === 'here' ? 'laptop-' + (n + 1) : 'server') + ' --port ' + port : '') + (relayToo === true ? ' --relay' : '')
  for (const b of $('far').children) b.ariaPressed = String(b.dataset.far === far)
  $('far-how').textContent = FAR[far]
  $('start').textContent = far === 'ssh' ? `ssh -t -L ${port}:127.0.0.1:${port} you@server .leech/bin/${command} some/folder` : command + (far === 'tailscale' ? ' --share tailscale' : '') + ' ~/some/folder'
  $('link').placeholder = far === 'tailscale' ? 'https://….ts.net:…' : 'http://127.0.0.1:…'
  if (!$('guide').open) $('guide').showModal()
}
for (const b of $('far').children) b.onclick = () => { far = b.dataset.far; guide() }
$('more').onclick = () => guide()
$('guide').onclick = e => {
  if (!e.target.matches('[data-copy]')) return
  const say = words => { e.target.textContent = words; setTimeout(() => { e.target.textContent = 'copy' }, 1500) }
  navigator.clipboard?.writeText(e.target.previousElementSibling.textContent).then(() => say('copied'), () => say('select it'))
}
$('add').onsubmit = e => {
  e.preventDefault()
  try { addLink($('link').value.trim()) } catch { $('link').setCustomValidity('Paste the whole link the hand printed.'); $('link').reportValidity(); return }
  $('link').value = ''
  $('guide').close()
  reconnect()
}
$('link').oninput = () => $('link').setCustomValidity('')

// ---- the message box

const hints = new Hints($('hints'), $('text'), (h, enter) => {
  hints.show([])
  if (h.kind === 'Action' && enter) { $('text').value = ''; h.run(); render(); return }
  const t = trigger($('text').value, $('text').selectionStart)
  if (!t) return
  if (h.kind === 'File') picks.set(h.name, h.place)
  $('text').setRangeText(h.mark + h.name + ' ', t.from, t.from + 1 + t.query.length, 'end')
})
// Files picked from the list, by name, and the hand each is on. Something that only looks like one stays plain text.
const picks = new Map()
const actions = () => Object.entries(commands).map(([name, [about, run]]) => ({ kind: 'Action', mark: '/', name: name.slice(1), about, run }))
let hinted = ''
async function suggest() {
  const box = $('text'), t = box.selectionStart === box.selectionEnd && !box.value.startsWith('!') && trigger(box.value, box.selectionStart)
  if (!t) { hinted = ''; hints.show([]); return }
  const list = () => t.mark === '@' ? [...around].flatMap(([place, a]) => a.files.map(name => ({ kind: 'File', mark: '@', name, place, about: around.size > 1 ? place : '' })))
    : [...(t.mark === '/' ? actions() : []), ...skills().filter(s => s.command === (t.mark === '/')).map(s => ({ kind: s.command ? 'Command' : 'Skill', mark: t.mark, name: s.name, about: s.about }))]
  hints.show(best(list(), t.query, t.mark === '/' ? 20 : 10))
  // Commands make new files, so the folder is read again for every new word.
  if (hinted === t.mark + t.from && Date.now() - looked < 5000) return
  hinted = t.mark + t.from
  const was = box.value
  await lookAround()
  if (box.value === was && document.activeElement === box) hints.show(best(list(), t.query, t.mark === '/' ? 20 : 10), true)
}
$('text').oninput = () => { suggest(); render() }
$('text').onblur = () => hints.show([])
function insert(words) { const box = $('text'); box.setRangeText((box.selectionStart && !/\s/.test(box.value[box.selectionStart - 1]) ? ' ' : '') + words, box.selectionStart, box.selectionEnd, 'end'); box.focus() }

// Pictures and files that go along with the next message.
let attached = []
function drawAttached() {
  $('attached').hidden = !attached.length
  $('attached').replaceChildren(...attached.map(a => {
    const b = el('button', a.kind === 'Image' ? 'pic' : '')
    b.type = 'button'
    b.ariaLabel = 'Take out ' + a.name
    if (a.kind === 'Image') { const i = el('img'); i.src = 'data:' + a.media + ';base64,' + a.body; i.alt = ''; b.append(i) }
    b.append(el('span', '', a.name), el('i', '', '×'))
    b.onclick = () => { attached = attached.filter(x => x !== a); drawAttached(); $('text').focus() }
    return b
  }))
}
async function take(files) {
  problem = ''
  for (const f of files) {
    try {
      if (f.name.endsWith('.leech')) return go(await unpack(new Uint8Array(await f.arrayBuffer())).catch(e => { console.warn(e); throw new Error(f.name + " isn't a saved chat, or this version of leech can't open it.") }))
      const a = await attach(f)
      if (a.kind === 'Image' && !facts().images) throw new Error(model() + " can't look at pictures. Pick a model that says pictures.")
      for (let n = 2, name = a.name; attached.some(x => x.name === a.name); n++) a.name = name.replace(/(\.[^.]*)?$/, end => ' ' + n + end)
      attached.push(a)
    } catch (e) { problem = e.message }
  }
  drawAttached()
  render()
}
$('attach').onclick = () => $('file').click()
$('file').onchange = async () => { const files = [...$('file').files]; $('file').value = ''; await take(files); $('text').focus() }
$('text').onpaste = e => { const files = [...e.clipboardData.files]; if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); take(files) } }
const carries = e => e.dataTransfer?.types.includes('Files')
addEventListener('dragover', e => { if (carries(e)) { e.preventDefault(); document.body.classList.add('drop') } })
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop') })
addEventListener('drop', e => { if (carries(e)) { e.preventDefault(); document.body.classList.remove('drop'); take([...e.dataTransfer.files]) } })

// What a message turns into when it's sent: a command filled in, and everything it points at.
async function outgoing(text) {
  const extras = [...attached], get = async (place, kind, name, command = false) => {
    const { extra, why } = await hand(place, '/pick', 'POST', JSON.stringify({ kind, name, command }))
    if (!extra) throw new Error(why)
    return extra
  }
  const [, name, given] = text.match(/^\/(\S+)\s*([^]*)$/) ?? [], command = name && skills().find(s => s.command && s.name === name)
  let words = text
  if (command) words = core.text(OP.filled, JSON.stringify({ text: (await get(command.place, 'Skill', name, true)).body, given }))
  for (const [file, place] of picks) if (hasWord(text, '@' + file)) extras.push(await get(place, 'File', file))
  for (const s of new Map(skills().filter(s => !s.command).map(s => [s.name, s])).values()) if (hasWord(text, '$' + s.name)) extras.push(await get(s.place, 'Skill', s.name))
  return { text: words, extras }
}

$('text').onkeydown = e => { if (hints.key(e) || answered(e)) e.preventDefault(); else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('say').requestSubmit() } }

// In the command line look, y, n, the arrows and Enter answer the first question, but only once it's on screen.
function answered(e) {
  const question = document.body.dataset.look === 'cli' && !$('text').value && $('log').querySelector('.wait')
  if (!question || !/^([yn]|Enter|Arrow(Left|Right))$/i.test(e.key) || e.repeat || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return false
  const at = question.getBoundingClientRect(), view = $('scroll').getBoundingClientRect()
  if (at.bottom > view.bottom + 1 || (at.top < view.top - 1 && at.height < view.height)) question.scrollIntoView({ block: at.height < view.height ? 'nearest' : 'end' })
  else if (e.key.startsWith('Arrow')) question.classList.toggle('no-first')
  else question.querySelector(/n$/i.test(e.key) || (e.key === 'Enter' && question.classList.contains('no-first')) ? '.no' : '.yes').click()
  return true
}

const commands = {
  '/new': ['Start a new chat', () => go(crypto.randomUUID())],
  '/chats': ['Open an older chat', () => { leechLook.menu(true); $('find').focus() }],
  '/models': ['Pick a model', () => $('model').click()],
  '/effort': ['Set how hard it thinks', () => { if ($('effort').hidden) note = "This model can't be told how hard to think."; else { $('effort').focus(); try { $('effort').showPicker() } catch {} } }], // some browsers can't open it from here
  '/connect': ['Connect a company, or take its key out', () => openSettings('companies')],
  '/offer': ['Turn models on or off', () => openSettings('offer')],
  '/hands': ['Add a hand', () => guide()],
  '/export': ['Save this chat to a file, to go on elsewhere', () => save()],
  '/import': ['Open a chat from a file', () => $('file').click()],
  '/attach': ['Send a file or picture along', () => $('file').click()],
  '/usage': ['See how much this chat takes up', () => $('room').onclick(new Event('click'))],
  '/copy': ['Copy the last reply', () => { const last = state.shown.findLast(s => s.Text)?.Text.text; note = last ? 'Copied the last reply.' : 'There is no reply yet.'; if (last) navigator.clipboard?.writeText(last).catch(() => { note = "The browser didn't allow copying."; render() }) }],
  '/look': ['Switch between the chat and the command line look', () => leechLook.show(document.body.dataset.look === 'cli' ? 'chat' : 'cli')],
  '/help': ['See what you can type', () => { note = Object.entries(commands).map(([name, [about]]) => name.padEnd(10) + about).join('\n') + '\n@ sends a file along, $ a skill, and ! runs a command yourself\ny and n answer a question, and so do the arrows and Enter' }],
}

const title = () => list.find(c => c.id === chat)?.title ?? ''
// Saves whom this chat goes to and what it can use. That can't change afterwards.
async function begin(words) {
  if (state.set_up) return
  await write('chats', s => s.put({ title: words.slice(0, 60), at: Date.now() }, chat))
  const tools = [...offer(tabTools, 'Here'), ...[...hands.values()].flatMap(h => offer(h.tools, h.name))]
  const notes = [...around].filter(([, a]) => a.notes).map(([place, a]) => around.size > 1 ? 'On ' + place + ':\n' + a.notes : a.notes).join('\n\n')
  await commit(OP.setUp, JSON.stringify({ provider: picked.provider, model: picked.model, tools, effort: facts().efforts.includes(picked.effort) ? picked.effort : '', places: [...hands.values()].map(({ name, folder }) => ({ name, folder })), notes, skills: skills().filter(s => !s.command).map(({ name, about, path, command }) => ({ name, about, path, command })) }))
  Object.assign(list.find(c => c.id === chat), { title: words.slice(0, 60), at: Date.now() })
  drawChats()
  saveUsed()
}

let sending = false
$('say').onsubmit = async e => {
  e.preventDefault()
  if (!state) return
  note = ''
  hints.show([])
  const words = $('text').value.trim(), action = Object.hasOwn(commands, words) && commands[words]
  if (action) { $('text').value = ''; action[1](); render(); $('scroll').scrollTop = $('scroll').scrollHeight; return }
  if ((!words && !attached.length) || $('send').disabled) return
  // Nothing is lost: the words stay in the box until there's someone to send them to.
  if (!state.set_up && !usable()) return openSettings('companies')
  if (!state.set_up && !model()) return openModels()
  if (!state.set_up && !hasKey(provider())) return openConnect(provider().id)
  problem = ''
  sending = true
  render()
  try {
    if (words.startsWith('!')) {
      if (words.slice(1).trim() && await runOwn(words.slice(1).trim())) $('text').value = ''
    } else {
      const out = await outgoing(words)
      if (out.extras.some(x => x.kind === 'Image') && !facts().images) throw new Error(model() + " can't look at pictures. Take the picture out, or pick a model that says pictures.")
      $('text').value = ''
      try {
        await begin(words || attached[0].name)
        await commit(OP.say, JSON.stringify({ ...out, effort: facts().efforts.includes(nextEffort) ? nextEffort : '', to: next && { ...next, old: !!company(state.provider) && ready(company(state.provider)) } }))
        next = null
      } catch (error) { $('text').value = words; throw error }
      nextEffort = ''
      picks.clear()
      attached = []
      drawAttached()
    }
  } catch (error) { problem = error.message }
  sending = false
  render()
  $('scroll').scrollTop = $('scroll').scrollHeight
  wake()
}

// ---- opening

status('This chat is open in another tab.')
await new Promise(ready => navigator.locks.request('leech ' + chat, () => { ready(); return new Promise(() => {}) }))
status('')

const [ids, infos] = await Promise.all([read('chats', s => s.getAllKeys()), read('chats', s => s.getAll())])
const list = ids.map((id, i) => ({ id, ...infos[i] })).sort((a, b) => b.at - a.at)
if (!ids.includes(chat)) list.unshift({ id: chat, title: 'New chat' })
const age = at => { const m = Math.max(0, (Date.now() - at) / 60000); return !at ? '' : m < 1 ? 'now' : m < 60 ? Math.floor(m) + 'm' : m < 1440 ? Math.floor(m / 60) + 'h' : Math.floor(m / 1440) + 'd' }
function drawChats() {
  const found = best(list.map(c => ({ ...c, name: c.title })), $('find').value.trim(), 500)
  $('chats').replaceChildren(...found.map(c => {
    const li = el('li'), b = el('button', '', c.title)
    if (c.id === chat) b.ariaCurrent = 'true'
    if (c.at) b.dataset.age = age(c.at)
    b.onclick = () => go(c.id)
    li.append(b)
    return li
  }))
}
drawChats()

try { leech = await reopen(chat) } catch (e) {
  status("This chat can't be opened by this version of leech. Start a new one, or pick another.")
  throw e
}
state = leech.state()

firstPick()
await chatgpt.finish().then(() => { if (chatgpt.signedIn() && !state.set_up && picked.provider !== 'openai') pick('openai', company('openai').models[0]) }, e => { problem = e.message })
look(provider())

async function reconnect() {
  await connect()
  problem = ''
  unsure.clear()
  trouble.clear()
  render()
  wake()
}
await connect()
// If the chat has moved on since, what the command printed is already in it.
if (own && own.seq !== state.next_seq) dropOwn()
if (own) followOwn()
onhashchange = () => { if (location.hash) reconnect() }
render()
$('scroll').scrollTop = $('scroll').scrollHeight
if (matchMedia('(hover: hover)').matches) $('text').focus()
run()
