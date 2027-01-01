import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'

const read = path => readFileSync(new URL('../'+path,import.meta.url))
const { versions } = JSON.parse(read('assets/catalog.json'))
const bundled = versions.filter(v => v.embedded)

test('every catalog entry has a unique id, checksum and valid source', () => {
  assert.ok(versions.length >= 50)
  assert.equal(new Set(versions.map(v => v.id)).size,versions.length)
  for (const v of versions) {
    assert.match(v.id,/^(?:v\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?|playtest-\d+)$/)
    assert.match(v.commit,/^[0-9a-f]{40}$/)
    assert.match(v.sha256,/^[0-9a-f]{64}$/)
    assert.ok(v.size > 0 && v.size <= 24 * 1024 * 1024)
    if (!v.embedded) assert.ok(['Play/Dooramp 95.html','Release/Dooramp 95.html'].includes(v.path))
  }
})

test('the fallback cover and every bundled game are present with their original bytes', () => {
  const stable = /String STABLE\s*=\s*"([^"]+)"/.exec(read('src/Library.java').toString())[1]
  assert.ok(bundled.some(game => game.id === stable && game.channel === 'stable'))
  const actual = readdirSync(new URL('../assets/games/',import.meta.url))
  assert.deepEqual(actual.sort(),bundled.map(v => v.id+'.html').sort())
  for (const v of bundled) {
    const bytes = read('assets/games/'+v.id+'.html')
    assert.equal(bytes.length,v.size,v.id)
    assert.equal(createHash('sha256').update(bytes).digest('hex'),v.sha256,v.id)
    assert.ok(bytes.includes('<head>') && bytes.includes('<canvas'))
  }
})
