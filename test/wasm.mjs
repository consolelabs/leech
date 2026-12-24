// Opens and closes many more chats than leech.wasm can hold at once, in Node.
// Run ./build.sh first, then: node test/wasm.mjs
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

// chat.js expects a browser. Nothing is saved here, so an empty database will do.
let memory
globalThis.fetch = async () => new Response(readFileSync(join(import.meta.dirname, '../dist/leech.wasm')), { headers: { 'Content-Type': 'application/wasm' } })
globalThis.indexedDB = { open() { const o = {}; queueMicrotask(() => o.onsuccess()); return o } }
const start = WebAssembly.instantiateStreaming
WebAssembly.instantiateStreaming = async (...args) => { const made = await start(...args); memory = made.instance.exports.memory; return made }
const { Leech, OP } = await import('../page/chat.js')

const setup = JSON.stringify({ provider: 'claude', model: '', tools: [{ name: 'read', description: 'x'.repeat(5000), input_schema: { type: 'object' }, place: 'Here' }] })
const kept = new Leech()
kept.call(OP.setUp, setup); kept.call(OP.saved)
let early
for (let i = 0; i < 20000; i++) {
  const chat = new Leech()
  chat.call(OP.setUp, setup)
  if (i % 2) chat.call(OP.saved) // a chat can be closed with a row still waiting
  chat.close()
  if (i === 0) { chat.close(); assert.throws(() => chat.state(), 'a closed chat does nothing') }
  if (i === 1000) early = memory.buffer.byteLength
}
assert.equal(memory.buffer.byteLength, early, 'closed chats give their memory back')
assert.equal(kept.state().set_up, true, 'other chats are left alone')
console.log('ok: 20,000 chats opened and closed, in ' + early / 1024 + ' KiB')
