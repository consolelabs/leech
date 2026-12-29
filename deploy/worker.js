// Serves the page, and free models for people who have no key. Whoever deploys this pays for them, so
// everything here is about keeping that at nothing, or small: a few cheap models, text only, and daily
// limits. docs/deploy.md says how to set it up.
import { DurableObject } from 'cloudflare:workers'

// Cloudflare runs these itself, and gives every account 10,000 neurons a day. They're all of its models
// that need no paid plan, can use tools, have room for a chat and have a listed price. `in` and `out`
// are neurons for a million tokens, as of 2026-12-24:
// https://developers.cloudflare.com/workers-ai/platform/pricing/
const cloudflare = (id, input, output, longest = 8192) => ({ id: '@cf/' + id, in: input, out: output, longest })
const MODELS = {
  'glm-4.7-flash': cloudflare('zai-org/glm-4.7-flash', 5500, 36400),
  'gemma-4-26b-a4b-it': cloudflare('google/gemma-4-26b-a4b-it', 9091, 27273),
  'gpt-oss-20b': cloudflare('openai/gpt-oss-20b', 18182, 27273),
  'gpt-oss-120b': cloudflare('openai/gpt-oss-120b', 31818, 68182),
  'qwen3.8-27b': cloudflare('qwen/qwen3.8-27b', 40909, 290909, 4096),
  'mistral-small-3.1-24b-instruct': cloudflare('mistralai/mistral-small-3.1-24b-instruct', 31876, 50488),
  'llama-4-scout-17b-16e-instruct': cloudflare('meta/llama-4-scout-17b-16e-instruct', 24545, 77273),
  'granite-4.0-h-micro': cloudflare('ibm-granite/granite-4.0-h-micro', 1542, 10158),
  'phonellm-mini-alpha-2': cloudflare('daily-co/phonellm-mini-alpha-2', 5455, 21818),
}
// Only with the secret OPENAI_API_KEY. In dollars for a million tokens, as of 2026-12-24, and counting
// all input as written to the cache, which costs the most.
const LUNA = 'gpt-6-luna', LUNA_COSTS = { in: 0.125, out: 0.5, longest: 8192 }
const MOST_BYTES = 200_000
const SAID_URL = 'https://go.console.so/said/leech.json'
const SAID_TTL = 300, SAID_WAIT = 2000, SAID_BYTES = 64_000, MAX_POSTS = 6, MAX_WORDS = 280, MAX_BY = 60

export default {
  async fetch(request, env, ctx) {
    const { origin, pathname } = new URL(request.url), from = request.headers.get('Origin')
    if ((pathname === '/' || pathname === '/index.html') && env.ASSETS) return landing(request, env)
    // This page, a page served by a hand, and the sites in ORIGINS. Programs send no origin. That stops
    // other sites from using this, not other programs: the limits are for them.
    const welcome = !from || from === origin || /^http:\/\/127\.0\.0\.1:\d+$/.test(from) || (env.ORIGINS ?? '').split(' ').includes(from)
    const headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', Vary: 'Origin' }
    if (from && welcome) Object.assign(headers, { 'Access-Control-Allow-Origin': from, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Expose-Headers': 'retry-after' })
    const no = (status, message) => Response.json({ error: { message } }, { status, headers })

    if (!welcome) return no(403, "This site's free models are only for its own page.")
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    const models = [...(env.AI && Number(env.NEURONS_A_DAY) > 0 ? Object.keys(MODELS) : []), ...(env.OPENAI_API_KEY ? [LUNA] : [])]
    if (pathname === '/free' && request.method === 'GET') return Response.json({ models }, { headers })
    const luna = pathname === '/free/v1/responses'
    if ((!luna && pathname !== '/free/v1/chat/completions') || request.method !== 'POST') return no(404, 'Not found.')
    if (!models.length) return no(404, 'This site has no free model.')

    const body = await upTo(MOST_BYTES, request.body)
    if (!body) return no(413, 'This chat is too long for the free model. Start a new one, or use a key.')
    const asked = (luna ? checkedInput : checkedMessages)(await body.text())
    if (!asked) return no(400, 'The free model takes only text and tools.')
    const name = luna ? LUNA : asked.model
    if (!models.includes(name)) return no(400, "This site doesn't offer that model for free. Start a new chat with one of these: " + models.join(', ') + '.')

    // What it could cost, counted before it's sent. The difference is settled below. A token is at least
    // a byte, which is what counts when OpenAI sends a bill. Cloudflare's free amount has an end of its
    // own, so for that a usual three bytes will do.
    const model = luna ? LUNA_COSTS : MODELS[name]
    const most = body.size / (luna ? 1 : 3) * model.in + model.longest * model.out
    const meter = env.METER.get(env.METER.idFromName(luna ? 'openai' : 'cloudflare'))
    const { who, refused } = await meter.take(network(request), most, ...(luna ? [env.DOLLARS_EACH, env.DOLLARS_A_DAY] : [env.NEURONS_EACH, env.NEURONS_A_DAY]).map(n => Number(n) * 1e6))
    if (refused) return no(403, (refused === 'each' ? "You've used today's share of the free model." : USED_UP) + LATER)
    const settle = cost => ctx.waitUntil(meter.give(who, most - cost))

    const answer = await (luna ? askOpenAI(env, asked.input, who) : askCloudflare(env, model, asked)).catch(() => null)
    if (!answer?.ok) {
      settle(0)
      const said = await answer?.text().catch(() => '') ?? '', status = answer?.status
      console.error(luna ? 'OpenAI' : 'Cloudflare', 'answered', status, said.match(/"code":\s*"?(\w+)/)?.[1] ?? '')
      // Other things on the same account use up Cloudflare's free amount too.
      if (!luna && /\b3036\b|daily free allocation/.test(said)) return no(403, USED_UP + LATER)
      if (!answer || status >= 500 || status === 408) return no(502, (luna ? 'OpenAI' : 'Cloudflare') + ' had a problem.')
      if (status === 429 && !/quota|spend_limit/.test(said)) return no(429, 'The free model is busy.')
      // What they say about the account is for whoever deployed this.
      if ([401, 403, 429].includes(status)) return no(403, "The free model isn't available right now. Start a new chat with a key.")
      const why = status === 400 && said.match(/"message":\s*("(?:[^"\\]|\\.)*")/)?.[1]
      return no(400, why ? JSON.parse(why) : "The free model didn't accept this request. Start a new chat, maybe with another model.")
    }

    // What it did cost is at the very end. If someone leaves before that, all of `most` stays spent.
    let end = ''
    const decoder = new TextDecoder()
    const watch = new TransformStream({
      transform(part, out) { end = (end + decoder.decode(part, { stream: true })).slice(-8000); out.enqueue(part) },
      flush() {
        // The last "usage" is theirs. Anything earlier may be from the request, made up to look cheap.
        const at = end.lastIndexOf('"usage"'), n = name => Number(end.slice(at).match(new RegExp('"' + name + '":\\s*(\\d+)'))?.[1] ?? NaN)
        const cost = n(luna ? 'input_tokens' : 'prompt_tokens') * model.in + n(luna ? 'output_tokens' : 'completion_tokens') * model.out
        if (at >= 0 && cost >= 0) settle(cost)
      },
    })
    return new Response(answer.body.pipeThrough(watch), { headers: { ...headers, 'Content-Type': 'text/event-stream' } })
  },
}

const USED_UP = 'The free model is used up for today.', LATER = ' It starts over at 00:00 UTC. Until then, start a new chat with a key.'

// Through Cloudflare's AI Gateway, since only there do all its models reply in the same format. It would
// save every chat if it weren't told not to.
const askCloudflare = async (env, model, { messages, tools }) => env.AI.gateway('default').run({
  provider: 'workers-ai', endpoint: 'v1/chat/completions',
  headers: { 'Content-Type': 'application/json', 'cf-aig-collect-log': 'false', 'cf-aig-skip-cache': 'true' },
  query: { model: model.id, messages, ...(tools?.length ? { tools } : {}), stream: true, stream_options: { include_usage: true }, max_tokens: model.longest },
})

const askOpenAI = async (env, input, who) => fetch((env.OPENAI_URL ?? 'https://api.openai.com') + '/v1/responses', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: LUNA, input, stream: true, store: false, include: ['reasoning.encrypted_content'], reasoning: { effort: 'low', summary: 'auto' }, max_output_tokens: LUNA_COSTS.longest, safety_identifier: who }),
})

// The body, or null if it's longer than `most` bytes.
async function upTo(most, body) {
  const parts = []
  let size = 0
  for await (const part of body ?? []) {
    size += part.length
    if (size > most) return null
    parts.push(part)
  }
  return new Blob(parts)
}

// What people say about leech, inserted on the server so the page needs no script and no third-party request.
const ALLOWED_URLS = ['https://x.com/', 'https://www.threads.com/', 'https://www.reddit.com/', 'https://news.ycombinator.com/']
const CHANNELS = {
  x: { label: 'X', icon: '<path d="M2.5 2h3l3.1 4.4L12.3 2h1.6L9.4 7.3 14 14h-3L7.6 9.2 3.5 14H2l4.8-5.6L2.5 2zm2.1 1.1 6.7 9.8h1.1L5.7 3.1H4.6z"/>' },
  threads: { label: 'Threads', icon: '<path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" d="M10.4 7.7c.1 2.2-1 3.3-2.5 3.3-1.4 0-2.4-.9-2.4-2.2 0-1.3 1-2.1 2.5-2.1 1.1 0 1.9.3 2.4.8m0 0c-.1-2-.9-3-2.5-3-1.2 0-2.1.5-2.6 1.3m5.1 1.7c1.4.7 2.2 1.8 2.2 3.2 0 2.3-1.8 3.9-4.5 3.9C4.7 14.6 2.5 12 2.5 8S4.8 1.5 8.1 1.5c2.7 0 4.6 1.5 5.1 4"/>' },
  reddit: { label: 'Reddit', icon: '<path fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" d="M8 6V3.5l2.5-.6M12.5 3.2a.7.7 0 1 1-1.4 0 .7.7 0 0 1 1.4 0M3 9.2c0-2 2.2-3.2 5-3.2s5 1.2 5 3.2-2.2 3.3-5 3.3-5-1.3-5-3.3zM2.3 8.5a1 1 0 1 1 1.2-1.5m9 0a1 1 0 1 1 1.2 1.5M6.2 10.7c.9.6 2.7.6 3.6 0"/><circle cx="6.2" cy="8.9" r=".8"/><circle cx="9.8" cy="8.9" r=".8"/>' },
  hn: { label: 'HN', icon: '<rect x="1.5" y="1.5" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.3"/><path fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" d="M5 4.8 8 8.7l3-3.9M8 8.7v3"/>' },
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// Control characters (C0, DEL, C1) and all Unicode bidirectional controls.
const STRIP = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const saidMemo = new Map()

async function landing(request, env) {
  if (request.method !== 'GET') return env.ASSETS.fetch(request)
  const posts = await loadSaid(env)
  if (!posts.length) return env.ASSETS.fetch(request)
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: 'GET' }))
  if (!asset.ok || !(asset.headers.get('content-type') ?? '').includes('text/html')) return asset
  const headers = new Headers(asset.headers)
  headers.delete('etag')
  headers.delete('content-length')
  let inserted = false
  const markup = renderSaid(posts)
  return new HTMLRewriter()
    .on('section.sec', { element(e) { if (!inserted) { inserted = true; e.before(markup, { html: true }) } } })
    .transform(new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers }))
}

async function loadSaid(env) {
  const url = env.SAID_URL === undefined ? SAID_URL : env.SAID_URL
  if (!url) return []
  const now = Date.now(), held = saidMemo.get(url)
  if (held && now - held.at < SAID_TTL * 1000) return held.posts
  const cache = caches.default, key = new Request(url, { method: 'GET' })
  const hit = await cache.match(key).catch(() => null)
  if (hit) {
    const cached = await hit.json().catch(() => null)
    if (Array.isArray(cached)) { rememberSaid(url, now, cached); return cached }
  }
  const posts = await fetchSaid(url)
  rememberSaid(url, now, posts)
  await cache.put(key, new Response(JSON.stringify(posts), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${SAID_TTL}` },
  })).catch(() => {})
  return posts
}

function rememberSaid(url, at, posts) {
  if (saidMemo.size > 32) saidMemo.clear()
  saidMemo.set(url, { at, posts })
}

async function fetchSaid(url) {
  let res
  try {
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(SAID_WAIT), headers: { Accept: 'application/json' } })
  } catch { return [] }
  if (res.status !== 200) { res.body?.cancel().catch(() => {}); return [] }
  try {
    const body = await upTo(SAID_BYTES, res.body)
    return body ? checkedPosts(JSON.parse(await body.text())) : []
  } catch { return [] }
}

function clean(value, limit) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/[\r\n\t]+/g, ' ').replace(STRIP, '').replace(/ {2,}/g, ' ').trim()
  const chars = [...text]
  return chars.length > limit ? chars.slice(0, limit - 1).join('').trimEnd() + '…' : text
}

function checkedUrl(raw) {
  if (typeof raw !== 'string' || /[\u0000-\u0020\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/.test(raw)) return null
  const prefix = ALLOWED_URLS.find(p => raw.startsWith(p))
  if (!prefix) return null
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' || u.username || u.password || u.origin + '/' !== prefix) return null
    return u.href
  } catch { return null }
}

function checkedDay(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null
  const [y, m, d] = raw.split('-').map(Number), dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? raw : null
}

function checkedPosts(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.posts)) return []
  const out = []
  for (const p of data.posts) {
    if (out.length >= MAX_POSTS) break
    if (!p || typeof p !== 'object' || !Object.hasOwn(CHANNELS, p.channel)) continue
    const url = checkedUrl(p.url), by = clean(p.by, MAX_BY), words = clean(p.words, MAX_WORDS)
    if (!url || !by || !words) continue
    const day = checkedDay(p.day)
    const points = typeof p.points === 'number' && Number.isInteger(p.points) && p.points > 0 ? p.points : null
    out.push({ channel: p.channel, by, url, words, day, points })
  }
  return out
}

function formatDay(day, short, withYear = true) {
  const [y, m, d] = day.split('-').map(Number)
  return `${d} ${(short ? SHORT_MONTHS : MONTHS)[m - 1]}${withYear ? ' ' + y : ''}`
}

function renderSaid(posts) {
  const where = [...new Set(posts.map(p => CHANNELS[p.channel].label))].join(', ')
  const days = posts.map(p => p.day).filter(Boolean).sort()
  const latest = days.at(-1), sameYear = new Set(days.map(d => d.slice(0, 4))).size <= 1
  const rows = posts.map(p => {
    const ch = CHANNELS[p.channel]
    const meta = [ch.label, p.day ? formatDay(p.day, true, !sameYear) : '', p.points ? p.points.toLocaleString('en-US') + (p.points === 1 ? ' point' : ' points') : ''].filter(Boolean).join(' · ')
    return `<a class="said-row" href="${esc(p.url)}" rel="noopener nofollow">` +
      `<span class="said-who"><span class="said-by"><svg class="said-ch" viewBox="0 0 16 16" aria-hidden="true">${ch.icon}</svg><span>${esc(p.by)}</span></span>` +
      `<span class="said-sub">${esc(meta)}</span></span>` +
      `<span class="said-words">${esc(p.words)}</span></a>`
  }).join('')
  return `<section class="sec said"><div><h2>People poke it</h2><p>it answers. so do we.</p></div>` +
    `<div class="said-box"><header><span>on ${esc(where)}</span>${latest ? `<span class="hot">${esc(formatDay(latest, false))}</span>` : ''}</header>${rows}</div></section>`
}

// Only what leech sends: words, calls and their results. No pictures, files or tools that OpenAI runs,
// since those cost extra.
const words = content => typeof content === 'string' || (Array.isArray(content) && content.every(c => ['input_text', 'output_text', 'refusal'].includes(c?.type)))
const KINDS = {
  message: m => words(m.content),
  reasoning: () => true,
  function_call: () => true,
  function_call_output: o => typeof o.output === 'string',
  additional_tools: a => Array.isArray(a.tools) && a.tools.every(t => t?.type === 'function'),
}
function checkedInput(text) {
  try {
    const { input } = JSON.parse(text)
    return Array.isArray(input) && input.length && input.every(i => Object.hasOwn(KINDS, i.type) && KINDS[i.type](i)) ? { input } : null
  } catch { return null }
}
function checkedMessages(text) {
  try {
    const { model, messages, tools } = JSON.parse(text)
    if (typeof model !== 'string' || !Array.isArray(messages) || !messages.length || !(tools === undefined || (Array.isArray(tools) && tools.every(t => t?.type === 'function')))) return null
    // Some of the models take no message without content.
    const plain = messages.map(m => ({ ...m, content: m.content ?? '' }))
    return plain.every(m => ['system', 'user', 'assistant', 'tool'].includes(m.role) && typeof m.content === 'string') ? { model, messages: plain, tools } : null
  } catch { return null }
}

// Whose request it is: an address, or for IPv6 the /64 that a home has to itself.
function network(request) {
  const ip = request.headers.get('CF-Connecting-IP') ?? ''
  if (!ip.includes(':')) return ip
  const [left, right] = ip.split('::'), a = left.split(':')
  const all = right === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - right.split(':').length)).fill('0'), ...right.split(':')]
  return all.slice(0, 4).map(part => parseInt(part || '0', 16).toString(16)).join(':')
}

// Counts what was spent today, by everyone and by each person. There's one of these for each company, so
// nothing is counted twice or missed. It never saves an address, only a code that stands for it, made
// with a secret that never leaves here.
export class Meter extends DurableObject {
  async today() {
    const day = new Date().toISOString().slice(0, 10)
    if (await this.ctx.storage.get('day') !== day) {
      const secret = await this.ctx.storage.get('secret') ?? crypto.getRandomValues(new Uint8Array(32))
      await this.ctx.storage.deleteAll()
      await this.ctx.storage.put({ day, secret })
    }
  }
  async code(network) {
    const key = await crypto.subtle.importKey('raw', await this.ctx.storage.get('secret'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
    return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(network)))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('')
  }
  // Says who has run out, if anyone. Limits that aren't numbers let nothing through.
  take(network, cost, each, all) {
    return this.ctx.blockConcurrencyWhile(async () => {
      await this.today()
      const who = await this.code(network)
      const mine = (await this.ctx.storage.get('who:' + who) ?? 0) + cost, everyone = (await this.ctx.storage.get('all') ?? 0) + cost
      if (!(everyone <= all)) return { who, refused: 'all' }
      if (!(mine <= each)) return { who, refused: 'each' }
      await this.ctx.storage.put({ ['who:' + who]: mine, all: everyone })
      return { who, refused: '' }
    })
  }
  // `back` is below zero if it cost more than was counted.
  give(who, back) {
    return this.ctx.blockConcurrencyWhile(async () => {
      await this.today()
      const less = async key => Math.max(0, (await this.ctx.storage.get(key) ?? 0) - back)
      await this.ctx.storage.put({ ['who:' + who]: await less('who:' + who), all: await less('all') })
    })
  }
}
