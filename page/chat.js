// One chat in leech.wasm, and its rows in IndexedDB. Used by the page and by the benchmark.

// Same numbers as in pkg/web/web.blood.
export const OP = { load: 0, saved: 1, state: 2, setUp: 3, say: 4, request: 5, streamStart: 6, streamPush: 7, streamBroken: 8, reply: 9, approve: 10, finish: 11, providers: 12, way: 13, facts: 14, aside: 15, filled: 16, front: 17, stop: 18, pack: 19, unpack: 20, row: 21, move: 22, fits: 23, work: 30, scripted: 31, refuse: 32, endScript: 33 }
const utf8 = new TextEncoder(), text = new TextDecoder()

// ---- leech.wasm

const { instance } = await WebAssembly.instantiateStreaming(fetch('leech.wasm'))
const wasm = instance.exports
wasm.__wasm_call_ctors?.()

function withBytes(size, use) {
  const at = wasm.blood_alloc(size || 1, 16) >>> 0
  try { return use(at) } finally { wasm.blood_free(at, size || 1) }
}

export class Leech {
  chat = wasm.chat_open()
  call(op, input = '', arg = 0) {
    const bytes = typeof input === 'string' ? utf8.encode(input) : input
    const length = withBytes(bytes.length, at => {
      new Uint8Array(wasm.memory.buffer, at, bytes.length).set(bytes)
      return Number(wasm.chat_call(this.chat, op, BigInt(arg), at, bytes.length))
    })
    if (length === -2) throw new Error('leech crashed')
    const out = length === -1 ? this.take(4096) : this.take(length)
    if (length === -1) throw new Error(text.decode(out).replace(/\0+$/, ''))
    return out
  }
  take(length) {
    return withBytes(length, at => {
      new Uint8Array(wasm.memory.buffer, at, length).fill(0)
      wasm.chat_take(this.chat, at, length)
      return new Uint8Array(wasm.memory.buffer, at, length).slice()
    })
  }
  text(op, input, arg) { return text.decode(this.call(op, input, arg)) }
  state() { return JSON.parse(this.text(OP.state)) }
  // Gives its memory back. leech.wasm holds 1,023 chats at most.
  close() { wasm.chat_close(this.chat) }
}

// ---- storage

const db = await new Promise((ok, fail) => {
  const open = indexedDB.open('leech', 1)
  open.onupgradeneeded = () => { open.result.createObjectStore('rows'); open.result.createObjectStore('chats') }
  open.onsuccess = () => ok(open.result)
  open.onerror = () => fail(open.error)
})
// Resolves only once the browser reports the write as done.
export const write = (store, run) => new Promise((ok, fail) => {
  const t = db.transaction(store, 'readwrite', { durability: 'strict' })
  t.oncomplete = ok
  t.onabort = () => fail(t.error)
  run(t.objectStore(store))
})
export const read = (store, run) => new Promise((ok, fail) => {
  const r = run(db.transaction(store).objectStore(store))
  r.onsuccess = () => ok(r.result)
  r.onerror = () => fail(r.error)
})

async function saved(chat) {
  const range = IDBKeyRange.bound([chat, 0], [chat, Infinity])
  return Promise.all([read('rows', s => s.getAllKeys(range)), read('rows', s => s.getAll(range))])
}
// The chat's saved rows, replayed.
export async function reopen(chat) {
  const leech = new Leech(), [keys, rows] = await saved(chat)
  try { rows.forEach((row, i) => leech.call(OP.load, row, keys[i][1])) } catch (e) { leech.close(); throw e }
  return leech
}
export const store = (row, chat, seq) => write('rows', s => s.add(row, [chat, seq]))

// ---- a chat as a file, to go on with it somewhere else

export async function pack(leech, chat) {
  const [keys, rows] = await saved(chat)
  return new Blob(rows.map((row, i) => leech.call(OP.pack, row, keys[i][1])), { type: 'application/octet-stream' })
}
// Saves the chat in such a file as a new one, and returns its id. The file can come from anyone, so whatever was
// going on in it ends here, and none of its tools work until someone picks a hand for them.
export async function unpack(bytes) {
  const leech = new Leech(), chat = crypto.randomUUID()
  try {
    const rows = Array.from({ length: Number(leech.text(OP.unpack, bytes)) }, (_, i) => leech.call(OP.row, '', i))
    rows.push(leech.call(OP.move, '[]'))
    const t = db.transaction(['rows', 'chats'], 'readwrite', { durability: 'strict' }), done = new Promise((ok, fail) => { t.oncomplete = ok; t.onabort = () => fail(t.error) })
    rows.forEach((row, seq) => t.objectStore('rows').add(row, [chat, seq]))
    t.objectStore('chats').put({ title: leech.state().title.slice(0, 60), at: Date.now() }, chat)
    await done
    return chat
  } finally { leech.close() }
}
