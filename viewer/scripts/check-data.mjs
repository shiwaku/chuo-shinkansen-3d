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
