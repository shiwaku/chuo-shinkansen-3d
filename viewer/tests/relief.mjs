import assert from 'node:assert/strict'
import { coastDistance, hillshade, shadeGrid, shadeTerrarium, tileMargin, tint } from '../src/relief.js'

// Independent reference: normal projection followed by Mark's sin² weights.
assert.equal(hillshade(0, 0), 0)
const radians = Math.PI / 180
for (const grade of [0.01, 0.5, 1, 4]) {
  for (let degrees = 0; degrees < 360; degrees += 15) {
    const direction = degrees * radians
    const dx = -grade * Math.sin(direction)
    const dy = grade * Math.cos(direction)
    for (const aspect of [direction, direction + 0.7]) {
      let sum = 0
      for (const light of [225, 270, 315, 360]) {
        const az = light * radians
        const incidence = 0.5 + grade * Math.cos(Math.PI / 6) * Math.cos(az - direction)
        sum += Math.max(0, incidence) * Math.sin(aspect - az) ** 2
      }
      const expected = sum / (2 * Math.hypot(1, grade)) - 0.5
      const actual = hillshade(dx, dy, -Math.sin(aspect), Math.cos(aspect))
      assert.ok(Math.abs(actual - expected) < 1e-12)
    }
  }
}

// A plane has the same grade at the edges as in the centre. Neither the
// vertex nor the raster path may change the DEM or the unshaded palette.
const width = 45
const height = 31
const plane = Float32Array.from({ length: width * height }, (_, i) =>
  700 + 2 * (i % width) - Math.floor(i / width)
)
const original = plane.slice()
for (const spacing of [4, 125]) {
  const vertices = new Uint8ClampedArray(plane.length * 3)
  const expected = new Uint8ClampedArray(vertices.length)
  shadeGrid(vertices, plane, width, spacing)
  for (let i = 0; i < plane.length; i++)
    tint(expected, i * 3, plane[i], 2 / spacing, -1 / spacing)
  assert.deepEqual(vertices, expected)
  const preview = new Uint8ClampedArray(vertices.length)
  shadeGrid(preview, plane, width, spacing, undefined, 2)
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const i = (y * width + x) * 3
      assert.deepEqual(preview.subarray(i, i + 3), vertices.subarray(i, i + 3))
    }
  }
}
assert.deepEqual(plane, original)

function centre(grade) {
  const slope = Float32Array.from(plane, (_, i) => 700 + grade * Math.abs((i % width) - 22))
  const out = new Uint8ClampedArray(slope.length * 3)
  shadeGrid(out, slope, width, 4)
  const p = (15 * width + 22) * 3
  return [...out.slice(p, p + 3)]
}
const flat = centre(0)
assert.deepEqual(flat, [187, 172, 144])
assert.ok(centre(-2)[0] > flat[0])
assert.ok(centre(2)[0] < flat[0])

// Split a nonplanar surface through a ridge. With neighbouring samples, both
// tiles must agree exactly with the corresponding pixels of the full grid.
const size = 512 + 2 * tileMargin
const fullWidth = 2 * 512 + 2 * tileMargin
const whole = new Uint8ClampedArray(fullWidth * size * 4)
for (let y = 0; y < size; y++) {
  for (let x = 0; x < fullWidth; x++) {
    const h = 700 - Math.abs(x - tileMargin - 512) / 2 + 10 * Math.sin(y / 6)
    const n = Math.round((h + 32768) * 256)
    whole.set([n >> 16, (n >> 8) & 255, n & 255, 255], (y * fullWidth + x) * 4)
  }
}
const fullShade = whole.slice()
shadeTerrarium(fullShade, 16, 25806, fullWidth)
for (const x of [0, 512]) {
  const tile = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    const start = (y * fullWidth + x) * 4
    tile.set(whole.subarray(start, start + size * 4), y * size * 4)
  }
  shadeTerrarium(tile, 16, 25806, size)
  for (let y = tileMargin; y < size - tileMargin; y++) {
    const start = (y * fullWidth + tileMargin + x) * 4
    const row = (y * size + tileMargin) * 4
    assert.deepEqual(tile.subarray(row, row + 512 * 4), fullShade.subarray(start, start + 512 * 4))
  }
}

// Flat strips and mirror-image slopes encoded as lossless Terrarium pixels.
const px = new Uint8ClampedArray(512 * 512 * 4)
for (let i = 0; i < 512 * 512; i++) {
  const x = i % 512
  const h = x < 80 ? 0 : x < 160 ? 50 : x < 240 ? 1800 : x < 320 ? 3740 : 1000 + Math.abs(x - 416)
  const n = h + 32768
  px.set([n >> 8, n & 255, 0, 255], i * 4)
}
const gap = 100 * 4
px.fill(0, gap, gap + 4)
shadeTerrarium(px, 16, 25806)
const rgb = (x) => Array.from(px.slice(4 * x, 4 * x + 3))
assert.deepEqual(rgb(40), [83, 194, 242])
assert.deepEqual(rgb(80), rgb(120))
assert.deepEqual(rgb(99), rgb(120))
assert.deepEqual(rgb(101), rgb(120))
assert.deepEqual(rgb(100), [0, 0, 0])
assert.ok(rgb(120)[1] > rgb(120)[0] && rgb(120)[1] > rgb(120)[2])
assert.ok(rgb(200)[0] > rgb(200)[1] && rgb(200)[1] > rgb(200)[2])
assert.ok(rgb(270).every((v) => v > 220))
assert.ok(rgb(448)[0] > rgb(384)[0])
assert.ok(px.every((v, i) => i % 4 !== 3 || v === (i === gap + 3 ? 0 : 255)))
assert.deepEqual(
  Array.from(coastDistance([4, 0, 0, 0, 0, 0], 3), (v) => Math.round(v * 100)),
  [0, 100, 200, 100, 141, 241]
)
console.log('Four-light relief, terrain colours, grid edges, tile margins and coast distance passed')
