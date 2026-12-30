import './resolve.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { decodeTerrarium } from '../src/relief.js'

const { buildGrid, centerTile } = await import('../src/detail-grid.ts')
const { detailProjection } = await import('../src/detail-projection.ts')
const { atKm } = await import('../src/route.ts')
const { triangulate } = await import('../src/mesh.js')
const { makeGLB } = await import('../src/glb.js')
const { credit, modelInfo } = await import('../src/exports.ts')

function checkModel(grid, cut, factor, examples) {
  const mesh = triangulate(cut, grid)
  const { X, Y, Z, columns, rows, F } = mesh
  assert.equal(columns, grid.width)
  assert.equal(X.length, rows * columns + 8 * (columns + rows - 2))
  assert.ok(F.every(i => i < X.length))
  assert.ok(Z.every(Number.isFinite))
  for (let i = 0; i < columns; i++) {
    const last = (i + 1) * rows - 1
    if (!cut) {
      assert.ok(Math.abs(Y[last] + grid.north) < 1e-6)
      assert.ok(Math.abs(Z[last] * 1000 - Math.max(0, grid.dem[(rows - 1) * columns + i])) < 0.001)
      continue
    }
    const x = X[last]
    const k = grid.coords.findIndex(p => p[0] <= x)
    const b = k < 0 ? grid.coords.at(-1) : grid.coords[k]
    const a = k <= 0 ? b : grid.coords[k - 1]
    const y = a === b ? a[1] : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    assert.ok(Math.abs(y - Y[last]) < 1e-6)
  }
  const bytes = makeGLB(cut, factor, credit, modelInfo, { mesh, grid })
  const view = new DataView(bytes.buffer)
  const length = view.getUint32(12, true)
  const asset = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)))
  assert.equal(view.getUint32(0, true), 0x46546c67)
  assert.equal(view.getUint32(4, true), 2)
  assert.equal(view.getUint32(8, true), bytes.length)
  assert.equal(asset.buffers[0].byteLength, bytes.length - length - 28)
  assert.match(asset.asset.copyright, /Mapterhorn/)
  assert.match(asset.extras.source, /模式線/)
  assert.deepEqual(asset.extras.source_zooms, grid.levels)
  assert.equal(asset.extras.center_zoom, grid.centerLevel)
  assert.deepEqual(asset.extras.source_tiles_3x3, grid.sourceTiles)
  assert.equal(asset.extras.vertical_exaggeration, factor)
  assert.equal(asset.extras.terrain_grid_m, grid.step * 1000)
  assert.equal(asset.extras.origin_lon, grid.origin.lng)
  assert.equal(asset.extras.km_from_shinagawa, grid.selected[4])
  assert.equal(asset.meshes.length, grid.stops.length + 2)
  assert.equal(asset.accessors[0].count, X.length)
  const points = new Float32Array(bytes.buffer, length + 28, 3 * X.length)
  for (let i = 0; i < X.length; i += 19) {
    assert.equal(points[3 * i], X[i])
    assert.equal(points[3 * i + 1], Math.fround(Z[i] * factor))
    assert.equal(points[3 * i + 2], Y[i])
  }
  for (const b of asset.bufferViews) {
    assert.equal(b.byteOffset % 4, 0)
    assert.ok(b.byteLength > 0 && b.byteOffset + b.byteLength <= asset.buffers[0].byteLength)
  }
  for (const mesh of asset.meshes) {
    const pr = mesh.primitives[0]
    const ind = asset.bufferViews[asset.accessors[pr.indices].bufferView]
    const array = new Uint32Array(bytes.buffer, length + 28 + ind.byteOffset, ind.byteLength / 4)
    assert.equal(array.length % 3, 0)
    assert.ok(array.every(i => i < asset.accessors[pr.attributes.POSITION].count))
  }
  if (examples) {
    const suffix = cut ? 'Cut' : 'Full'
    const file = 'ChuoLinear-Schematic-Detail-144.6km-' + suffix + '-' + factor + 'x.glb'
    writeFileSync(join(examples, file), bytes, { flag: 'wx' })
  }
  return bytes.length
}

function checkProjection(grid) {
  for (const [width, height] of [[320, 225], [890, 560]]) {
    for (const pitch of [0, 0.73, 1.19, 1.52]) {
      for (const yaw of [0, -0.92, 1.54, 3.4]) {
        const pose = { pitch, yaw, zoom: 1, dx: 0, dy: 0, factor: 2.5 }
        const { project, matrix: m, north } = detailProjection(grid, pose, width, height)
        const [x0, y0] = project([0, 0, 0])
        const [x1, y1] = project([0, -0.1, 0])
        assert.ok(Math.abs(Math.atan2(x1 - x0, y0 - y1) - north) < 1e-9)
        for (const x of [grid.west, -grid.west]) {
          for (const y of [grid.north, -grid.north]) {
            for (const z of [grid.base, grid.high]) {
              const [u, v] = project([x, y, 1000 * z])
              assert.ok(u > 0 && v > 0 && u < width && v < height)
              const clip = k => m[k] * x + m[k + 4] * y + m[k + 8] * z + m[k + 12]
              assert.ok(Math.abs(clip(2)) < 1)
              assert.ok(Math.abs((1 + clip(0)) * width / 2 - u) < 0.01)
              assert.ok(Math.abs((1 - clip(1)) * height / 2 - v) < 0.01)
            }
          }
        }
      }
    }
  }
}

function synthetic(level, height) {
  return { level, data: new Float32Array(512 ** 2).fill(height) }
}
const nagoya = atKm(285.6)
const uniform = Array(9).fill(synthetic(14, 3.75))
const city = buildGrid(nagoya, uniform)
assert.equal(city.width, 257)
assert.deepEqual(city.levels, [14])
assert.equal(city.stops[0].name, '名古屋')
assert.equal(city.coords.at(-1)[4], 285.6)
assert.ok(city.step > 0.0038 && city.step < 0.004)
assert.ok(city.dem.every(h => h === 3.75))
assert.equal(city.selected[3], 3.75)
checkProjection(city)
checkModel(city, false, 2)
checkModel(city, true, 1)
assert.throws(() => buildGrid(nagoya, []), /標高/)
assert.throws(() => buildGrid(nagoya, Array(9).fill(synthetic(14, NaN))), /欠測/)
const mixed = uniform.slice()
mixed[0] = synthetic(16, 300)
const combo = buildGrid(nagoya, mixed)
assert.deepEqual(combo.levels, [16, 14])
assert.equal(combo.centerLevel, 14)
assert.equal(combo.width, 1025)
assert.equal(combo.dem[0], 300)
assert.equal(combo.dem.at(-1), 3.75)
assert.ok(combo.dem.every(h => h === 3.75 || h === 300))
console.log('Parent fallback, mixed zooms, projection, north cut and GLB checked.')

const folder = process.argv[2]
for (const fixture of folder ? JSON.parse(readFileSync(join(folder, 'samples.json'), 'utf8')) : []) {
  const { km } = fixture
  const point = atKm(km)
  assert.deepEqual(centerTile(point), [fixture.x, fixture.y])
  const tiles = fixture.tiles.map(({ level, file }) => ({
    level, data: decodeTerrarium(readFileSync(join(folder, file))),
  }))
  const grid = buildGrid(point, tiles)
  const center = grid.dem[(grid.dem.length - 1) / 2]
  assert.ok(Math.abs(grid.selected[3] - Math.max(0, fixture.ground)) < 0.51)
  assert.equal(grid.centerLevel, fixture.level)
  assert.equal(grid.width, 1 + 1024 / 2 ** (16 - Math.max(...tiles.map(t => t.level))))
  assert.equal(grid.stops.length, [144.6, 270.8].includes(km) ? 0 : 1)
  assert.deepEqual(grid.sourceTiles.levels, fixture.tiles.map(t => t.level))
  checkProjection(grid)
  const examples = km === 144.6 ? process.argv[3] : undefined
  const full = checkModel(grid, false, 1, examples)
  const cut = checkModel(grid, true, km === 144.6 ? 1 : 1.5, examples)
  console.log({ km, zoom: grid.centerLevel, levels: grid.levels, center, width: grid.width, gridM: grid.step * 1000, full, cut })
}
