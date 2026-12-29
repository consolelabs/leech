
// Help while writing: what /, $ and @ offer, and pictures and files to send along. The rules are the same as
// in pkg/host/compose.blood, which the terminal and the Mac app use.

// Where in the text a hint would go. / counts only at the very start, $ and @ at the start of any word.
export function trigger(text, at) {
  let from = at
  while (from > 0 && !/\s/.test(text[from - 1])) from--
  const mark = text[from], query = text.slice(from + 1, at)
  if (from === at || !(mark === '@' || mark === '$' || (mark === '/' && from === 0)) || (mark === '/' && query.includes('/'))) return
  return { mark, from, query }
}

// How well a name fits, lower is better. Nothing if it doesn't.
export function fits(name, query) {
  const n = name.toLowerCase(), q = query.toLowerCase(), last = n.slice(n.lastIndexOf('/') + 1)
  if (!q) return 0
  if (n === q || last === q) return 0
  if (last.startsWith(q)) return 1000 + n.length
  if (n.startsWith(q)) return 2000 + n.length
  if (last.includes(q)) return 3000 + n.length
  if (n.includes(q)) return 4000 + n.length
  let at = 0
  for (const c of n) if (c === q[at]) at++
  if (at === q.length) return 5000 + n.length
}

// The best of all, at most this many. Those that fit equally well keep their order.
export const best = (all, query, most) => all.map(h => [fits(h.name, query), h]).filter(([s]) => s !== undefined).sort(([a], [b]) => a - b).slice(0, most).map(([, h]) => h)

// Whether mark is in the text as a word of its own.
export function hasWord(text, mark) {
  for (let at = text.indexOf(mark); at >= 0; at = text.indexOf(mark, at + mark.length)) {
    const end = at + mark.length
    if ((!at || /\s/.test(text[at - 1])) && /^(\s|,|$|\.(\s|$))/.test(text.slice(end, end + 2))) return true
  }
  return false
}

// ---- pictures and files from this computer

const MOST_TEXT = 200_000, MOST_IMAGE = 3_700_000, WIDEST = 2000
const base64 = blob => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => fail(r.error); r.readAsDataURL(blob) })

// Turns a file into something a model can take. Big pictures are made smaller here, before anything is sent.
export async function attach(file) {
  const name = file.name || 'picture.png'
  if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
    const picture = await createImageBitmap(file).catch(() => { throw new Error(name + " isn't a picture this browser can open.") })
    let blob = file
    const by = Math.min(1, WIDEST / Math.max(picture.width, picture.height))
    if (by < 1 || file.size > MOST_IMAGE || !/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(picture.width * by)); canvas.height = Math.max(1, Math.round(picture.height * by))
      const to = canvas.getContext('2d')
      // JPEG has no see-through parts. They would turn black.
      to.fillStyle = '#fff'; to.fillRect(0, 0, canvas.width, canvas.height)
      to.drawImage(picture, 0, 0, canvas.width, canvas.height)
      blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9))
    }
    picture.close()
    if (!blob || blob.size > MOST_IMAGE) throw new Error(name + ' is too big to send.')
    return { kind: 'Image', name, media: blob.type, body: await base64(blob) }
  }
  if (file.size > MOST_TEXT) throw new Error(name + ' is too long to send whole.')
  let body
  try { body = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()) } catch {}
  if (body === undefined || body.includes('\0')) throw new Error(name + " isn't text or a picture.")
  return { kind: 'File', name, media: '', body }
}

// ---- the list over the message box

// Draws the hints and keeps track of which one is chosen. The box they help with keeps the focus.
export class Hints {
  items = []
  at = 0
  constructor(list, input, pick) { this.list = list; this.input = input; this.pick = pick }
  // With `keep`, what the person moved to stays chosen if it's still there.
  show(items, keep) {
    const was = keep && this.at ? this.items[this.at] : undefined
    this.at = Math.max(0, items.findIndex(h => h.kind === was?.kind && h.name === was.name && h.place === was.place))
    this.items = items
    this.list.hidden = !items.length
    this.input.ariaExpanded = String(items.length > 0)
    this.list.replaceChildren(...items.map((h, i) => {
      const row = document.createElement('div'), name = document.createElement('b'), about = document.createElement('span')
      row.id = 'hint-' + i
      row.role = 'option'
      row.dataset.kind = h.kind
      name.textContent = h.mark + h.name
      about.textContent = h.about ?? ''
      row.append(name, about)
      // Before the box loses the focus.
      row.onpointerdown = e => { e.preventDefault(); this.at = i; this.pick(h, true) }
      return row
    }))
    this.mark()
  }
  mark() {
    this.list.querySelectorAll('[role=option]').forEach((r, i) => { r.ariaSelected = String(i === this.at); if (i === this.at) r.scrollIntoView({ block: 'nearest' }) })
    if (this.items.length) this.input.setAttribute('aria-activedescendant', 'hint-' + this.at)
    else this.input.removeAttribute('aria-activedescendant')
  }
  // Whether the key was meant for the list.
  key(e) {
    if (!this.items.length || e.isComposing || e.metaKey || e.altKey || e.shiftKey) return false
    const by = e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n') ? 1 : e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p') ? -1 : 0
    if (by) { this.at = (this.at + by + this.items.length) % this.items.length; this.mark() }
    else if (e.key === 'Escape') this.show([])
    else if ((e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey) this.pick(this.items[this.at], e.key === 'Enter')
    else return false
    return true
  }
}
