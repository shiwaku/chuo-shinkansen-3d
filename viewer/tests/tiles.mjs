// No network or renderer needed. Exercise the actual retrieval and cache code.
import assert from 'node:assert/strict'
import { terrainTiles, neighbourhood } from '../src/terrain-tiles.ts'

const urls = []
const archive = terrainTiles(true, async url => {
  urls.push(url)
  if (url.startsWith('/tiles/dem/16/')) return new Response(null, { status: 404 })
  if (url.startsWith('/tiles/dem/15/')) return new Response(null, { status: 204 })
  return new Response('parent')
})
assert.equal(urls.length, 0)
let decoded = 0
const read = async blob => {
  decoded++
  assert.equal(await blob.text(), 'parent')
  return Float32Array.of(15)
}
const area = await neighbourhood(archive, 1001, 1002, new AbortController().signal, read)
assert.equal(area.length, 9)
assert.ok(area.every(t => t.level === 14 && t.data === area[0].data))
assert.equal(decoded, 1)
assert.equal(new Set(urls).size, 9 + 4 + 1)
assert.equal(urls.length, new Set(urls).size)
assert.ok(urls.includes('/tiles/dem/14/250/250'))
assert.equal(await archive.peek(16, 1001, 1002), null)
assert.equal((await archive.peek(14, 250, 250)).level, 14)
const count = urls.length
await archive.load(16, 1001, 1002)
assert.equal(urls.length, count)
await assert.rejects(neighbourhood(archive, 1001, 1002, new AbortController().signal,
  async () => { throw Error('corrupt') }), /corrupt/)
await archive.load(16, 1001, 1002)
assert.equal(urls.length, count + 1)

let calls = 0
const online = terrainTiles(false, async url => {
  assert.equal(url, 'https://tiles.mapterhorn.com/16/114/70.webp')
  calls++
  if (calls === 1) throw TypeError('offline')
  if (calls === 2) return new Response('unavailable', { status: 503 })
  if (calls === 3) return new Response('')
  return new Response('tile')
})
await assert.rejects(online.load(16, 114, 70), /offline/)
await assert.rejects(online.load(16, 114, 70), /503/)
await assert.rejects(online.load(16, 114, 70), /空/)
assert.equal((await online.load(16, 114, 70)).level, 16)
assert.equal(calls, 4)
const missing = terrainTiles(true, async () => new Response(null, { status: 404 }))
await assert.rejects(missing.load(2, 1, 1), /見つかりません/)

const pending = []
const slow = terrainTiles(true, (_, { signal }) => new Promise((resolve, reject) => {
  pending.push({ signal, resolve })
  signal.addEventListener('abort', () => reject(signal.reason), { once: true })
}))
const stopped = new AbortController()
stopped.abort()
await assert.rejects(neighbourhood(slow, 100, 200, stopped.signal, read), { name: 'AbortError' })
assert.equal(pending.length, 0)
const session = new AbortController()
const task = neighbourhood(slow, 100, 200, session.signal, read)
const shared = slow.load(16, 100, 200)
session.abort()
assert.equal(pending.length, 9)
assert.equal(pending.filter(p => p.signal.aborted).length, 8)
assert.equal(pending[4].signal.aborted, false)
pending[4].resolve(new Response('shared'))
assert.equal(await (await shared).blob.text(), 'shared')
await assert.rejects(task, { name: 'AbortError' })
const retry = slow.load(16, 99, 199)
assert.equal(pending.length, 10)
pending[9].resolve(new Response('fresh'))
assert.equal(await (await retry).blob.text(), 'fresh')
console.log('Terrain requests, shared parents, network failures, cancellation and retries checked.')
