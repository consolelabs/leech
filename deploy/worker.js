// Serves the page, and a free model for people who have no key. OpenAI bills whoever deploys this, so
// everything here is about keeping that small: one cheap model, text only, and a limit in dollars.
// docs/deploy.md says how to set it up.
import { DurableObject } from 'cloudflare:workers'

const MODEL = 'gpt-6-luna'
// Dollars for a million tokens, which is also millionths of a dollar for one. As of 2026-12-24, and
// counting all input as written to the cache, which costs the most.
const IN = 0.125, OUT = 0.5
const MOST_BYTES = 200_000, MOST_OUT = 8_192

export default {
  async fetch(request, env, ctx) {
    const { origin, pathname } = new URL(request.url), from = request.headers.get('Origin')
    // This page, a page served by a hand, and the sites in ORIGINS. Programs send no origin. That stops
    // other sites from using this, not other programs: the limits are for them.
    const welcome = !from || from === origin || /^http:\/\/127\.0\.0\.1:\d+$/.test(from) || (env.ORIGINS ?? '').split(' ').includes(from)
    const headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', Vary: 'Origin' }
    if (from && welcome) Object.assign(headers, { 'Access-Control-Allow-Origin': from, 'Access-Control-Allow-Headers': 'content-type', 'Access-Control-Expose-Headers': 'retry-after' })
    const no = (status, message) => Response.json({ error: { message } }, { status, headers })

    if (!welcome) return no(403, "This site's free model is only for its own page.")
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (pathname === '/free' && request.method === 'GET') return Response.json({ on: !!env.OPENAI_API_KEY }, { headers })
    if (pathname !== '/free/v1/responses' || request.method !== 'POST') return no(404, 'Not found.')
    if (!env.OPENAI_API_KEY) return no(404, 'This site has no free model.')

    const body = await upTo(MOST_BYTES, request.body)
    if (!body) return no(413, 'This chat is too long for the free model. Start a new one, or use a key.')
    const input = checked(await body.text())
    if (!input) return no(400, 'The free model takes only text and tools.')

    // A token is at least a byte, so this is more than it can cost. The difference is given back below.
    const most = body.size * IN + MOST_OUT * OUT
    const who = await person(request, env.OPENAI_API_KEY), meter = env.METER.get(env.METER.idFromName('all'))
    const refused = await meter.take(who, most, Number(env.DOLLARS_EACH) * 1e6, Number(env.DOLLARS_A_DAY) * 1e6)
    if (refused) return no(403, (refused === 'each' ? "You've used today's share of the free model." : 'The free model is used up for today.') + ' It starts over at 00:00 UTC. Until then, start a new chat with a key.')
    const settle = cost => ctx.waitUntil(meter.give(who, Math.max(0, most - cost)))

    const answer = await fetch((env.OPENAI_URL ?? 'https://api.openai.com') + '/v1/responses', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: MODEL, input, stream: true, store: false, include: ['reasoning.encrypted_content'], reasoning: { effort: 'low', summary: 'auto' }, max_output_tokens: MOST_OUT, safety_identifier: who }),
    }).catch(() => null)
    if (!answer?.ok) {
      settle(0)
      const said = (await answer?.json().catch(() => null))?.error
      console.error('OpenAI answered', answer?.status, said?.code ?? '')
      if (!answer || answer.status >= 500) return no(502, 'OpenAI had a problem.')
      if (answer.status === 429 && !/quota|spend_limit/.test(said?.code)) return no(429, 'The free model is busy.')
      // What OpenAI says about the key is for whoever deployed this.
      if ([401, 403, 429].includes(answer.status)) return no(403, "The free model isn't available right now. Start a new chat with a key.")
      return no(400, (answer.status === 400 && said?.message) || "OpenAI didn't accept this request.")
    }

    // What it did cost is at the very end. If someone leaves before that, all of `most` stays spent.
    let end = ''
    const decoder = new TextDecoder()
    const watch = new TransformStream({
      transform(part, out) { end = (end + decoder.decode(part, { stream: true })).slice(-8000); out.enqueue(part) },
      flush() {
        // The last "usage" is OpenAI's. Anything earlier may be from the request, made up to look cheap.
        const at = end.lastIndexOf('"usage"'), n = name => Number(end.slice(at).match(new RegExp('"' + name + '":\\s*(\\d+)'))?.[1] ?? NaN)
        const cost = n('input_tokens') * IN + n('output_tokens') * OUT
        if (at >= 0 && cost >= 0) settle(cost)
      },
    })
    return new Response(answer.body.pipeThrough(watch), { headers: { ...headers, 'Content-Type': 'text/event-stream' } })
  },
}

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
function checked(text) {
  try {
    const { input } = JSON.parse(text)
    return Array.isArray(input) && input.length && input.every(i => Object.hasOwn(KINDS, i.type) && KINDS[i.type](i)) ? input : null
  } catch { return null }
}

// Stands for an address without giving it away. A home has a whole /64 of IPv6 addresses.
async function person(request, secret) {
  const ip = request.headers.get('CF-Connecting-IP') ?? '', bytes = s => new TextEncoder().encode(s)
  let net = ip
  if (ip.includes(':')) {
    const [left, right] = ip.split('::'), a = left.split(':')
    const all = right === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - right.split(':').length)).fill('0'), ...right.split(':')]
    net = all.slice(0, 4).map(part => parseInt(part || '0', 16).toString(16)).join(':')
  }
  const key = await crypto.subtle.importKey('raw', bytes(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes(net)))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('')
}

// Counts what was spent today, by everyone and by each person. There's one of these, so nothing is
// counted twice or missed.
export class Meter extends DurableObject {
  async today() {
    const day = new Date().toISOString().slice(0, 10)
    if (await this.ctx.storage.get('day') !== day) { await this.ctx.storage.deleteAll(); await this.ctx.storage.put('day', day) }
  }
  // Says who has run out, if anyone. Limits that aren't numbers let nothing through.
  take(who, cost, each, all) {
    return this.ctx.blockConcurrencyWhile(async () => {
      await this.today()
      const mine = (await this.ctx.storage.get('who:' + who) ?? 0) + cost, everyone = (await this.ctx.storage.get('all') ?? 0) + cost
      if (!(everyone <= all)) return 'all'
      if (!(mine <= each)) return 'each'
      await this.ctx.storage.put({ ['who:' + who]: mine, all: everyone })
      return ''
    })
  }
  give(who, back) {
    return this.ctx.blockConcurrencyWhile(async () => {
      await this.today()
      const less = async key => Math.max(0, (await this.ctx.storage.get(key) ?? 0) - back)
      await this.ctx.storage.put({ ['who:' + who]: await less('who:' + who), all: await less('all') })
    })
  }
}
