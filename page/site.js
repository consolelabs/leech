// The landing page and the docs. Neither talks to a model or a hand.
const $ = id => document.getElementById(id)
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
const el = (kind, name, words) => { const e = document.createElement(kind); if (name) e.className = name; e.textContent = words ?? ''; return e }

addEventListener('click', e => {
  const b = e.target.closest('[data-copy]')
  if (!b) return
  const say = words => { b.textContent = words; setTimeout(() => { b.textContent = 'copy' }, 1500) }
  navigator.clipboard?.writeText(b.previousElementSibling.textContent).then(() => say('copied'), () => say('select it'))
})

if ($('home')) landing()
if ($('docs')) docs()

function docs() {
  const pages = [...document.querySelectorAll('article section')], links = [...document.querySelectorAll('#toc a')]
  const show = () => {
    const at = pages.find(p => p.id === location.hash.slice(1)) ?? pages[0]
    for (const p of pages) p.hidden = p !== at
    for (const l of links) l.ariaCurrent = l.hash === '#' + at.id ? 'page' : null
    document.title = at.querySelector('h1').textContent + ' · leech docs'
  }
  for (const o of document.querySelectorAll('.origin')) o.textContent = location.origin
  onhashchange = () => { show(); scrollTo(0, 0) }
  show()
  $('find').oninput = () => {
    const words = $('find').value.trim().toLowerCase()
    links.forEach((l, i) => { l.hidden = !pages[i].textContent.toLowerCase().includes(words) })
    $('none').hidden = links.some(l => !l.hidden)
  }
}

function landing() {
  const tabs = (id, act) => {
    const all = [...$(id).children]
    all.forEach((b, i) => { b.onclick = () => { for (const other of all) other.ariaPressed = String(other === b); act(i) } })
    act(0)
  }
  const ways = [
    [location.origin + '/app', 'nothing to install.'],
    ['curl -fsSL https://leech.console.so/install | sh', 'then open a new terminal and type leech. macOS on Apple silicon, and Linux.'],
    ['Leech.dmg', 'for macOS 15 or newer, on Apple silicon. checked by Apple.'],
  ]
  tabs('itabs', i => { [$('icode').textContent, $('inext').textContent] = ways[i]; $('icopy').hidden = i === 2; $('iget').hidden = i !== 2 })
  tabs('ftabs', i => { $('face').dataset.look = i ? 'cli' : 'chat'; $('faceto').href = 'app?look=' + $('face').dataset.look })
  // From bench/README.md
  const pi = 'pi-durable, SQLite', jsonl = 'pi-durable, JSONL', results = [
    ['KiB', 'memory each agent adds, with 1,000 open in one program and a turn each. leech runs one chat today: this is its library.', ['leech', 12], ['fx', 84], ['nanocode', 94], [pi, 129]],
    ['MB', 'the terminal program for a Mac. fx and nanocode do much more. pi-durable is a library.', ['leech', 1.5], ['fx', 7.9], ['nanocode', 41.3]],
    ['ms', '250 turns, native. a second set of runs opened in 12 to 14 ms. fx shortened its chat on the way.', ['leech', 7.5], ['nanocode', 21], [pi, 43], [jsonl, 80], ['fx', 397]],
    ['ms', 'in a 250-turn chat, native, with saving. fx shortened its chat on the way.', ['nanocode', 6.2], ['leech', 16], [pi, 72], [jsonl, 156], ['fx', 189]],
  ]
  tabs('btabs', i => {
    const [unit, about, ...bars] = results[i]
    $('about-bars').textContent = about + ' Apple M1 Pro. shorter is better.'
    $('bars').replaceChildren(...bars.map(([name, amount]) => {
      const row = el('div', name === 'leech' ? 'bar me' : 'bar'), bar = el('i')
      bar.style.width = amount / bars.at(-1)[1] * 100 + '%'
      row.append(el('span', '', name), bar, el('b', '', amount + ' ' + unit))
      return row
    }))
  })

  // It asks before it bites
  const bite = $('bite'), acts = bite.querySelector('.acts'), first = [...acts.children]
  const settle = (said, name, done) => {
    bite.className = name
    bite.querySelector('em').textContent = said
    bite.querySelector('.out').hidden = !done
  }
  const again = el('button', 'btn no', 'Ask me again')
  bite.querySelector('.yes').onclick = () => { settle('done', 'tool', true); acts.replaceChildren(again) }
  bite.querySelector('.no').onclick = () => { settle('you said no', 'tool', false); acts.replaceChildren(again) }
  again.onclick = () => { settle('waiting for you', 'tool wait', false); acts.replaceChildren(...first) }

  // It doesn't die: a command of 12 steps that goes on whatever happens to the tab.
  let began = performance.now() - 3000, kills = [], dead = false, drawn = ''
  const steps = () => Math.max(0, Math.min(12, Math.floor(((performance.now() - began) / 1000 - 1) / .8)))
  const demo = () => {
    if (dead) return
    const passed = (performance.now() - began) / 1000, n = steps(), over = passed > 11.5
    if (passed > 18) { began = performance.now(); kills = [] }
    const now = [n, over, kills].join()
    if (now === drawn) return
    drawn = now
    const tool = el('div', 'tool'), out = el('pre', 'out')
    for (let i = 1; i <= n; i++) { if (kills.includes(i)) out.append(el('span', 'hot', 'tab killed here. the command kept going.\n')); out.append('ok ' + i + ' of 12\n') }
    tool.append(el('pre', 'sh', 'node test/all.mjs'), out)
    if (n < 12) tool.append(el('pre', 'out cur', 'running '))
    $('demo').replaceChildren(el('div', 'user', 'run the tests'), tool)
    if (over) $('demo').append(el('div', 'text', 'All 12 pass.' + (kills.length ? ' You killed me ' + (kills.length === 1 ? 'once' : kills.length + ' times') + '.' : '')))
    const view = $('demo').closest('.in')
    view.scrollTop = view.scrollHeight
  }
  $('kill').onclick = () => {
    if (dead) return
    const n = steps()
    kills.push(n < 12 ? n + 1 : 0)
    $('deadt').textContent = n < 12 ? 'the command is still running' : 'the chat is already saved'
    $('dead').hidden = false
    dead = true
    setTimeout(() => { $('dead').hidden = true; dead = false; demo() }, 1700)
  }
  demo()
  setInterval(demo, 200)
  mouth()
}

// The mouth is drawn small, then dithered to three colors.
function mouth() {
  const W=300,cv=$('maw'),cx=cv.getContext('2d'),im=cx.createImageData(W,W),B=[0,32,8,40,2,34,10,42,48,16,56,24,50,18,58,26,12,44,4,36,14,46,6,38,60,28,52,20,62,30,54,22,3,35,11,43,1,33,9,41,51,19,59,27,49,17,57,25,15,47,7,39,13,45,5,37,63,31,55,23,61,29,53,21];
  const body=new Float32Array(W*W),X=158,Y=128,R=104;
  for(let i=0;i<=420;i++){const t=i/420,bx=(1-t)**2*250+2*(1-t)*t*330+t*t*X,by=(1-t)**2*330+2*(1-t)*t*215+t*t*Y,r=34+62*t,seg=(t*24)%1,ring=seg<.2?.35:.75+.25*Math.sin(seg*Math.PI);
   for(let y=Math.max(0,by-r|0);y<Math.min(W,by+r);y++)for(let x=Math.max(0,bx-r|0);x<Math.min(W,bx+r);x++){const dx=(x-bx)/r,dy=(y-by)/r,d=dx*dx+dy*dy;if(d<1)body[y*W+x]=Math.max(.05,(.62*Math.sqrt(1-d)-.3*dx-.42*dy+.1)*ring*1.05)}}
  let mx=0,my=0,open=0,want=0;
  const maw=time=>{const br=calm?0:Math.sin(time/900)*.5+.5;open+=(want-open)*.18;const d=im.data,ox=X+mx*5,oy=Y+my*5;
   for(let y=0;y<W;y++)for(let x=0;x<W;x++){const i=y*W+x,dx=x-X,dy=y-Y,a=Math.atan2(dy,dx),r0=Math.hypot(dx,dy)/(R*(1+.025*Math.sin(a*5+1)+.012*br));let v=body[i],bone=0;
    if(r0<1){const lx=Math.cos(a),ly=Math.sin(a);
     if(r0>.76){const u=(r0-.88)/.12,n=Math.sqrt(Math.max(0,1-u*u));v=(.5*n-(lx*.5+ly*.75)*u*.62+.12)*(.8+.2*Math.sin(a*44+r0*9))}
     else{const q=Math.hypot(x-ox,y-oy)/R,a2=Math.atan2(y-oy,x-ox);v=Math.max(0,(q-.12)*.5)*(.7+.3*Math.sin(a2*30))+.02;
      const rings=[[.33,.13,13,.4],[.54,.17,17,0],[.77,.21,21,.5]];
      for(const[o,h,n,ph]of rings){const e=o-.03*br+.05*open,p=(a2/6.2832*n+ph+10)%1-.5,len=h*(1.1-.25*open+.15*br)*(1-Math.abs(p)*2.5),s=q-(e-len);if(len>0&&s>0&&q<e){bone=1;v=.42+.62*(s/h)*(p<0?1:.55)-(q>e-.03?.3:0)}else if(q>=e&&q<e+.035&&!bone)v*=.35}}}
    const o=i*4,lit=v*64>B[(y&7)*8+(x&7)]+.5;
    if(bone){d[o]=lit?237:120;d[o+1]=lit?236:16;d[o+2]=lit?231:32}else{d[o]=lit?220:r0<1?22:10;d[o+1]=lit?31:r0<1?6:10;d[o+2]=lit?58:r0<1?9:10}
    d[o+3]=lit||bone||r0<1||body[i]?255:0}
   cx.putImageData(im,0,0);cx.fillStyle='#dc1f3a';
   for(let k=0;k<6;k++){const px=78+k*31+(k*k*7)%13,top=Y+Math.sqrt(Math.max(0,R*R-(px-X)**2))-5,per=3600+k*730,p=calm?.4:((time+k*1700)%per)/per,l=p<.6?p*46:0;cx.fillRect(px|0,top,3,l);if(p<.6)cx.fillRect((px|0)-1,top+l-3,5,5);else{const f=(p-.6)/.4;cx.fillRect(px|0,top,3,28*(1-f)*(1-f));cx.fillRect((px|0)-1,top+28+f*f*150,5,6)}}};
  cv.onpointermove=e=>{const b=cv.getBoundingClientRect();mx=(e.clientX-b.x)/b.width*2-1;my=(e.clientY-b.y)/b.height*2-1;want=1};cv.onpointerleave=()=>{mx=my=want=0};
  let seen=true,lastm=0;new IntersectionObserver(e=>seen=e[0].isIntersecting).observe(cv);
  maw(0);const loop=t=>{if(seen&&t-lastm>75){lastm=t;maw(t)}requestAnimationFrame(loop)};if(!calm)requestAnimationFrame(loop);
}
