// Runs scripts the model wrote, in script.wasm. It's a worker, so a slow script never holds up the page, and it's only loaded
// once there is a script. A script gets nothing of the page or the worker: see pkg/script.
const ready = (async () => {
  const { instance } = await WebAssembly.instantiateStreaming(fetch('script.wasm'), { Math, page: { fmod: (a, b) => a % b } })
  instance.exports.__wasm_call_ctors?.()
  return instance.exports
})()
const ROOM = 2_100_000 // more than pkg/script/script.blood ever gives

onmessage = async ({ data }) => {
  try {
    const wasm = await ready, bytes = new TextEncoder().encode(data)
    const from = wasm.blood_alloc(bytes.length, 16) >>> 0, to = wasm.blood_alloc(ROOM, 16) >>> 0
    new Uint8Array(wasm.memory.buffer, from, bytes.length).set(bytes)
    const length = Number(wasm.script_run(from, bytes.length, to, ROOM))
    const said = new TextDecoder().decode(new Uint8Array(wasm.memory.buffer, to, length))
    wasm.blood_free(from, bytes.length)
    wasm.blood_free(to, ROOM)
    postMessage({ said })
  } catch (e) { postMessage({ wrong: e.message }) }
}
