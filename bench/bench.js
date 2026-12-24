// The browser half of the benchmark: the same chat as bench.blood, through leech.wasm and IndexedDB.
// run.mjs opens this page and calls `bench`.

const loading = performance.now()
const { Leech, OP, reopen, store } = await import('./chat.js')
const wasm_ms = performance.now() - loading
import { TOOL_OUTPUT, ANSWER, prompt } from './w.js'

const sse = (content_block, delta, stop_reason) => [
  { type: 'message_start', message: {} },
  { type: 'content_block_start', index: 0, content_block },
  { type: 'content_block_delta', index: 0, delta },
  { type: 'content_block_stop', index: 0 },
  { type: 'message_delta', delta: { stop_reason }, usage: { output_tokens: 1 } },
  { type: 'message_stop' },
].map(e => 'data: ' + JSON.stringify(e) + '\n\n').join('')
const asks = id => sse({ type: 'tool_use', id: 'toolu_' + id, name: 'read', input: {} }, { type: 'input_json_delta', partial_json: '{"path":"docs/settlement-notes.txt"}' }, 'tool_use')
const answers = sse({ type: 'text', text: '' }, { type: 'text_delta', text: ANSWER }, 'end_turn')
const setup = JSON.stringify({ provider: 'claude', model: '', tools: [{ name: 'read', description: 'Read a file.', input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] }, place: 'Here' }] })
const CHAT = 'bench'

let leech, seq, saving, rows, row_bytes, request
async function commit(op, input, arg) {
  const row = leech.call(op, input, arg)
  if (saving) await store(row, CHAT, seq)
  leech.call(OP.saved)
  seq++; rows++; row_bytes += row.length
}
async function reply(wire) {
  leech.call(OP.streamStart)
  leech.call(OP.streamPush, wire)
  if (leech.text(OP.streamBroken)) throw new Error('the reply was broken')
  await commit(OP.reply)
}

window.bench = {
  // Runs the chat. `save` off keeps nothing. Returns times in ms.
  async run(turns, save, window) {
    leech = new Leech(); seq = 0; saving = save; rows = 0; row_bytes = 0
    let request_ms = 0, max_tokens = 0, overflow_turn = null
    const ask = () => { const from = performance.now(); request = leech.call(OP.request); request_ms += performance.now() - from; return !window || Math.ceil(request.length / 4) <= window }
    await commit(OP.setUp, setup)
    const turn_ms = []
    for (let turn = 0; turn < turns; turn++) {
      const from = performance.now()
      await commit(OP.say, prompt(turn))
      let fits = ask()
      if (fits) {
        await reply(asks(turn))
        for (const { call } of leech.state().calls) await commit(OP.finish, JSON.stringify({ text: TOOL_OUTPUT, is_error: false }), call)
        fits = ask()
      }
      if (!fits) { overflow_turn = turn; break }
      await reply(answers)
      turn_ms.push(performance.now() - from)
      max_tokens = Math.ceil(request.length / 4)
    }
    return { turn_ms, request_ms, rows, row_bytes, max_tokens, overflow_turn }
  },
  // Opens the saved chat and asks one more question, up to having the request to send.
  async reopen(turns) {
    rows = 0; row_bytes = 0; saving = true
    const from = performance.now()
    leech = await reopen(CHAT)
    const load_ms = performance.now() - from
    seq = leech.state().next_seq
    await commit(OP.say, prompt(turns))
    request = leech.call(OP.request)
    return { load_ms, first_request_ms: performance.now() - from, wasm_ms }
  },
  request: () => new TextDecoder().decode(request),
}
