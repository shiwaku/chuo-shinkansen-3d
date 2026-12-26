import assert from 'node:assert/strict'
import { shadeTerrarium, coastDistance } from '../src/relief.js'

// Flat strips and mirror-image slopes encoded as lossless Terrarium pixels.
const px = new Uint8ClampedArray(512 * 512 * 4)
for (let i = 0; i < 512 * 512; i++) {
  const x = i % 512
  const h = x < 80 ? 0 : x < 160 ? 50 : x < 240 ? 1800 : x < 320 ? 3740 : 1000 + Math.abs(x - 416)
  const n = h + 32768
  px.set([n >> 8, n & 255, 0, 255], i * 4)
}
shadeTerrarium(px, 16, 25806)
const rgb = (x) => Array.from(px.slice(4 * x, 4 * x + 3))
assert.deepEqual(rgb(40), [83, 194, 242])
assert.ok(rgb(120)[1] > rgb(120)[0] && rgb(120)[1] > rgb(120)[2])
assert.ok(rgb(200)[0] > rgb(200)[1] && rgb(200)[1] > rgb(200)[2])
assert.ok(rgb(270).every((v) => v > 220))
assert.ok(rgb(448)[0] > rgb(384)[0])
assert.ok(px.every((v, i) => i % 4 !== 3 || v === 255))
assert.deepEqual(
  Array.from(coastDistance([4, 0, 0, 0, 0, 0], 3), (v) => Math.round(v * 100)),
  [0, 100, 200, 100, 141, 241]
)
console.log('Terrarium elevation colours, lighting and coast distance passed')
