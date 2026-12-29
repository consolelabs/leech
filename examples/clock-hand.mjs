// A hand in one file, without Blood: node examples/clock-hand.mjs
// It has one tool. Swap in your own; the rest is the whole protocol.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'

const PORT = Number(process.env.PORT ?? 8378)
const PAGE = 'http://127.0.0.1:8377' // the only page that may use this hand
const token = randomBytes(16).toString('hex')

const tools = [{
  name: 'now',
  description: 'Get the current date and time in a time zone.',
  input_schema: { type: 'object', properties: { zone: { type: 'string', description: 'Such as Asia/Tokyo' } }, required: ['zone'] },
}]
const run = {
  now: async ({ zone }) => new Date().toLocaleString('en-GB', { timeZone: zone, dateStyle: 'full', timeStyle: 'long' }),
}

// Every call this hand was ever sent. Kept in memory, so after a restart the answer is "Unknown" and
// the page asks the user again. A hand whose tools change things should keep this on disk.
const calls = new Map()

function start(id, { tool, input }) {
  if (calls.has(id)) return // never run an id twice
  calls.set(id, 'Running')
  const done = (output, is_error) => calls.set(id, { Done: { output, is_error } })
  Promise.resolve().then(() => run[tool](input)).then(out => done(out, false), e => done(e.message, true))
}

createServer(async (req, res) => {
  const send = (status, body) => res.writeHead(status, {
    'Content-Type': 'application/json', 'Access-Control-Allow-Origin': PAGE,
    'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST',
  }).end(body === undefined ? '' : JSON.stringify(body))

  if (req.headers.host !== '127.0.0.1:' + PORT || (req.headers.origin ?? PAGE) !== PAGE) return send(403)
  if (req.method === 'OPTIONS') return send(204)
  if (req.headers.authorization !== 'Bearer ' + token) return send(401)
  if (req.url === '/hello') return send(200, { name: 'clock', folder: '', tools })

  const [, id, stop] = req.url.match(/^\/calls\/([a-z0-9-]+)(\/stop)?$/) ?? []
  if (!id) return send(404)
  if (req.method === 'POST' && !stop) {
    let body = ''
    for await (const part of req) body += part
    try { body = JSON.parse(body) } catch { return send(400) }
    if (!Object.hasOwn(run, body.tool)) return send(400)
    start(id, body)
  }
  send(200, calls.get(id) ?? 'Unknown')
}).listen(PORT, '127.0.0.1', () => console.error('Add this hand to the page: http://127.0.0.1:' + PORT + '/#' + token))
