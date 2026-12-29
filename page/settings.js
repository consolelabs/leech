
// Which companies are connected, which of their models are offered, and which model is picked. And the
// dialogs to change that.

import * as chatgpt from './chatgpt.js'
import { best } from './compose.js'

export const $ = id => document.getElementById(id)
export function el(kind, name, words) {
  const e = document.createElement(kind)
  if (name) e.className = name
  if (words !== undefined) e.textContent = words
  return e
}

// The page fills these in: every company, what's known about a model, which one answers next, a hand that relays, what to do once
// something changed, once a model was picked, and to help someone start a hand.
export const page = { providers: [], facts: () => ({}), now: () => picked, relay: () => undefined, changed() {}, picked() {}, guide() {} }
export const company = id => page.providers.find(p => p.id === id)

// ---- keys

// A key, or a ChatGPT sign-in, kept for this tab only. One that needs no key is always connected.
export const onPlan = p => !!p.chatgpt && chatgpt.signedIn()
export const hasKey = p => !p.keys || onPlan(p) || !!sessionStorage['key:' + p.id]
export const keyFor = p => onPlan(p) ? chatgpt.token() : sessionStorage['key:' + p.id] ?? ''
export const ready = p => hasKey(p) && (!p.relay || !!page.relay())
export function forget(p) { if (onPlan(p)) chatgpt.signOut(); else delete sessionStorage['key:' + p.id]; asked.delete(p.id) }
export const relayHelp = p => p.name + " can't be reached from a browser. Start a hand with --relay on this computer. Add hand has the command."

// ---- models

// The names of models turned off and added, each as company/model. They're kept in this browser.
const prefs = { off: [], more: [], ...JSON.parse(localStorage.models ?? '{}') }
const keep = () => { localStorage.models = JSON.stringify(prefs) }
const isOff = (p, model) => prefs.off.includes(p.id + '/' + model)
function turn(p, model, on) { prefs.off = prefs.off.filter(m => m !== p.id + '/' + model); if (!on) prefs.off.push(p.id + '/' + model); keep() }
function addModel(p, model) { if (!modelsOf(p).includes(model)) prefs.more.push(p.id + '/' + model); turn(p, model, true) }

// What a company says it has, asked once. Most have so many that the list in the core is the better start.
const asked = new Map()
const modelsOf = p => {
  const theirs = asked.get(p.id) ?? [], start = p.id + '/'
  return [...new Set([...(theirs.length ? theirs : p.models), ...prefs.more.filter(m => m.startsWith(start)).map(m => m.slice(start.length))])]
}
const offered = p => modelsOf(p).filter(m => !isOff(p, m))
// Whether there's something to pick from. One that runs on this computer may not be running.
export const usable = () => page.providers.some(p => ready(p) && offered(p).length)
export async function look(p) {
  if (asked.has(p.id) || !hasKey(p) || !(onPlan(p) || !p.models.length)) return
  asked.set(p.id, [])
  const theirs = onPlan(p) ? await chatgpt.models().catch(() => [])
    : await fetch(p.ways[0].url.replace('/chat/completions', '/models')).then(async r => ((await r.json()).data ?? []).map(m => m.id)).catch(() => [])
  asked.set(p.id, theirs)
  // Someone may have picked another by now.
  if (theirs.length && picked.provider === p.id && !modelsOf(p).includes(picked.model)) pick(p.id, theirs[0], false)
  draw()
  page.changed()
}

// The model for a new chat. The last one used is remembered.
export const picked = { provider: '', model: '', effort: '' }
export function pick(provider, model, remember = true) {
  Object.assign(picked, { provider, model })
  if (remember) saveUsed()
}
export const saveUsed = () => { localStorage.used = JSON.stringify(picked) }
export function firstPick() {
  const used = JSON.parse(localStorage.used ?? '{}'), p = company(used.provider)
  Object.assign(picked, { effort: used.effort ?? '' })
  if (p && used.model && (p.id !== 'free' || p.models.includes(used.model))) return pick(p.id, used.model, false)
  const next = page.providers.find(p => p.keys && hasKey(p)) ?? page.providers[0]
  pick(next.id, next.models[0] ?? '', false)
}

export const short = n => n < 1000 ? String(n) : n < 1e6 ? (n < 1e5 && n % 1000 ? (Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '') : Math.floor(n / 1000)) + 'k' : (Math.floor(n / 1e5) / 10).toFixed(1).replace(/\.0$/, '') + 'M'
function about(p, model) {
  const { context, images } = page.facts(p.id, model)
  return [context ? short(context) : '', images ? 'pictures' : ''].filter(Boolean).join(', ')
}

// ---- picking a model

let rows = [], at = 0
export function openModels() {
  $('find-model').value = ''
  if (!$('models').open) $('models').showModal()
  for (const p of page.providers) look(p)
  drawModels()
}
function drawModels() {
  const query = $('find-model').value.trim(), out = [], now = page.now()
  rows = []
  const row = (p, model, words, side) => {
    const b = el('button', 'row')
    b.role = 'option'
    b.id = 'model-' + rows.length
    b.append(el('b', '', words), el('span', '', side))
    if (p.id === now.provider && model === now.model) b.ariaCurrent = 'true'
    b.onclick = () => { if (!modelsOf(p).includes(model)) addModel(p, model); $('models').close(); page.picked(p.id, model) }
    rows.push(b)
    return b
  }
  const mine = page.providers.filter(ready)
  for (const p of mine) {
    const found = best(offered(p).map(name => ({ name })), query, 200)
    if (found.length) out.push(el('h3', '', p.name), ...found.map(({ name }) => row(p, name, name, about(p, name))))
  }
  // Any other name works too, except where the list is all there is.
  if (query && !mine.some(p => modelsOf(p).includes(query))) {
    const open = mine.filter(p => p.id !== 'free')
    if (open.length) out.push(el('h3', '', 'Use this name'), ...open.map(p => row(p, query, query, p.name)))
  }
  if (!out.length) out.push(el('p', 'soft', mine.length ? 'No model has that name.' : 'Connect a company to pick from its models.'))
  $('model-list').replaceChildren(...out)
  at = Math.max(0, query ? 0 : rows.findIndex(r => r.ariaCurrent === 'true'))
  mark()
}
function mark() {
  rows.forEach((r, i) => { r.ariaSelected = String(i === at) })
  rows[at]?.scrollIntoView({ block: 'nearest' })
  if (rows[at]) $('find-model').setAttribute('aria-activedescendant', rows[at].id)
  else $('find-model').removeAttribute('aria-activedescendant')
}
$('find-model').oninput = drawModels
$('find-model').onkeydown = e => {
  if (e.isComposing) return
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (by && rows.length) { e.preventDefault(); at = (at + by + rows.length) % rows.length; mark() }
  if (e.key === 'Enter') { e.preventDefault(); rows[at]?.click() }
}
$('to-offer').onclick = () => { $('models').close(); openSettings('offer') }
$('to-connect').onclick = () => { $('models').close(); openSettings('companies') }

// ---- connecting a company

let joining
export function openConnect(id) {
  const p = joining = company(id)
  $('connect-name').textContent = 'Connect ' + p.name
  $('plan').hidden = !p.chatgpt || !chatgpt.possible
  $('or').hidden = $('plan').hidden
  $('secret').value = ''
  $('secret').placeholder = 'API key'
  $('secret').ariaLabel = p.name + ' API key'
  $('get').href = p.keys
  $('key-goes').textContent = 'The key stays in this tab and goes only to ' + p.name + (p.relay ? ', through your hand' : '') + '. Closing the tab forgets it.' + (p.chatgpt && !chatgpt.possible ? ' To use a ChatGPT plan instead, open the page that a hand serves.' : '')
  $('needs-relay').hidden = !p.relay || !!page.relay()
  $('relay-why').textContent = relayHelp(p)
  if (!$('connect').open) $('connect').showModal()
  $('secret').focus()
}
$('key').onsubmit = e => {
  e.preventDefault()
  const key = $('secret').value.trim()
  if (!key) return
  sessionStorage['key:' + joining.id] = key
  $('secret').value = ''
  $('connect').close()
  connected(joining)
}
$('plan').onclick = () => { saveUsedAs('openai'); chatgpt.signIn().catch(e => { $('key-goes').textContent = e.message }) }
$('relay-guide').onclick = () => { $('connect').close(); $('settings').close(); page.guide(true) }
const saveUsedAs = id => { const p = company(id); if (picked.provider !== id) pick(id, p.models[0] ?? '') }
// Whoever just connected a company most likely wants to use it.
function connected(p) {
  if (picked.provider !== p.id) pick(p.id, offered(p)[0] ?? modelsOf(p)[0] ?? '', false)
  asked.delete(p.id)
  look(p)
  draw()
  page.changed(p)
}

// ---- the settings page

let tab = 'companies'
export function openSettings(to = tab) {
  tab = to
  if (!$('settings').open) $('settings').showModal()
  for (const p of page.providers) look(p)
  draw()
}
export function draw() {
  if ($('models').open) drawModels()
  if (!$('settings').open) return
  for (const b of document.querySelectorAll('#settings nav [data-tab]')) b.ariaCurrent = b.dataset.tab === tab ? 'page' : null
  for (const s of document.querySelectorAll('#settings section')) s.hidden = s.id !== 'set-' + tab
  if (tab === 'companies') drawCompanies()
  if (tab === 'offer') drawOffer()
}
for (const b of document.querySelectorAll('#settings nav [data-tab]')) b.onclick = () => { tab = b.dataset.tab; draw() }

function how(p) {
  if (!p.keys) return p.id === 'free' ? 'No key needed' : modelsOf(p).length ? 'Running on this computer' : asked.get(p.id) ? 'No answer. Is it running?' : 'No key needed'
  if (onPlan(p)) return 'ChatGPT plan'
  if (hasKey(p)) return ready(p) ? 'API key' : 'API key. Needs a hand with --relay'
  return p.chatgpt && chatgpt.possible ? 'ChatGPT plan or API key' : 'API key'
}
function drawCompanies() {
  const row = p => {
    const r = el('div', 'row'), words = el('div')
    words.append(el('b', '', p.name), el('span', '', how(p)))
    r.append(words)
    if (p.keys) {
      const b = el('button', 'plain', !hasKey(p) ? 'Connect' : onPlan(p) ? 'Sign out of ChatGPT' : 'Disconnect')
      b.ariaLabel = b.textContent + (onPlan(p) ? '' : ' ' + p.name)
      b.onclick = () => { if (!hasKey(p)) openConnect(p.id); else { forget(p); draw(); page.changed() } }
      r.append(b)
    }
    return r
  }
  const on = page.providers.filter(p => hasKey(p) && (p.keys || modelsOf(p).length)), off = page.providers.filter(p => !on.includes(p))
  $('company-list').replaceChildren(...(on.length ? [el('h3', '', 'Connected'), ...on.map(row)] : []), ...(off.length ? [el('h3', '', 'Not connected'), ...off.map(row)] : []))
}

function drawOffer() {
  const query = $('find-offer').value.trim(), out = [], mine = page.providers.filter(p => hasKey(p) && (query || modelsOf(p).length))
  for (const p of mine) {
    const found = best(modelsOf(p).map(name => ({ name })), query, 500)
    if (!found.length) continue
    out.push(el('h3', '', p.name), ...found.map(({ name }) => {
      const r = el('label', 'row'), words = el('div'), box = el('input')
      words.append(el('b', '', name), el('span', '', about(p, name)))
      box.type = 'checkbox'
      box.role = 'switch'
      box.checked = !isOff(p, name)
      box.onchange = () => { turn(p, name, box.checked); page.changed() }
      r.append(words, box)
      return r
    }))
  }
  if (query && !mine.some(p => modelsOf(p).includes(query))) {
    const open = mine.filter(p => p.id !== 'free')
    if (open.length) out.push(el('h3', '', 'Add this name'), ...open.map(p => {
      const r = el('div', 'row'), words = el('div'), b = el('button', 'plain', 'Add')
      words.append(el('b', '', query), el('span', '', p.name))
      b.onclick = () => { addModel(p, query); $('find-offer').value = ''; draw() }
      r.append(words, b)
      return r
    }))
  }
  if (!out.length) out.push(el('p', 'soft', query ? 'No model has that name.' : 'Connect a company to see its models.'))
  $('offer-list').replaceChildren(...out)
}
$('find-offer').oninput = drawOffer

// A click outside a dialog, or on its Close button, closes it.
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if ((e.target === d && d.id !== 'settings') || e.target.closest('[data-close]')) d.close() })
