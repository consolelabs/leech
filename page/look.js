// The two looks of the app, and its two sides. This runs before anything is drawn, so the page doesn't flash.
{
  const show = look => {
    // Keeps what's at the top of the view there, or stays at the end.
    const view = document.getElementById('scroll'), end = view.scrollTop + view.clientHeight > view.scrollHeight - 80
    const from = view.getBoundingClientRect().top, first = [...document.getElementById('log').children].find(e => e.getBoundingClientRect().bottom > from), was = first?.getBoundingClientRect().top
    document.body.dataset.look = look
    if (end) view.scrollTop = view.scrollHeight
    else if (first) view.scrollTop += first.getBoundingClientRect().top - was
    for (const b of document.querySelectorAll('#look button')) b.ariaPressed = String(b.dataset.to === look)
  }
  // Where there's room, the sides are part of the page and stay as they were left. Elsewhere they open over it.
  const roomy = side => document.body.dataset.look === 'chat' && matchMedia(side === 'menu' ? '(min-width:861px)' : '(min-width:1181px)').matches
  // The window can change size before the buttons are there. This runs again once they are.
  const told = () => { if (document.readyState === 'loading') return; for (const side of ['menu', 'panel']) document.getElementById(side === 'menu' ? 'menu' : 'details').ariaExpanded = String(roomy(side) ? !document.body.classList.contains('no-' + side) : document.body.classList.contains(side)) }
  const open = (side, on) => { document.body.classList.toggle(side, on); told() }
  const toggle = side => {
    if (!roomy(side)) return open(side, !document.body.classList.contains(side))
    localStorage['no-' + side] = document.body.classList.toggle('no-' + side) ? '1' : ''
    told()
  }
  const menu = on => { if (roomy('menu')) { document.body.classList.remove('no-menu'); localStorage['no-menu'] = '' } else open('menu', on) }
  const panel = () => { if (roomy('panel')) { document.body.classList.remove('no-panel'); localStorage['no-panel'] = '' } else open('panel', true) }
  const shut = () => { open('menu', false); open('panel', false) }
  const asked = new URLSearchParams(location.search).get('look')
  if (asked) { localStorage.look = asked; history.replaceState(null, '', location.pathname + location.hash) }
  const look = localStorage.look === 'cli' ? 'cli' : 'chat'
  document.body.dataset.look = look
  for (const side of ['menu', 'panel']) document.body.classList.toggle('no-' + side, localStorage['no-' + side] === '1')
  addEventListener('DOMContentLoaded', () => { show(look); told() })
  addEventListener('resize', told)
  addEventListener('click', e => {
    const to = e.target.closest('#look button')
    if (to) { localStorage.look = to.dataset.to; show(to.dataset.to); shut() }
    if (e.target.closest('#menu')) { open('panel', false); toggle('menu') }
    else if (e.target.closest('#details')) { open('menu', false); toggle('panel') }
    else if (!e.target.closest('#side,#panel,dialog')) shut()
  })
  addEventListener('keydown', e => { if (e.key === 'Escape') shut() })
  // For commands typed in the app.
  self.leechLook = { show: to => { localStorage.look = to; show(to) }, menu, panel }
}
