// This runs in the game's own isolated origin before any game scripts.
// Exchange only menu settings. Franchise saves, tutorials, room credentials
// and identity data are never read or exported.
;(function () {
  'use strict'
  const key = 'dooramp95.settings.v1'
  const shared = window.__doorampShared === true
  const seed = window.__doorampSeed
  const version = String(window.__doorampVersion || '')
  delete window.__doorampSeed
  const early = /^(playtest-|v?1\.(?:[0-8]\.|9\.0-(?:alpha\.|beta\.1(?:$|[.-]))))/i.test(version)
  const limit = 65536
  const isObject = x => x != null && typeof x === 'object' && !Array.isArray(x)
  const int = (x, min, max) => Number.isInteger(x) && x >= min && x <= max
  const fields = (from, to, names, accepts) => {
    for (const k of names) if (Object.prototype.hasOwnProperty.call(from, k) && accepts(from[k])) to[k] = from[k]
  }
  const flag = x => typeof x === 'boolean'
  const unique = a => new Set(a).size === a.length

  function layout(b, name) {
    if (!isObject(b) || !Array.isArray(b.pad) || !Array.isArray(b.keys)) return
    const n = b.pad.length
    const split = Array.isArray(b.keys[0])
    const sizes = {bindings:[10,11], simpleBindings:[9], deviceBindings:[9], autoBindings:[8]}
    if (!sizes[name].includes(n) || !b.pad.every(v => int(v,0,255)) || !unique(b.pad)) return
    const check = (values, valid) => {
      const rows = split ? values : [values]
      return Array.isArray(rows) && rows.length === (split ? 2 : 1) &&
        rows.every(a => Array.isArray(a) && a.length === n && a.every(valid)) &&
        unique(rows.flat().filter(v => v !== -1))
    }
    if (split !== (name === 'bindings' || name === 'simpleBindings') ||
        !check(b.keys, v => typeof v === 'string' && /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(v))) return
    const out = {keys:b.keys, pad:b.pad}
    if (check(b.mouse, v => int(v,-1,4))) out.mouse = b.mouse
    return out
  }

  function clean(s) {
    const out = {}
    if (!isObject(s)) return out
    fields(s,out,['training','mute','meter','nameplates','broadcast','highlights','landing','ndlNews','manualSwitch','benny'],flag)
    fields(s,out,['music','effects','ambience'],v => Number.isFinite(v) && v >= 0 && v <= 1)
    fields(s,out,['home','away'],v => int(v,0,127))
    fields(s,out,['lineupVersion'],v => int(v,1,32))
    fields(s,out,['touchSize'],v => ['small','medium','large'].includes(v))
    fields(s,out,['court'],v => typeof v === 'string' && /^[a-z][a-z0-9_-]{0,39}$/i.test(v))
    if (Array.isArray(s.labels)) out.labels = s.labels.slice(0,128).map(v => typeof v === 'string' ? v.slice(0,18) : '')
    for (const name of ['lineups','tactics']) {
      const rows = s[name]
      if (!Array.isArray(rows) || rows.length !== 2 || !rows.every(a => Array.isArray(a) && a.length <= 128)) continue
      const valid = name === 'lineups'
        ? v => Array.isArray(v) && v.length === 2 && v.every(i => int(i,0,127)) && v[0] !== v[1]
        : v => ['balanced','pressure','passing','attack','alley'].includes(v)
      if (rows.every(a => a.every(valid))) out[name] = rows
    }
    if (Array.isArray(s.benBench) && s.benBench.length === 2 && s.benBench.every(isObject)) {
      out.benBench = s.benBench.map(row => {
        const map = {}
        for (const i of Object.keys(row)) if (/^\d{1,3}$/.test(i) && int(row[i],0,1)) map[i] = row[i]
        return map
      })
    }
    if (isObject(s.config)) {
      const c = {}, src = s.config
      fields(src,c,['mode'],v => v === 'classic' || v === 'league')
      fields(src,c,['difficulty'],v => ['pro','rookie','allstar'].includes(v))
      fields(src,c,['quarter','overtime','buffer'],v => int(v,5,600))
      fields(src,c,['assisted','bricks'],flag)
      fields(src,c,['ben'],v => v === 0 || v === 2 || v === null)
      if (isObject(src.assists)) {
        c.assists = {}
        fields(src.assists,c.assists,['shooting','bobbling','catching','pop','kicking','spens'],flag)
      }
      if (out.benny === undefined && c.ben !== undefined) out.benny = c.ben != null
      if (out.benny !== undefined) c.ben = out.benny ? (c.ben === 2 ? 2 : 0) : null
      if (Object.keys(c).length) out.config = c
    }
    for (const name of ['bindings','simpleBindings','deviceBindings','autoBindings']) {
      const b = layout(s[name],name)
      if (b) out[name] = b
    }
    return out
  }

  function read() {
    const text = localStorage.getItem(key)
    return text && text.length <= limit ? clean(JSON.parse(text)) : {}
  }
  const clone = value => JSON.parse(JSON.stringify(value))
  // The first seven actions in v2 also exist in v1, at different indices.
  // Keep each generation's defaults for actions the player hasn't remapped.
  const sharedColumns = [0,1,2,3,6,7,8]
  const classic = {
    keys:[['KeyW','KeyS','KeyA','KeyD','Space','KeyJ','KeyK','KeyL','KeyI','ShiftLeft'],
      ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Numpad0','Numpad1','Numpad2','Numpad3','Numpad5','ShiftRight']],
    mouse:[[-1,-1,-1,-1,4,1,3,0,2,-1],Array(10).fill(-1)],
    pad:[12,13,14,15,0,2,1,3,5,6]
  }
  const modern = {
    keys:['KeyW','KeyS','KeyA','KeyD','Space','KeyL','KeyE','KeyQ'],
    mouse:[-1,-1,-1,-1,2,0,-1,-1],
    pad:[12,13,14,15,1,3,5,0]
  }
  function translate(destination, before, after, toClassic) {
    const result = clone(destination)
    for (const name of ['keys','mouse','pad']) {
      const row = b => Array.isArray(b[name]?.[0]) ? b[name][0] : b[name]
      const old = row(before), updated = row(after)
      if (!updated || !old) continue
      if (!result[name]) result[name] = toClassic ? [Array(result.pad.length).fill(-1),Array(result.pad.length).fill(-1)] : Array(result.pad.length).fill(-1)
      const entries = row(result)
      sharedColumns.forEach((column,i)=>{
        const src = toClassic ? i : column, dst = toClassic ? column : i
        const value = updated[src]
        if (value === old[src] || value === entries[dst]) return
        // A key or button can only occupy one slot. Swap rather than
        // duplicating it, including conflicts with the second player's row.
        if (value !== -1) {
          const rows = Array.isArray(result[name][0]) ? result[name] : [entries]
          for (const r of rows) {
            const other = r.indexOf(value)
            if (other >= 0) r[other] = entries[dst]
          }
        }
        entries[dst] = value
      })
    }
    return result
  }
  // The original two-player layout gained an eleventh Switch binding.
  // Older games reject the entire layout if given an extra column.
  function adapt(s) {
    const copy = clone(s)
    if (!copy.bindings && copy.autoBindings) copy.bindings = translate(classic,modern,copy.autoBindings,true)
    const b = copy.bindings
    if (early && b && b.pad.length === 11) {
      b.pad.pop()
      for (const row of [...b.keys,...(b.mouse || [])]) row.pop()
    }
    return copy
  }

  function merge(previous, current) {
    const result = {...previous,...current}
    if (current.config) {
      result.config = {...previous.config,...current.config}
      if (current.config.assists) result.config.assists = {...previous.config?.assists,...current.config.assists}
      else if (current.config.assisted !== previous.config?.assisted) delete result.config.assists
    }
    if (current.labels && previous.labels) result.labels = current.labels.concat(previous.labels.slice(current.labels.length))
    for (const k of ['lineups','tactics']) {
      if (current[k] && previous[k]) result[k] = current[k].map((a,i) => a.concat(previous[k][i].slice(a.length)))
    }
    const count = current.lineups?.[0]?.length || (current.config?.bricks !== undefined ? 4 : 0)
    if (count) {
      for (const k of ['home','away']) {
        if (previous[k] >= count && current[k] === (k === 'home' ? 0 : 1)) result[k] = previous[k]
      }
      if (current.benBench && previous.benBench) {
        for (let side=0;side<2;side++) for (const i of Object.keys(previous.benBench[side])) {
          if (Number(i) >= count) result.benBench[side][i] = previous.benBench[side][i]
        }
      }
    }
    const a = previous.bindings, b = current.bindings
    if (a && b) {
      if (!b.mouse && a.mouse) b.mouse = a.mouse.map(row => Array.from({length:b.pad.length},(_,i) => row[i] ?? -1))
      if (a.pad.length === 11 && b.pad.length === 10) {
        const spare = (used,wanted,choices) => [wanted,...choices].find(v => !used.includes(v))
        for (let side=0;side<2;side++) {
          const choices = [side ? 'Numpad4' : 'KeyU',...a.keys.flat()]
          b.keys[side].push(spare(b.keys.flat(),a.keys[side][10],choices))
          if (b.mouse) {
            const wanted = a.mouse?.[side][10] ?? -1
            b.mouse[side].push(b.mouse.flat().includes(wanted) ? -1 : wanted)
          }
        }
        b.pad.push(spare(b.pad,a.pad[10],a.pad))
      }
    }
    if (current.autoBindings && previous.autoBindings) {
      result.bindings = translate(result.bindings || classic,previous.autoBindings,current.autoBindings,true)
    } else if (previous.autoBindings && b) {
      const before = a || translate(classic,modern,previous.autoBindings,true)
      result.autoBindings = translate(previous.autoBindings,before,b,false)
    }
    return result
  }

  let initial = {}
  try {
    if (shared && seed === null) localStorage.removeItem(key)
    else if (shared && isObject(seed)) {
      initial = clean(seed)
      if (Object.keys(initial).length) localStorage.setItem(key,JSON.stringify(adapt(initial)))
    } else if (shared) initial = read()
  } catch (_) { /* The game can still run with its local defaults. */ }
  const baseline = JSON.stringify(adapt(initial))
  window.__doorampExport = function () {
    if (!shared) return ''
    try {
      const current = read()
      if (!Object.keys(current).length) return ''
      const data = JSON.stringify(current) === baseline ? initial : merge(initial,current)
      const text = JSON.stringify(data)
      return text.length <= limit ? text : ''
    } catch (_) { return '' }
  }
})()
