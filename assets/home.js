'use strict'
;(()=>{
  const $=id=>document.getElementById(id)
  const label=(id,s)=>{const node=$(id);if(node.textContent!==s)node.textContent=s}
  const set=(id,fn)=>$(id).onclick=fn
  let state,visible=[],selected,latest,detailId='',panel='',previous='',origin='',filter='all'
  let timer=0,signature='',lastCover='',scroll=0
  const fallback='art/fallback.webp'
  const formatter=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
  const date=v=>v.date&&Number.isFinite(Date.parse(v.date))?formatter.format(new Date(v.date)):''
  const size=v=>v.size>0?(v.size/1e6).toFixed(1)+' MB':''
  const info=v=>[date(v),size(v)].filter(Boolean).join('  ·  ')
  const channel=v=>v.channel==='experimental'?'Test':v.channel
  const semver=v=>/^v?(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.(\d+))?/i.exec(v.id)
  function version(v){
    const m=semver(v)
    return m?[+m[1],+m[2],+m[3],['alpha','beta','rc','stable'].indexOf(m[4]||'stable'),Number(m[5]||0)]:[0]
  }
  function newest(a,b){
    const x=version(a),y=version(b)
    for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i]
    return b.id.localeCompare(a.id,'en',{numeric:true})
  }
  function notify(s){
    clearTimeout(timer)
    label('message',s)
    $('message').hidden=!s
    if(s)timer=setTimeout(()=>{$('message').hidden=true},3200)
  }
  function command(action,id=''){
    window.Dooramp.command(action,String(id))
  }
  function noteText(v){
    const lines=String(v.changelog||'').trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
    if(/^dooramp\b/i.test(lines[0]))lines.shift()
    return lines
  }
  function fitSummary(){
    const text=$('summary')
    if(!text.offsetWidth)return
    const {lineHeight}=getComputedStyle(text)
    const available=text.parentNode.getBoundingClientRect().bottom-text.getBoundingClientRect().top
    text.style.webkitLineClamp=String(Math.max(1,Math.floor(available/parseFloat(lineHeight))))
    text.style.visibility=available<parseFloat(lineHeight)?'hidden':'visible'
  }
  if('ResizeObserver' in window){
    const observer=new ResizeObserver(fitSummary)
    observer.observe($('summary').parentNode)
    observer.observe($('headline'))
  }
  function home(){
    const url=selected?.cover||fallback
    if(lastCover!==url){
      lastCover=url
      try{
        const u=new URL(url,location.href)
        $('cover').src=u.origin===location.origin?u.href:fallback
      }catch{$('cover').src=fallback}
    }
    $('play').disabled=!selected||state.installing
    label('picked',selected?.id||'Choose a version')
    label('channel',selected?channel(selected):'')
    $('pick').classList.toggle('long',(selected?.id.length||0)>10)
    $('pick').setAttribute('aria-label','Choose game version'+(selected?', '+selected.id:''))
    $('badge').hidden=!state.update
    $('notes').disabled=!latest
    label('date',latest?date(latest):'')
    label('latest',latest?.id||'Your library')
    const lines=latest?noteText(latest):[]
    const title=lines.length>1&&lines[0].length<55&&!lines[0].startsWith('•')?lines.shift():''
    label('headline',title||(latest?(latest.installed?'Ready to play':'New game available'):'Browse versions'))
    label('summary',lines.map(s=>s.replace(/^[•*-]\s*/,'')).join(' ')||(latest?'Open release notes for details.':'Install a game to play offline.'))
    requestAnimationFrame(fitSummary)
    $('ready').classList.toggle('offline',!!selected&&!state.downloading&&!state.update)
    label('ready',state.updating?'Updating launcher…':state.downloading?'Saving '+state.downloading:state.update?'Launcher update available':selected?'Ready offline':'Choose a game')
    label('count',state.versions.filter(v=>v.installed).length+' installed')
  }
  $('cover').onerror=()=>{
    if($('cover').getAttribute('src')!==fallback)$('cover').src=fallback
  }
  function options(){
    for(const key of ['dev','auto','shared','appAuto'])$(key).checked=!!state[key]
    label('status',state.status||(state.checking?'Checking for updates…':'Check GitHub for new game and launcher versions.'))
    $('check').disabled=!!(state.checking||state.downloading)
    label('check',state.downloading?'Downloading…':state.checking?'Checking…':'Check now')
    label('appVersion','Dooramp ’95 Launcher  '+state.appVersion+'   /   Android')
    $('update').hidden=!state.update
    $('update').disabled=!!(state.checking||state.downloading)
    if(state.update)label('update',state.updating?'Updating launcher…':'Install launcher '+state.update)
  }
  function place(node,tag,content,style=''){
    const item=document.createElement(tag)
    item.className=style
    item.textContent=content
    node.appendChild(item)
    return item
  }
  function list(){
    const all=filter==='all'
    $('all').setAttribute('aria-pressed',String(all))
    $('installed').setAttribute('aria-pressed',String(!all))
    label('all','All builds ('+visible.length+')')
    label('installed','Installed ('+visible.filter(v=>v.installed).length+')')
    const items=visible.filter(v=>all||v.installed)
    const key=JSON.stringify([filter,selected?.id,state.downloading,items.map(v=>[v.id,v.installed])])
    if(key===signature)return
    signature=key
    const host=$('list'),position=host.scrollTop,focus=document.activeElement?.dataset.id
    host.replaceChildren()
    for(const v of items){
      const b=place(host,'button','')
      b.dataset.id=v.id
      const current=v.id===selected?.id
      b.setAttribute('aria-current',String(current))
      place(b,'strong',v.id)
      place(b,'small',[channel(v)?.toUpperCase(),date(v)].filter(Boolean).join('  ·  '))
      place(b,'span',current?'Selected':v.installed?'Installed':state.downloading===v.id?'Saving…':size(v)||'Get','state'+(v.installed?' local':''))
      place(b,'span','','arrow')
      b.onclick=()=>{if(!all&&v.installed)select(v);else openDetail(v)}
      if(focus===v.id)b.focus({preventScroll:true})
    }
    if(!items.length)place(host,'p',all?'No builds match your settings. Enable development builds or check for updates.':'No games installed. Use All builds to find a game.')
    host.scrollTop=position
  }
  function detail(){
    const v=state.versions.find(v=>v.id===detailId)
    if(!v)return window.goBack()
    label('current',v.id)
    label('kind',channel(v))
    label('meta',[info(v),v.installed?'Installed':'Available to download'].filter(Boolean).join('  ·  '))
    label('changes',noteText(v).join('\n\n')||'No release notes were included with this version.')
    const old=newest(v,{id:'v1.7.0-beta.1'})>0
    $('inputHint').hidden=!old
    if(old)label('inputHint','This build uses an on-screen gamepad provided by the launcher.')
    $('choose').hidden=!v.installed
    $('manage').className=v.installed?'bevel':'gold'
    $('manage').disabled=!!(state.downloading||(!v.installed&&state.checking))
    label('manage',v.installed?'Remove':state.downloading===v.id?'Downloading…':state.checking?'Checking…':'Download game')
    $('progress').hidden=!state.status
    label('progress',state.status||'')
    set('manage',()=>command(v.installed?'remove':'install',v.id))
    set('choose',()=>select(v))
  }
  function select(v){
    command('select',v.id)
    show('')
  }
  function show(which){
    if(!panel&&which)origin=document.activeElement.id
    panel=which
    $('message').hidden=true
    $('home').hidden=!!panel
    $('panel').hidden=!panel
    if(!panel){
      $(origin)?.focus({preventScroll:true})
      return
    }
    for(const id of ['options','library','detail'])$(id).hidden=id!==panel
    label('heading',{options:'Settings',library:'Versions',detail:'Release notes'}[panel])
    label('back',panel==='detail'&&previous==='library'?'‹':'×')
    $('heading').focus({preventScroll:true})
    if(panel==='options'){$('options').scrollTop=0;options()}
    if(panel==='library'){list();$('list').scrollTop=scroll}
    if(panel==='detail'){$('changes').parentNode.scrollTop=0;detail()}
  }
  function openDetail(v){
    if(!v)return
    previous=panel
    if(panel==='library')scroll=$('list').scrollTop
    detailId=v.id
    show('detail')
  }
  function openList(which){
    filter=which
    scroll=0
    show('library')
    if(which==='installed')$('list').querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest'})
  }
  window.goBack=()=>{
    if(!panel)return false
    show(panel==='detail'?previous:'')
    return true
  }
  window.refresh=()=>{
    const before=state
    try{state=JSON.parse(window.Dooramp.state())}catch{return}
    visible=state.versions.filter(v=>state.dev||v.channel==='stable').sort(newest)
    selected=visible.find(v=>v.installed&&v.id===state.selected)||visible.find(v=>v.installed)
    latest=visible[0]
    home()
    if(panel==='library')list()
    if(panel==='detail')detail()
    if(panel==='options')options()
    if(before?.downloading&&!state.downloading&&state.status&&panel!=='detail')notify(state.status)
  }
  set('pick',()=>openList(selected?'installed':'all'))
  set('versions',()=>openList('all'))
  set('count',()=>openList('installed'))
  set('play',()=>{if(selected)command('play',selected.id)})
  set('settings',()=>show('options'))
  set('notes',()=>openDetail(latest))
  set('back',window.goBack)
  for(const key of ['all','installed'])set(key,()=>openList(key))
  for(const key of ['dev','auto','shared','appAuto'])$(key).onchange=()=>command(key,$(key).checked)
  for(const key of ['check','reset','update'])set(key,()=>command(key))

  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){if(window.goBack())e.preventDefault();return}
    if(!e.key.startsWith('Arrow'))return
    if(document.activeElement===$('changes')&&['ArrowUp','ArrowDown'].includes(e.key))return
    const buttons=Array.from((panel?$('panel'):$('home')).querySelectorAll('button:enabled,input:enabled,#changes')).filter(n=>n.offsetWidth)
    if(!buttons.length)return
    e.preventDefault()
    const i=buttons.indexOf(document.activeElement),step=['ArrowUp','ArrowLeft'].includes(e.key)?-1:1
    buttons[i<0?0:(i+step+buttons.length)%buttons.length].focus()
  })
  window.refresh()
})()
