import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const { route, stops, kind, attribution, ground_zoom } = JSON.parse(
  readFileSync('../data/model.json', 'utf8')
)
assert.equal(kind, 'schematic')
assert.match(attribution, /Mapterhorn/)
const grid = JSON.parse(readFileSync('../data/terrain.json', 'utf8'))
assert.match(grid.attribution, /Mapterhorn/)
assert.deepEqual([grid.width, grid.height, grid.spacing_m], [2369, 993, 125])
assert.equal(Buffer.from(grid.relief, 'base64').length, grid.width * grid.height * 2)
assert.equal(ground_zoom.length, route.length)
assert.equal(Math.max(...ground_zoom), 16)
assert.ok(ground_zoom.every((z) => z >= 14 && z <= 16))
assert.ok(grid.zoom_counts[16] > 0)
assert.equal(
  Object.values(grid.zoom_counts).reduce((a, b) => a + b),
  grid.width * grid.height
)
assert.equal(stops.length, 6)
assert.equal(route.length, 1431)
const points = stops.map(([, km]) => route.find((p) => p[0] === km))
assert.equal(route[0][0], 0)
assert.equal(route.at(-1)[0], 285.6)
for (const [index, p] of route.entries()) {
  assert.equal(p.length, 5)
  assert.ok(p.every(Number.isFinite))
  if (index > 0) assert.ok(route[index - 1][0] < p[0])
  // Reject a traced or otherwise non-schematic alignment in the public build.
  const next = Math.max(
    1,
    points.findIndex((station) => station[0] >= p[0])
  )
  const a = points[next - 1],
    b = points[next]
  const t = (p[0] - a[0]) / (b[0] - a[0])
  for (const axis of [1, 2]) assert.ok(Math.abs(p[axis] - a[axis] - t * (b[axis] - a[axis])) < 1e-6)
}
console.log('Public model checked: 6 stations, 1,431 points, 2369 × 993 terrain grid.')

const south = JSON.parse(readFileSync('../data/terrain-south.json', 'utf8'))
assert.deepEqual([south.width, south.height, south.spacing_m], [grid.width, 192, grid.spacing_m])
assert.equal(south.attribution, grid.attribution)
const count = south.width * south.height
assert.equal(Object.values(south.zoom_counts).reduce((a, b) => a + b), count)
let end = 0
for (const [offset, encoded] of south.spans) {
  const bytes = Buffer.from(encoded, 'base64')
  assert.ok(Number.isInteger(offset) && offset >= end)
  assert.ok(bytes.length && bytes.length % 2 === 0 && bytes.toString('base64') === encoded)
  end = offset + bytes.length / 2
  assert.ok(end <= count)
}
assert.ok(end > 0)

const tokaido = JSON.parse(readFileSync('../data/tokaido.json', 'utf8'))
assert.equal(tokaido.as_of, '2025-12-31')
assert.match(tokaido.source, /国土交通省.*鉄道データ/)
assert.equal(tokaido.license, 'CC BY 4.0')
assert.equal(tokaido.source_sha256, 'aaf76af133b2e771e538fabc4646d2e443dc1d5a67b221382a28d744e706cc9f')
assert.equal(tokaido.coordinates.length, 4276)
assert.equal(tokaido.stations[0][1], 0)
assert.equal(tokaido.stations.at(-1)[1], tokaido.coordinates.length - 1)
assert.deepEqual(tokaido.stations.map(([name]) => name),
  '品川 新横浜 小田原 熱海 三島 新富士 静岡 掛川 浜松 豊橋 三河安城 名古屋'.split(' '))
for (const [i, [, offset]] of tokaido.stations.entries()) {
  assert.ok(Number.isInteger(offset) && (i === 0 || offset > tokaido.stations[i - 1][1]))
}
for (const [i, point] of tokaido.coordinates.entries()) {
  assert.equal(point.length, 2)
  const [x, y] = point
  assert.ok(point.every(Number.isFinite))
  assert.ok(Math.abs((x - 138.31) * 90.87) <= 148)
  assert.ok(Math.abs((y - 35.37) * 110.95 + 12) <= 74)
  if (i === 0) continue
  const [a, b] = tokaido.coordinates[i - 1]
  const gap = Math.hypot((x - a) * 90.87, (y - b) * 110.95)
  assert.ok(gap > 0 && gap < 0.8)
}
console.log('Comparison checked: N02-25, 12 stations, 4,276 points and 192 additional terrain rows.')
