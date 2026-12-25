// Moves bytes for leech.wasm: rows to IndexedDB, requests to a model, approved calls to the hands.
// What happens next is always decided in there.

import tabTools from './tools.js'
import * as chatgpt from './chatgpt.js'
import { Leech, OP, read, reopen, store, write } from './chat.js'

const $ = id => document.getElementById(id)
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
}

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

const asked = new Leech(), all = JSON.parse(asked.text(OP.providers))
asked.close()
// The site may offer models that need no key. deploy/worker.js answers here if so.
const free = all.find(p => p.id === 'free')
free.models = await fetch(free.ways[0].url.replace('/v1/chat/completions', '')).then(async r => r.ok ? (await r.json()).models ?? [] : []).catch(() => [])
const providers = free.models.length ? all : all.filter(p => p !== free)
const provider = () => providers.find(p => p.id === (state.set_up ? state.provider : $('provider').value)) ?? { id: '', name: state.provider === 'free' ? free.name : state.provider, ways: [] }

// A key, or a ChatGPT sign-in, kept for this tab only. One that needs no key is always ready.
const onPlan = p => p.chatgpt && chatgpt.signedIn()
const hasKey = p => !p.keys || onPlan(p) || !!sessionStorage['key:' + p.id]
const keyFor = p => onPlan(p) ? chatgpt.token() : sessionStorage['key:' + p.id] ?? ''
const forget = p => { if (onPlan(p)) chatgpt.signOut(); else delete sessionStorage['key:' + p.id] }
const relay = () => [...hands.values()].find(h => h.relay)
const ready = p => hasKey(p) && (!p.relay || !!relay())

const RETRY = new Set([408, 429, 500, 502, 503, 504, 529])

async function ask(body, show) {
  const p = provider(), way = JSON.parse(leech.text(OP.way, JSON.stringify({ key: await keyFor(p), chat })))
  const r = p.relay ? await throughHand(way, body) : await fetch(way.url, { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...Object.fromEntries(way.headers.map(h => [h.name, h.value])) } })
    .catch(e => { throw new Error('No answer from ' + new URL(way.url, location).host + '. ' + e.message) })
  if (!r.ok) {
    const why = await r.json().catch(() => null), said = why?.error?.message ?? why?.message ?? why?.error
    throw Object.assign(new Error(typeof said === 'string' ? said : p.name + ' answered ' + r.status + '.'), { status: r.status, wait: Number(r.headers.get('retry-after')) * 1000 })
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

// The same request, sent by a hand, for companies that turn browsers away.
async function throughHand({ url, headers }, body) {
  const via = relay(), path = '/asks/' + crypto.randomUUID()
  const drop = () => send(via, path + '/stop', 'POST').catch(() => {})
  await send(via, path, 'POST', JSON.stringify({ url, headers, body: new TextDecoder().decode(body) }))
  addEventListener('pagehide', drop)
  let from = 0
  const next = async () => {
    for (;;) {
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

async function askModel() {
  for (let tries = 0; ; tries++) {
    partial = ''
    render()
    try {
      await ask(leech.call(OP.request), fresh => { partial += fresh; render() })
      partial = ''
      return await commit(OP.reply)
    } catch (e) {
      partial = ''
      if (e.status === 401) { const p = provider(); problem = p.name + (onPlan(p) ? ' ended your ChatGPT sign-in.' : ' rejected that API key.'); forget(p); return }
      // A chat that can't be shortened goes on whole. An empty stream says there's no summary.
      if (state.shortening && (e.status === 400 || e.status === 413)) { console.warn('Not shortened: ' + e.message); leech.call(OP.streamStart); return await commit(OP.reply) }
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
      else if (state.phase === 'Model' && ready(provider()) && !problem) await askModel()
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

function drawTool({ call, name, input, place, answer }) {
  const open = state.calls.find(c => c.call === call), here = place === 'Here'
  const asks = !answer && open && !here && (open.need === 'Approval' || unsure.has(call))
  const box = el('div', asks ? 'tool wait' : 'tool'), title = el('header'), what = el('span')
  let args = {}
  try { args = JSON.parse(input) } catch {}
  const entries = Object.entries(args), short = here ? name : name.startsWith(place + '_') ? name.slice(place.length + 1) : name
  what.append(el('b', '', short), here ? ' in this tab' : ' on ' + place)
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
    const yes = button(unsure.has(call) ? 'Run it anyway' : does, async () => {
      if (open.need !== 'Result') await commit(OP.approve, '', call)
      toSend.add(call)
      unsure.delete(call)
    }, 'btn yes')
    yes.disabled = !hands.has(place)
    acts.append(yes, button("Don't", () => finish(call, 'The user chose not to run this.', true), 'btn no'))
  } else if (trouble.has(call)) {
    acts.append(el('div', 'error', trouble.get(call)), button('Try again', () => trouble.delete(call), 'btn'), giveUp())
  } else {
    acts.append(el('div', 'soft cur', 'Running '), button('Stop', () => hand(place, '/calls/' + chat + '-' + call + '/stop', 'POST')))
  }
  return box
}

function drawHands() {
  const inChat = new Set(state.tools.map(t => t.place))
  const rows = [...hands.values()].map(h => { const row = el('div', 'hand'); row.append(el('b', '', h.name), ' ' + h.folder + (state.set_up && !inChat.has(h.name) ? ' (new chats only)' : '')); return row })
  if (!rows.length && !unreachable.length) rows.push(el('div', 'none', 'No hand connected'))
  $('hands').replaceChildren(...rows, ...unreachable.map(w => el('div', 'error', w)))
  $('menu').textContent = unreachable.length ? 'Menu (!)' : 'Menu'
}

const draw = {
  User: s => el('div', 'user', s.text),
  Text: s => markdown(s.text),
  Thinking: s => { const box = el('details', 'thinking'); box.append(el('summary', '', 'Thought about it'), s.text); return box },
  Tool: drawTool,
  Stopped: s => el('div', 'stopped', s.reason),
  Shortened: () => el('div', 'stopped', 'This chat got long, so the model now works from a summary of the older messages.'),
}

function drawModel() {
  const p = provider(), needsKey = !hasKey(p)
  $('who').hidden = state.set_up
  $('with').hidden = !state.set_up
  $('about').hidden = state.set_up || p !== free
  $('about').textContent = 'Free, up to a daily limit. What you send goes through this site to ' + (model().startsWith('gpt-6') ? 'OpenAI.' : 'Cloudflare.')
  $('with').textContent = state.set_up ? p.name + ' ' + state.model : ''
  $('other').hidden = p === free || $('model').value !== ''
  $('key').hidden = !needsKey
  $('secret').placeholder = p.name + ' API key, kept in this tab only'
  $('secret').ariaLabel = p.name + ' API key'
  $('get').href = p.keys ?? ''
  $('plan').hidden = !p.chatgpt || !chatgpt.possible
  $('forget').hidden = needsKey || !p.keys
  $('forget').textContent = onPlan(p) ? 'Sign out of ChatGPT' : 'Forget key'
}

// The models to pick from, and Other for any name. The free ones are all there is.
const model = () => ($('model').value || (provider() === free ? '' : $('other').value)).trim()
async function suggest() {
  const p = provider()
  const fill = (names, chosen) => {
    $('model').replaceChildren(...[...new Set(names)].map(n => new Option(n)), ...(p === free ? [] : [new Option('Other…', '')]))
    $('model').value = names.includes(chosen) ? chosen : ''
    drawModel()
  }
  const used = p.id === last_used.provider ? last_used.model : ''
  $('other').value = ''
  fill(p !== free && used ? [...p.models, used] : p.models, p !== free && used || (p.models.includes(used) ? used : p.models[0]))
  const more = onPlan(p) ? await chatgpt.models().catch(() => [])
    : p.models.length ? [] : await fetch(p.ways[0].url.replace('/chat/completions', '/models')).then(async r => ((await r.json()).data ?? []).map(m => m.id)).catch(() => [])
  if (!more.length || provider() !== p) return
  // Someone may have picked or typed a name by now.
  const now = model()
  fill(more, more.includes(now) ? now : $('other').value ? '' : more[0])
}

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
  if (problem) { boxes.push(el('div', 'error', problem)); if (state.phase !== 'Idle') { const again = el('div'); again.append(button('Try again', () => { problem = '' }, 'btn')); boxes.push(again) } }
  if (note) boxes.push(el('div', 'stopped', note))
  boxes.forEach((b, i) => { if ($('log').children[i] !== b) $('log').insertBefore(b, $('log').children[i] ?? null) })
  while ($('log').children.length > boxes.length) $('log').lastElementChild.remove()
  $('empty').hidden = boxes.length > 0
  drawHands()
  drawModel()
  const p = provider()
  // Chats from before tools were pluggable saved no list of them, so their calls have nowhere to go.
  const old = state.set_up && !state.tools.length && tabTools.length > 0
  $('say').querySelector('button').disabled = state.phase !== 'Idle' || old
  status(old ? 'This chat was made by an older leech. You can read it, but start a new one to go on.' : problem ? '' : state.phase === 'Model' ? !hasKey(p) ? 'Waiting for an API key' : !ready(p) ? relayHelp(p) : state.shortening ? 'Shortening the chat' : 'Working' : !ready(p) && hasKey(p) ? relayHelp(p) : '')
  $('line').textContent = (state.calls.some(c => c.need === 'Approval') ? 'y to say yes, n to say no' : '/help') + '  ·  ' + ([...hands.keys()].join(', ') || 'no hand connected')
  if (low) view.scrollTop = view.scrollHeight
}

const relayHelp = p => p.name + " can't be reached from a browser. Start a hand with --relay on this computer. Add hand has the command."

function go(id) { sessionStorage.chat = id; location.reload() }

$('fresh').onclick = () => go(crypto.randomUUID())
$('key').onsubmit = e => { e.preventDefault(); const key = $('secret').value.trim(); if (key) { sessionStorage['key:' + provider().id] = key; $('secret').value = ''; problem = ''; render(); wake() } }
$('plan').onclick = () => chatgpt.signIn().catch(e => { problem = e.message; render() })
$('forget').onclick = () => { forget(provider()); render() }
$('model').onchange = () => { drawModel(); if (!$('other').hidden) $('other').focus() }
$('provider').onchange = () => { problem = ''; suggest(); render() }
// The command fits this page: its address, a free name and port beside other hands, and --relay if the model needs it.
function guide() {
  const n = hands.size
  $('start').textContent = 'leech-hand --origin ' + location.origin + (n ? ` --name laptop-${n + 1} --port ${8377 + n}` : '') + (provider().relay && !relay() ? ' --relay' : '') + ' ~/some/folder'
  $('guide').showModal()
}
$('more').onclick = guide
$('shut').onclick = () => $('guide').close()
$('guide').onclick = e => {
  if (e.target === $('guide')) $('guide').close() // outside the box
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
$('text').onkeydown = e => { if (answered(e)) e.preventDefault(); else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('say').requestSubmit() } }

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
  '/help': () => { note = '/new starts a chat\n/chats opens an older one\n/hands shows the computers it can use\n/model picks the model of a new chat\n/chat switches to the chat look\ny and n answer a question, and so do the arrows and Enter' },
  '/new': () => go(crypto.randomUUID()),
  '/chats': () => leechLook.menu(true),
  '/hands': () => { leechLook.menu(true); guide() },
  '/model': () => { if (state.set_up) note = 'A chat keeps its model. Start one with /new to pick another.'; else { $('model').focus(); try { $('model').showPicker() } catch {} } }, // some browsers can't open it from here
  '/chat': () => leechLook.show('chat'),
}
$('say').onsubmit = async e => {
  e.preventDefault()
  note = ''
  const command = document.body.dataset.look === 'cli' && Object.hasOwn(commands, $('text').value.trim()) && commands[$('text').value.trim()]
  if (command) { $('text').value = ''; command(); render(); $('scroll').scrollTop = $('scroll').scrollHeight; return }
  const words = $('text').value.trim(), name = model()
  if (words && state && !state.set_up && !name) { $($('other').hidden ? 'model' : 'other').focus(); return }
  if (!words || !state || $('say').querySelector('button').disabled) return
  $('text').value = ''
  problem = ''
  try {
    if (!state.set_up) {
      await write('chats', s => s.put({ title: words.slice(0, 60), at: Date.now() }, chat))
      const all = [...offer(tabTools, 'Here'), ...[...hands.values()].flatMap(h => offer(h.tools, h.name))]
      await commit(OP.setUp, JSON.stringify({ provider: provider().id, model: name, tools: all }))
      const mine = list.find(c => c.id === chat)
      mine.title = words.slice(0, 60)
      drawChats()
      localStorage.used = JSON.stringify({ provider: state.provider, model: state.model })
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
function drawChats() {
  $('chats').replaceChildren(...list.map(c => {
    const li = el('li'), b = el('button', '', c.title)
    if (c.id === chat) b.ariaCurrent = 'true'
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

const last_used = JSON.parse(localStorage.used ?? '{}')
for (const p of providers) $('provider').append(new Option(p.name, p.id, false, p.id === last_used.provider))
await chatgpt.finish().then(() => { if (chatgpt.signedIn() && !state.set_up) $('provider').value = 'openai' }, e => { problem = e.message })
if (!state.set_up) suggest()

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
$('scroll').scrollTop = $('scroll').scrollHeight
if (matchMedia('(hover: hover)').matches) $('text').focus()
run()
