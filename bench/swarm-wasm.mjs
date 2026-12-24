// Many agents in one leech.wasm, in Node: node --expose-gc swarm-wasm.mjs LEECH.WASM AGENTS TURNS. Used by swarm.mjs.
import { readFileSync } from 'node:fs'
import { ANSWER, TOOL_OUTPUT, prompt } from './w.js'

// chat.js expects a browser. Nothing is saved here, so an empty database will do.
globalThis.fetch = async () => new Response(readFileSync(process.argv[2]), { headers: { 'Content-Type': 'application/wasm' } })
globalThis.indexedDB = { open() { const o = {}; queueMicrotask(() => o.onsuccess()); return o } }
const { Leech, OP } = await import('../page/chat.js')

const sse = (content_block, delta, stop_reason) => [{ type: 'message_start', message: {} }, { type: 'content_block_start', index: 0, content_block }, { type: 'content_block_delta', index: 0, delta }, { type: 'content_block_stop', index: 0 }, { type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 1 } }, { type: 'message_stop' }].map(e => 'data: ' + JSON.stringify(e) + '\n\n').join('')
const setup = JSON.stringify({ provider: 'claude', model: '', tools: [{ name: 'read', description: 'Read a file.', input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }, place: 'Here' }] })
const [agents, turns] = process.argv.slice(3).map(Number)

function agent() {
  const leech = new Leech(), commit = (...args) => { leech.call(...args); leech.call(OP.saved) }
  const reply = wire => { leech.call(OP.streamStart); leech.call(OP.streamPush, wire); if (leech.text(OP.streamBroken)) throw new Error('the reply was broken'); commit(OP.reply) }
  commit(OP.setUp, setup)
  for (let turn = 0; turn < turns; turn++) {
    commit(OP.say, prompt(turn))
    leech.call(OP.request)
    reply(sse({ type: 'tool_use', id: 'toolu_' + turn, name: 'read', input: {} }, { type: 'input_json_delta', partial_json: '{"path":"docs/settlement-notes.txt"}' }, 'tool_use'))
    for (const { call } of leech.state().calls) commit(OP.finish, JSON.stringify({ text: TOOL_OUTPUT, is_error: false }), call)
    leech.call(OP.request)
    reply(sse({ type: 'text', text: '' }, { type: 'text_delta', text: ANSWER }, 'end_turn'))
  }
  if (leech.state().phase !== 'Idle') throw new Error('it is not idle')
  return leech
}
const hold = what => { gc(); console.error('hold ' + what); return new Promise(r => process.stdin.once('data', r)) }

const open = [agent()]
await hold('one')
while (open.length <= agents) open.push(agent())
await hold('all')
process.exit(0)
