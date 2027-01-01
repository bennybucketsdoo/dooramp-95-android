// Node 22+. Read a full local clone and confirm published tags without
// fetching into its checkout. No source from a tag is ever executed here.
// Run from the game repo, or pass --game PATH --app PATH --windows PATH.
// --windows points at the Windows launcher's Files directory.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { deflateRawSync } from 'node:zlib'

const { values } = parseArgs({ options: {
  app: { type: 'string' }, game: { type: 'string' }, windows: { type: 'string' },
} })
const app = resolve(values.app || join(import.meta.dirname, '..'))
const game = resolve(values.game || process.cwd())
const windows = resolve(values.windows || join(game, '../Dooramp 95 Launcher/Files'))
const destination = join(app, 'assets', 'games')
const source = 'https://github.com/bennybucketsdoo/dooramp-95.git'
const htmlPaths = ['Play/Dooramp 95.html', 'Release/Dooramp 95.html']
const notesPath = 'docs/Update log.txt'
const tagPattern = /^(?:v\d+\.\d+\.\d+(?:-[A-Za-z0-9][A-Za-z0-9.-]*)?|playtest-\d+)$/
const git = (...args) => execFileSync('git', ['--no-optional-locks', '-c', 'credential.helper=', ...args], {
  cwd: game, windowsHide: true, maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
})
const text = (...args) => git(...args).toString('utf8').trim()
const sha = data => createHash('sha256').update(data).digest('hex')
const windowsGames = join(windows, 'games')
const historical = JSON.parse(readFileSync(join(windowsGames, 'manifest.json'), 'utf8')).versions
const previous = new Map(historical.map(entry => [entry.id, entry]))
const legacy = new Set(['playtest-1', 'v1.0.0', 'v1.1.0'])
const snapshots = ['v1.6.0-alpha.3-summit', 'v1.7.0-alpha.2-jerseys']

function channel(id) {
  if (/^v\d+\.\d+\.\d+$/.test(id)) return 'stable'
  if (/-beta/i.test(id)) return 'beta'
  if (/-alpha/i.test(id)) return 'alpha'
  return 'experimental'
}
const order = ['stable', 'beta', 'alpha', 'experimental']
const compare = (a, b) => b.localeCompare(a, 'en', { numeric: true })
const newest = (a, b) => compare(a.split('-')[0], b.split('-')[0]) ||
  order.indexOf(channel(a)) - order.indexOf(channel(b)) || compare(a, b)

const refs = new Map()
const peeled = new Map()
for (const line of text('ls-remote', '--tags', source).split(/\r?\n/)) {
  const result = /^([a-f0-9]{40})\s+refs\/tags\/(.+?)(\^\{\})?$/.exec(line)
  if (!result || !tagPattern.test(result[2]) || result[2].length > 75) continue
  const [, oid, id, annotated] = result
  ;(annotated ? peeled : refs).set(id, oid)
}
for (const [id, oid] of peeled) refs.set(id, oid)
const published = refs.size
assert.ok(published, 'No published tags detected')
for (const id of snapshots) {
  const entry = previous.get(id)
  assert.ok(entry && /^[0-9a-f]{40}$/.test(entry.commit), 'Missing Windows snapshot ' + id)
  if (refs.has(id)) assert.equal(refs.get(id), entry.commit)
  refs.set(id, entry.commit)
}
for (const id of previous.keys()) assert.ok(refs.has(id), 'Missing historical release ' + id)
const ids = [...refs.keys()].sort(newest)
assert.equal(ids.length, new Set(ids.map(id => id.toLowerCase())).size, 'Duplicate version name')
const stable = ids.find(id => channel(id) === 'stable')
assert.ok(stable, 'Missing stable launch game')
const bundle = new Map()
const versions = []

for (const id of ids) {
  const commit = refs.get(id)
  // Reject a changed tag, missing local object or local-only release.
  if (!snapshots.includes(id)) {
    assert.equal(text('rev-parse','--verify','refs/tags/' + id + '^{commit}'), commit,
      'Local tag differs from GitHub: ' + id)
  }
  const paths = text('ls-tree', '-r', '--name-only', commit, '--', ...htmlPaths, notesPath).split(/\r?\n/)
  const path = htmlPaths.find(file => paths.includes(file)) || ''
  const file = id + '.html'
  const old = previous.get(id)
  if (old) assert.equal(old.commit, commit, 'Retagged Windows build: ' + id)
  if (!path) assert.ok(legacy.has(id) && old, 'Tag needs a standalone game build: ' + id)
  const data = path ? git('cat-file', 'blob', commit + ':' + path) : readFileSync(join(windowsGames, file))
  const sha256 = sha(data)
  if (old) assert.equal(sha256, old.sha256, 'Game does not match Windows library: ' + id)
  const html = data.toString('utf8')
  assert.ok(/<canvas\b/i.test(html) && /<script\b/i.test(html) && /dooramp/i.test(html) &&
    !/<(?:script|link|img)\b[^>]*(?:src|href)\s*=\s*["'](?!data:)/i.test(html),
    'Not a standalone Dooramp game: ' + id)
  const [date, summary] = text('log', '-1', '--format=%cs%n%s', commit).split(/\r?\n/)
  const changelog = (paths.includes(notesPath) ? text('cat-file', 'blob', commit + ':' + notesPath) : summary)
    .slice(0,16384)
  const embedded = id === stable || legacy.has(id)
  versions.push({ id, channel: channel(id), date, changelog, file, size: data.length, sha256, commit, path, embedded })
  if (embedded) bundle.set(file, data)
}

mkdirSync(destination, { recursive: true })
function write(target, data) {
  const temp = target + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, data, {flag:'wx'})
  renameSync(temp, target)
}
let compressed = 0
for (const [file, data] of bundle) {
  const target = join(destination, file)
  if (existsSync(target)) assert.ok(readFileSync(target).equals(data), 'Conflicting asset ' + file)
  else write(target, data)
  compressed += deflateRawSync(data, { level: 9 }).length
}
const manifest = Buffer.from(JSON.stringify({ versions }, null, 2) + '\n')
write(join(app, 'assets', 'catalog.json'), manifest)
compressed += deflateRawSync(manifest, {level:9}).length
console.log(JSON.stringify({ published, entries: versions.length, newest: ids[0], stable, embedded: bundle.size,
  compressed, estimatedDownload: versions.filter(v => !v.embedded).reduce((n, v) => n + v.size, 0) }))
