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

export default {
  async fetch(request, env, ctx) {
    const { origin, pathname } = new URL(request.url), from = request.headers.get('Origin')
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
