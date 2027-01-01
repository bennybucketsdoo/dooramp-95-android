// Compatibility controls for versions from before the native touch panel.
;(function () {
  'use strict'
  function mount() {
    const canvas = document.getElementById('game')
    if (!canvas || document.getElementById('touch') || document.getElementById('d95-touch')) return
    const panel = document.createElement('div')
    panel.id = 'd95-touch'
    panel.innerHTML = [
      '<div class="d95-side d95-left">',
      '<button data-key="Escape">BACK</button>',
      '<div class="d95-stick" role="group" aria-label="Move"><span>▲</span><span>◀</span><span>▶</span><span>▼</span><b></b></div>',
      '<button data-key="9" class="d95-game">SHIFT</button>',
      '<button data-key="Tab" class="d95-menu">NEXT</button></div>',
      '<div class="d95-side d95-right">',
      '<button data-key="Enter" class="d95-wide">SELECT</button>',
      '<button data-key="5" class="d95-game">TOSS</button>',
      '<button data-key="4" class="d95-game">JUMP</button>',
      '<button data-key="6" class="d95-game">PASS</button>',
      '<button data-key="8" class="d95-game">KICK</button>',
      '<button data-key="7" class="d95-game d95-wide d95-gold">SHOOT</button>',
      '<button data-key="KeyE" class="d95-menu d95-wide">EXTRA</button>',
      '<button data-key="KeyQ" class="d95-menu d95-wide">PREV</button>',
      '<button data-key="KeyP" class="d95-menu d95-wide d95-gold">START</button>',
      '</div>'
    ].join('')
    const style = document.createElement('style')
    style.textContent = [
      '#game{position:fixed!important;left:var(--d95-x)!important;top:var(--d95-y)!important;width:var(--d95-w)!important;height:var(--d95-h)!important}',
      '#d95-touch{position:fixed;z-index:90;inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);pointer-events:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}',
      '.d95-side{position:absolute;top:var(--top);height:var(--depth);width:var(--rail);display:grid;gap:var(--gap);pointer-events:auto;touch-action:none;box-sizing:border-box}',
      '.d95-left{left:var(--edge);grid-template-rows:1fr var(--rail) 1fr}',
      '.d95-right{right:var(--edge);grid-template:repeat(4,1fr)/repeat(2,1fr)}',
      '#d95-touch button,.d95-stick{box-sizing:border-box;touch-action:none;min-width:0;min-height:0;outline:none;user-select:none;-webkit-tap-highlight-color:transparent;border:1px solid #638ed0;border-radius:8px;color:#fff;font:900 var(--text)/1 system-ui;letter-spacing:.025em;background:linear-gradient(#244b85e8,#0c264fe8);box-shadow:inset 0 -3px #04132a90;padding:1px}',
      '#d95-touch .d95-wide{grid-column:1/-1}',
      '#d95-touch .d95-gold{background:linear-gradient(#ffdd68,#ffab10);color:#171d30}',
      '#d95-touch .d95-down{background:#fff;color:#04132a;box-shadow:none}',
      '#d95-touch.active .d95-menu,#d95-touch:not(.active) .d95-game{display:none}',
      '.d95-stick{position:relative;border-radius:50%;background:radial-gradient(#051632,#1c3f73);font-size:calc(var(--rail) * .13);color:#96bbf6}',
      '.d95-stick span,.d95-stick b{position:absolute;pointer-events:none;transform:translate(-50%,-50%);top:50%;left:50%}',
      '.d95-stick span:nth-child(1){top:12%}.d95-stick span:nth-child(2){left:12%}.d95-stick span:nth-child(3){left:88%}.d95-stick span:nth-child(4){top:88%}',
      '.d95-stick b{width:43%;height:43%;border-radius:50%;border:2px solid #7599d0;background:linear-gradient(#4672ad,#1a396a);box-shadow:0 3px 8px #0009}',
      '.d95-stick.held b{border-color:#ffd044;background:linear-gradient(#ffe8a0,#ffaa0b)}'
    ].join('\n')
    document.head.appendChild(style)
    document.body.appendChild(panel)
    const stick = panel.querySelector('.d95-stick')
    const knob = stick.querySelector('b')
    const defaultKeys = ['KeyW','KeyS','KeyA','KeyD','Space','KeyJ','KeyK','KeyL','KeyI','ShiftLeft']
    let keys = defaultKeys
    const pointers = new Map()
    const held = new Set()
    const inGame = () => canvas.dataset.screen === 'game'
    const dispatch = (code,down) => {
      const key = code === 'Space' ? ' ' : code.startsWith('Key') ? code.slice(3).toLowerCase() : code
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup',{code,key,bubbles:true,cancelable:true}))
    }
    function update() {
      const target = new Set()
      for (const press of pointers.values()) for (const code of press.keys) target.add(code)
      for (const code of held) if (!target.has(code)) { held.delete(code); dispatch(code,false) }
      for (const code of target) if (!held.has(code)) { held.add(code); dispatch(code,true) }
    }
    function release(id) {
      const press = pointers.get(id)
      if (!press) return
      pointers.delete(id)
      if (press.node===stick) {
        knob.style.top=knob.style.left='50%'
        stick.classList.remove('held')
      } else press.node.classList.remove('d95-down')
      update()
    }
    function cancel() { for(const id of [...pointers.keys()]) release(id) }
    function screen() {
      cancel()
      panel.classList.toggle('active',inGame())
      panel.querySelector('[data-key="Escape"]').textContent = inGame() ? 'PAUSE' : 'BACK'
      try {
        const row = JSON.parse(localStorage.getItem('dooramp95.settings.v1') || '{}').bindings?.keys?.[0]
        if (Array.isArray(row) && row.length===10 && row.every(k=>typeof k==='string')) keys=row
      } catch (_) {}
    }
    function move(event) {
      const press = pointers.get(event.pointerId)
      if (!press || press.node!==stick) return
      const r = stick.getBoundingClientRect()
      const x = (event.clientX-r.left)/r.width*2-1
      const y = (event.clientY-r.top)/r.height*2-1
      const length = Math.hypot(x,y)
      knob.style.left = 50+x/Math.max(1,length)*27+'%'
      knob.style.top = 50+y/Math.max(1,length)*27+'%'
      const col = inGame() ? keys : ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
      const next = []
      if (length>.22) {
        const h = Math.abs(x),v = Math.abs(y)
        if (inGame() ? h>v*.414 : h>v) next.push(col[x>0?3:2])
        if (inGame() ? v>h*.414 : v>=h) next.push(col[y>0?1:0])
      }
      press.keys = next
      update()
    }
    panel.addEventListener('pointerdown',event=>{
      const node=event.target.closest('button,.d95-stick')
      if (!node || [...pointers.values()].some(p=>p.node===node)) return
      event.preventDefault()
      node.setPointerCapture(event.pointerId)
      const k=node.dataset.key
      const code=Number.isInteger(Number(k))?keys[Number(k)]:k
      pointers.set(event.pointerId,{node,keys:node===stick?[]:[code]})
      if (node===stick) { stick.classList.add('held'); move(event) }
      else { node.classList.add('d95-down'); update() }
    })
    panel.addEventListener('pointermove',move)
    for (const name of ['pointerup','pointercancel','lostpointercapture']) panel.addEventListener(name,e=>release(e.pointerId))
    panel.addEventListener('contextmenu',e=>e.preventDefault())
    window.addEventListener('blur',cancel)
    document.addEventListener('visibilitychange',cancel)
    function layout() {
      cancel()
      const rect = panel.getBoundingClientRect()
      const w=rect.width,h=rect.height
      if (!w || !h) return
      const stacked=w<=h
      const gap=Math.max(3,Math.min(8,Math.round(Math.min(w,h)*.015)))
      const width=Math.floor(stacked ? Math.min(w,h*.74) : Math.min(h*4/3,w-Math.min(360,Math.max(w*.32,Math.min(215,w*.43)))))
      const height=Math.floor(width*.75)
      const space=stacked?h-height:h
      const room=stacked?w/2:(w-width)/2
      const depth=Math.floor(Math.min(340,space-gap*2))
      const rail=Math.floor(Math.min(room-gap*2,180,depth*.53))
      const top=(stacked?height:0)+(space-depth)/2
      const edge=(room-rail)/2
      const text=Math.floor(Math.max(8,Math.min(16,rail*.115)))
      for (const [k,v] of Object.entries({depth,rail,gap,top,edge,text})) panel.style.setProperty('--'+k,v+'px')
      for (const [k,v] of Object.entries({x:rect.left+(w-width)/2,y:rect.top+(stacked?0:(h-height)/2),w:width,h:height})) {
        canvas.style.setProperty('--d95-'+k,v+'px')
      }
    }
    new MutationObserver(screen).observe(canvas,{attributes:true,attributeFilter:['data-screen']})
    window.addEventListener('resize',layout)
    screen()
    layout()
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true})
  else mount()
})()
