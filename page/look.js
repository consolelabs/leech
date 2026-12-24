// The two looks of the app, and its menu. This runs before anything is drawn, so the page doesn't flash.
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
  const menu = open => { document.body.classList.toggle('menu', open); document.getElementById('menu').ariaExpanded = String(open) }
  const asked = new URLSearchParams(location.search).get('look')
  if (asked) { localStorage.look = asked; history.replaceState(null, '', location.pathname + location.hash) }
  const look = localStorage.look === 'cli' ? 'cli' : 'chat'
  document.body.dataset.look = look
  addEventListener('DOMContentLoaded', () => show(look))
  addEventListener('click', e => {
    const to = e.target.closest('#look button')
    if (to) { localStorage.look = to.dataset.to; show(to.dataset.to); menu(false) }
    if (e.target.closest('#menu')) menu(!document.body.classList.contains('menu'))
    else if (!e.target.closest('#side')) menu(false)
  })
  addEventListener('keydown', e => { if (e.key === 'Escape') menu(false) })
  // For commands typed in the app.
  self.leechLook = { show: to => { localStorage.look = to; show(to) }, menu }
}
