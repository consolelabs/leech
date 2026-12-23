// Moves bytes for leech.wasm: rows to IndexedDB, requests to Claude, approved calls to the hands.
// What happens next is always decided in there.

import tabTools from './tools.js'
import { Leech, OP, read, reopen, store, write } from './chat.js'

const $ = id => document.getElementById(id)
const sleep = ms => new Promise(r => setTimeout(r, ms))

// ---- hands: anything that answers the calls described in the README

// By name: { url, token, folder, tools }. The links are kept for this tab only.
let hands = new Map(), unreachable = []
const links = () => JSON.parse(sessionStorage.hands ?? '[]')
function addLink(link) {
  const { origin, hash } = new URL(link)
  sessionStorage.hands = JSON.stringify([...links().filter(l => l.url !== origin), { url: origin, token: hash.slice(1) }])
}

const offer = (list, place) => list.map(({ name, description, input_schema }) => ({ name, description, input_schema, place }))

// Takes only what it needs from a hand's answer, and refuses tools Claude would. A chat can't drop a
// bad tool once it has started.
function checked({ name, folder, tools }) {
  if (!/^[a-z0-9-]{1,32}$/.test(name) || !Array.isArray(tools)) throw new Error("This isn't a hand, or its name isn't made of a-z, 0-9 and -.")
  try { new Leech().call(OP.setUp, JSON.stringify(offer(tools, name))) } catch (e) { throw new Error(name + " has a tool Claude can't use. " + e.message) }
  return { name, folder: String(folder ?? ''), tools }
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
}

async function talk({ url, token }, path, method = 'GET', body) {
  const r = await fetch(url + path, { method, body, headers: { Authorization: 'Bearer ' + token } }).catch(() => { throw new Error('No answer from ' + url + '.') })
  if (!r.ok) throw Object.assign(new Error(r.status === 401 ? 'Open or add the link this hand printed last.' : 'The hand answered ' + r.status + '.'), { status: r.status })
  return r.json()
}
const hand = (name, ...rest) => {
  if (!hands.has(name)) throw new Error(name + " isn't connected.")
  return talk(hands.get(name), ...rest)
}

// ---- Claude

const RETRY = new Set([408, 429, 500, 502, 503, 504, 529])

async function ask(body, show) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', body,
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': sessionStorage.key,
      'anthropic-version': '2026-10-21',
      'anthropic-beta': 'server-side-fallback-2026-07-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
  })
  if (!r.ok) {
    const why = await r.json().catch(() => null)
    throw Object.assign(new Error(why?.error?.message ?? 'Claude answered ' + r.status), { status: r.status, wait: Number(r.headers.get('retry-after')) * 1000 })
  }
  leech.call(OP.streamStart)
  for (const reader = r.body.getReader(); ;) {
    const { done, value } = await reader.read()
    if (done) break
    show(leech.text(OP.streamPush, value))
  }
  const broken = leech.text(OP.streamBroken)
  if (broken) throw new Error(broken)
}

// ---- the chat

const chat = sessionStorage.chat ??= crypto.randomUUID()
let leech, state, partial = '', problem = '', again = false, resume = () => {}
const wake = () => { again = true; resume() }
// Calls to send because Run was just clicked, calls being watched, calls their hand turned out to
// know nothing about, and what went wrong with the rest.
const toSend = new Set(), watched = new Set(), unsure = new Set(), trouble = new Map()
const isOpen = call => state.calls.some(c => c.call === call)

// Makes a row, stores it, and only then lets it count. One at a time.
let last = Promise.resolve()
const commit = (...args) => last = last.catch(() => {}).then(() => commitNow(...args))
async function commitNow(op, input, arg) {
  const seq = state.next_seq
  const row = leech.call(op, input, arg)
  await store(row, chat, seq)
  leech.call(OP.saved)
  state = leech.state()
  render()
}
const finish = (call, words, is_error) => commit(OP.finish, JSON.stringify({ text: words, is_error }), call)

async function askClaude() {
  for (let tries = 0; ; tries++) {
    partial = ''
    render()
    try {
      await ask(leech.call(OP.request), fresh => { partial += fresh; render() })
      partial = ''
      return await commit(OP.reply)
    } catch (e) {
      partial = ''
      if (e.status === 401) { delete sessionStorage.key; problem = 'Claude rejected that API key.'; return }
      if (e.name === 'ConstraintError' || (e.status && !RETRY.has(e.status)) || tries === 4) { problem = e.message; return }
      status('Trying again: ' + e.message)
      await sleep(e.wait || 1000 * 2 ** tries)
    }
  }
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

async function runHere({ call, ask }) {
  const past = state.shown.flatMap(s => s.Tool?.answer ? [{ ...s.Tool, input: JSON.parse(s.Tool.input) }] : [])
  let answer, failed = false
  try {
    const tool = tabTools.find(t => t.name === ask.tool)
    if (!tool) throw new Error('This tool is no longer available.')
    answer = String(await Promise.race([tool.run(ask.input, past), sleep(60000).then(() => { throw new Error('It took longer than a minute.') })]))
  } catch (e) { answer = e.message; failed = true }
  await finish(call, answer, failed)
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
      else if (state.phase === 'Model' && sessionStorage.key && !problem) await askClaude()
      else if (!again) await new Promise(r => { resume = r })
    } catch (e) { problem = e.message }
    render()
  }
}

// ---- drawing

const status = words => { $('status').textContent = words }
function el(kind, name, words) {
  const e = document.createElement(kind)
  if (name) e.className = name
  if (words !== undefined) e.textContent = words
  return e
}
function button(words, act) {
  const b = el('button', '', words)
  b.onclick = async () => { b.disabled = true; try { await act() } catch (e) { problem = e.message } render(); wake() }
  return b
}

function drawTool({ call, name, input, place, answer }) {
  const box = el('div', 'tool'), open = state.calls.find(c => c.call === call)
  let args = {}
  try { args = JSON.parse(input) } catch {}
  const entries = Object.entries(args)
  const here = place === 'Here'
  box.append(el('div', '', here ? name : (name.startsWith(place + '_') ? name.slice(place.length + 1) : name) + ' on ' + place))
  // One text field reads best as it is. Anything else is shown whole, so nothing is approved unseen.
  box.append(el('pre', '', entries.length === 1 && typeof entries[0][1] === 'string' ? entries[0][1] : JSON.stringify(args, null, 2)))
  if (answer) { box.append(el('pre', answer.is_error ? 'error' : '', answer.text)); return box }
  if (!open || here) return box
  const giveUp = () => button('Give up on it', () => finish(call, 'The connection to ' + place + ' was lost. This may have run, fully or in part.', true))
  if (open.need === 'Approval' || unsure.has(call)) {
    if (unsure.has(call)) box.append(el('div', 'error', 'You approved this before, but ' + place + ' has no record of it. If it ran somewhere else, it would run twice.'))
    if (!hands.has(place)) box.append(el('div', 'error', place + " isn't connected."))
    const yes = button(unsure.has(call) ? 'Run it anyway' : 'Run', async () => {
      if (open.need !== 'Result') await commit(OP.approve, '', call)
      toSend.add(call)
      unsure.delete(call)
    })
    yes.disabled = !hands.has(place)
    box.append(yes, ' ', button("Don't run", () => finish(call, 'The user chose not to run this.', true)))
  } else if (trouble.has(call)) {
    box.append(el('div', 'error', trouble.get(call)), button('Try again', () => trouble.delete(call)), ' ', giveUp())
  } else {
    box.append(el('div', 'thinking', 'Running'), button('Stop', () => hand(place, '/calls/' + chat + '-' + call + '/stop', 'POST')))
  }
  return box
}

function drawHands() {
  const inChat = new Set(state.tools.map(t => t.place))
  const words = [...hands.values()].map(h => h.name + ' ' + h.folder + (state.set_up && !inChat.has(h.name) ? ' (new chats only)' : ''))
  $('hands').replaceChildren(...words.map(w => el('div', '', w)), ...unreachable.map(w => el('div', 'error', w)))
  if (!words.length && !unreachable.length) $('hands').textContent = 'No hand connected'
}

const draw = {
  User: s => el('div', 'user', s.text),
  Text: s => el('div', 'text', s.text),
  Thinking: s => el('div', 'thinking', s.text),
  Tool: drawTool,
  Stopped: s => el('div', 'stopped', s.reason),
}

function render() {
  const low = innerHeight + scrollY > document.body.scrollHeight - 80
  $('log').replaceChildren(...state.shown.map(s => { const [kind, body] = Object.entries(s)[0]; return draw[kind](body) }))
  if (partial) $('log').append(el('div', 'text', partial))
  if (problem) { $('log').append(el('div', 'error', problem)); if (state.phase !== 'Idle') $('log').append(button('Try again', () => { problem = '' })) }
  drawHands()
  $('key').hidden = !!sessionStorage.key
  // Chats from before tools were pluggable saved no list of them, so their calls have nowhere to go.
  const old = state.set_up && !state.tools.length && tabTools.length > 0
  $('say').querySelector('button').disabled = state.phase !== 'Idle' || old
  status(old ? 'This chat was made by an older leech. You can read it, but start a new one to go on.' : problem ? '' : state.phase === 'Model' ? (sessionStorage.key ? 'Claude is working' : 'Waiting for an API key') : '')
  if (low) scrollTo(0, document.body.scrollHeight)
}

function go(id) { sessionStorage.chat = id; location.reload() }

$('fresh').onclick = () => go(crypto.randomUUID())
$('chats').onchange = e => go(e.target.value)
$('key').onsubmit = e => { e.preventDefault(); const key = $('secret').value.trim(); if (key) { sessionStorage.key = key; $('secret').value = ''; problem = ''; render(); wake() } }
$('more').onclick = () => { $('add').hidden = !$('add').hidden; $('link').focus() }
$('add').onsubmit = e => {
  e.preventDefault()
  try { addLink($('link').value.trim()) } catch { $('link').setCustomValidity('Paste the whole link the hand printed.'); $('link').reportValidity(); return }
  $('link').value = ''
  $('add').hidden = true
  reconnect()
}
$('link').oninput = () => $('link').setCustomValidity('')
$('text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('say').requestSubmit() } }
$('say').onsubmit = async e => {
  e.preventDefault()
  const words = $('text').value.trim()
  if (!words || !state || $('say').querySelector('button').disabled) return
  $('text').value = ''
  problem = ''
  try {
    if (!state.set_up) {
      await write('chats', s => s.put({ title: words.slice(0, 60), at: Date.now() }, chat))
      const all = [...offer(tabTools, 'Here'), ...[...hands.values()].flatMap(h => offer(h.tools, h.name))]
      await commit(OP.setUp, JSON.stringify(all))
    }
    await commit(OP.say, words)
  } catch (error) { $('text').value = words; problem = error.message; render() }
  wake()
}

// ---- opening

status('This chat is open in another tab.')
await new Promise(ready => navigator.locks.request('leech ' + chat, () => { ready(); return new Promise(() => {}) }))
status('')

const [ids, infos] = await Promise.all([read('chats', s => s.getAllKeys()), read('chats', s => s.getAll())])
const list = ids.map((id, i) => ({ id, ...infos[i] })).sort((a, b) => b.at - a.at)
if (!ids.includes(chat)) list.unshift({ id: chat, title: 'New chat' })
for (const c of list) $('chats').append(new Option(c.title, c.id, false, c.id === chat))

try { leech = await reopen(chat) } catch (e) {
  status("This chat can't be opened by this version of leech. Start a new one, or pick another above.")
  throw e
}
state = leech.state()

async function reconnect() {
  await connect()
  problem = ''
  unsure.clear()
  trouble.clear()
  render()
  wake()
}
await connect()
onhashchange = () => { if (location.hash) reconnect() }
render()
run()
