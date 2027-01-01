import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const js = readFileSync(new URL('../private/prefs.js', import.meta.url),'utf8')
const key = 'dooramp95.settings.v1'
const ten = {
  keys:[['KeyW','KeyS','KeyA','KeyD','Space','KeyJ','KeyK','KeyL','KeyI','ShiftLeft'],
    ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Numpad0','Numpad1','Numpad2','Numpad3','Numpad5','ShiftRight']],
  mouse:[[-1,-1,-1,-1,4,1,3,0,2,-1],Array(10).fill(-1)],
  pad:[12,13,14,15,0,2,1,3,5,6]
}
const eight = {
  keys:['KeyW','KeyS','KeyA','KeyD','Space','KeyL','KeyE','KeyQ'],
  mouse:[-1,-1,-1,-1,2,0,-1,-1],
  pad:[12,13,14,15,1,3,5,0]
}
const eleven = structuredClone(ten)
eleven.keys[0].push('KeyH')
eleven.keys[1].push('Numpad4')
eleven.mouse.forEach(row=>row.push(-1))
eleven.pad.push(4)
const seed = {mute:true,music:.2,touchSize:'large',labels:['one','two','three','four','five'],away:8,
  bindings:eleven,autoBindings:eight,config:{assisted:true,assists:{catching:false}},manualSwitch:true}

function game(seed, version='v1.7.0', initial=null, shared=true) {
  const window = {__doorampShared:shared,__doorampSeed:seed,__doorampVersion:version}
  const data = new Map([['dooramp95.season.v1.0','saved'],[key,JSON.stringify(initial)]])
  const localStorage = {
    getItem:k=>data.get(k)??null, setItem:(k,v)=>data.set(k,v), removeItem:k=>data.delete(k)
  }
  runInNewContext(js,{window,localStorage})
  return {
    read:()=>JSON.parse(localStorage.getItem(key)),
    save:s=>localStorage.setItem(key,JSON.stringify(s)),
    export:()=>JSON.parse(window.__doorampExport()||'null'),
    data
  }
}
test('upgrading and switching releases preserves both control layouts',()=>{
  const older=game(seed,'v1.0.0')
  assert.deepEqual(older.read().bindings,ten)
  assert.deepEqual(older.export().bindings,eleven)
  const changed = structuredClone(ten)
  changed.keys[0][4]='KeyV'
  delete changed.mouse
  older.save({mute:false,labels:['A'],away:1,bindings:changed,config:{bricks:true,ben:2,assisted:true}})
  const saved = older.export()
  assert.equal(saved.mute,false)
  assert.equal(saved.benny,true)
  assert.equal(saved.touchSize,'large')
  assert.equal(saved.away,8)
  assert.equal(saved.manualSwitch,true)
  assert.equal(saved.bindings.keys[0][4],'KeyV')
  assert.equal(saved.bindings.keys[0][10],'KeyH')
  assert.deepEqual(saved.bindings.mouse,eleven.mouse)
  assert.deepEqual(saved.config.assists,{catching:false})
  assert.deepEqual(saved.labels,['A','two','three','four','five'])
  assert.deepEqual(saved.autoBindings,eight)
  assert.deepEqual(game(saved,'v1.9.0').read().bindings,saved.bindings)
  const current=game(saved,'v2.1.0-alpha.1')
  current.save({music:.7,autoBindings:eight})
  assert.deepEqual(current.export().bindings,saved.bindings)
  assert.equal(current.export().music,.7)
})
test('no sharing and reset do not change seasons or other keys',()=>{
  const local=game(seed,'v1.8.0',{music:.9},false)
  assert.equal(local.read().music,.9)
  assert.equal(local.export(),null)
  const reset=game(null,'v2.0.0',{music:.9})
  assert.equal(reset.read(),null)
  assert.equal(reset.export(),null)
  assert.equal(reset.data.get('dooramp95.season.v1.0'),'saved')
  assert.equal(game(undefined,'v2.0.0',{mute:true}).export().mute,true)
})
test('editing common actions in either generation transfers only the compatible slots',()=>{
  const current = structuredClone(eight)
  current.keys[1] = 'KeyH'
  current.keys[4] = 'KeyJ'
  current.pad[5] = 4
  current.mouse[6] = 1
  const old=game({autoBindings:current},'v1.8.0')
  const {bindings} = old.read()
  assert.equal(bindings.keys[0][1],'KeyH')
  assert.equal(bindings.keys[0][6],'KeyJ')
  assert.equal(bindings.keys[0][5],'KeyK')
  assert.equal(bindings.pad[7],4)
  assert.equal(bindings.mouse[0][8],1)
  assert.equal(bindings.mouse[0][5],2)
  bindings.keys[0][0]='KeyX'
  bindings.keys[1][0]='KeyC'
  old.save({bindings})
  const latest=game(old.export(),'v2.0.0')
  const options = latest.read()
  assert.equal(options.autoBindings.keys[0],'KeyX')
  options.autoBindings.keys[5]='KeyC'
  latest.save(options)
  const back=game(latest.export(),'v1.8.0').read()
  assert.equal(back.bindings.keys[0][7],'KeyC')
  assert.equal(back.bindings.keys[1][0],'KeyL')
  assert.equal(back.autoBindings.keys[7],eight.keys[7])
})
test('damaged settings, non-game fields and prototype keys are ignored',()=>{
  const s=game(undefined)
  s.save(JSON.parse('{"__proto__":{"evil":true},"mute":false,"rosters":[{}],"captains":["a","b"],"address":"x","identity":1,"ticket":"x","bindings":{"pad":[0]},"config":{"constructor":1,"mode":"classic","join":"x","quarter":-9}}'))
  assert.deepEqual(s.export(),{mute:false,config:{mode:'classic'}})
  s.data.set(key,'unfinished {')
  assert.equal(s.export(),null)
  assert.equal({}.evil,undefined)
})
