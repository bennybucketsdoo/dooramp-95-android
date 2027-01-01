import {chromium} from 'playwright-core'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
const browser=await chromium.launch({
  executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true
})
const touch=readFileSync(new URL('../private/touch.js',import.meta.url),'utf8')
const prefs=readFileSync(new URL('../private/prefs.js',import.meta.url),'utf8')
const game=resolve(process.argv[2]||process.cwd())
const read=id=>id.startsWith('v1.6')||id.startsWith('v1.7') ?
  execFileSync('git',['-C',game,'show',id+':Play/Dooramp 95.html'],{encoding:'utf8',maxBuffer:32e6}) :
  readFileSync(new URL('../assets/games/'+id+'.html',import.meta.url),'utf8')
let seed={mute:true,effects:.3,touchSize:'large'}
try {
  for(const id of ['playtest-1','v1.0.0','v1.6.0','v1.7.0-alpha.5','v2.0.0']){
    const page=await browser.newPage({
      viewport:{width:820,height:380},hasTouch:true,isMobile:true,
      userAgent:'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36'
    })
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(8000)
    const html=read(id).replace(/<head[^>]*>/i,m=>m+'<script>window.__doorampShared=true;window.__doorampVersion="'+id+'";window.__doorampSeed='+JSON.stringify(seed)+';'+prefs+'</script>')
    await page.route('https://build.invalid/index.html',r=>r.fulfill({contentType:'text/html',body:html}))
    await page.goto('https://build.invalid/index.html')
    await page.waitForSelector('#game[data-screen]')
    if (id.startsWith('v2.')) {
      await page.waitForSelector('#touch')
      assert.equal(await page.locator('#d95-touch').count(),0)
    } else {
      await page.addScriptTag({content:touch})
      await page.evaluate(()=>{window.events=[];for(const type of ['keydown','keyup'])addEventListener(type,e=>window.events.push([type,e.code]))})
      const checkBounds=async () => {
        const {bad,sizes}=await page.evaluate(()=>{
          const canvas=document.querySelector('#game').getBoundingClientRect()
          const left=document.querySelector('.d95-left').getBoundingClientRect()
          const right=document.querySelector('.d95-right').getBoundingClientRect()
          const bad=[left,right].some(r=>r.left<-.5||r.right>innerWidth+.5||r.bottom>innerHeight+.5||r.top<-.5||
            (r.left<canvas.right&&r.right>canvas.left&&r.top<canvas.bottom&&r.bottom>canvas.top))
          return {bad,sizes:[left.toJSON(),canvas.toJSON(),right.toJSON()]}
        })
        assert.ok(!bad,JSON.stringify(sizes))
      }
      await checkBounds()
      const screen=()=>page.locator('#game').getAttribute('data-screen')
      const tap=async k=>{await page.locator('#d95-touch [data-key="'+k+'"]').tap();await page.waitForTimeout(120)}
      const first=await screen()
      for(let i=0;i<6&&await screen()!=='game';i++) await tap('Enter')
      assert.equal(await screen(),'game','Game start failed: '+await screen())
      await checkBounds()
      const stick=await page.locator('.d95-stick').boundingBox()
      const shoot=await page.locator('[data-key="7"]').boundingBox()
      const cdp=await page.context().newCDPSession(page)
      const point=(r,x,y,id)=>({x:r.x+r.width*x,y:r.y+r.height*y,id})
      const fingers=[point(stick,.9,.2,1),point(shoot,.5,.5,2)]
      for(const touchPoints of [[fingers[0]],fingers]){
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints})
      }
      await page.waitForTimeout(120)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      const events=await page.evaluate(()=>window.events)
      for (const code of ['KeyD','KeyW','KeyL']) for (const type of ['keydown','keyup']) {
        assert.ok(events.find(([t,c])=>t===type&&c===code),JSON.stringify(events))
      }
      await tap('Escape')
      await page.setViewportSize({width:380,height:820})
      await page.waitForTimeout(150)
      await checkBounds()
      console.log(id,first,'→ game →',await screen(),'multi-touch ok')
    }
    const before=await page.evaluate(()=>JSON.parse(window.__doorampExport()))
    assert.equal(before.touchSize,'large')
    await page.keyboard.press('m')
    seed=await page.evaluate(()=>JSON.parse(window.__doorampExport()))
    assert.equal(seed.touchSize,'large')
    assert.deepEqual(errors,[])
    console.log(id,'settings',seed.mute,seed.bindings?.pad.length,seed.autoBindings?.pad.length)
    await page.close()
  }
}finally{await browser.close()}
