import './resolve.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { WebMercatorViewport } from '@deck.gl/core'
const { default: data } = await import('../../data/tokaido.json')
const { surface, terrainHeight } = await import('../src/mesh.js')
const { placeNames } = await import('../src/places.ts')
const { route, stations, atKm } = await import('../src/route.ts')
const { comparisonCamera, comparisonLayers, comparisonTrace, groundTrace } =
  await import('../src/tokaido.ts')

const linear = JSON.stringify(route)
const trace = groundTrace()
assert.equal(trace.length, 5189)
assert.equal(data.coordinates.filter(([, y]) => (35.37 - y) * 110.95 > 62).length, 1257)
let vertex = 0
for (const [i, [x, y, h]] of trace.entries()) {
  assert.ok(h >= 0 && h < 1000)
  const [lng, lat] = data.coordinates[vertex]
  if (Math.hypot(lng - x, lat - y) < 1e-9) vertex++
  if (!i) continue
  const [a, b] = trace[i - 1]
  assert.ok(Math.hypot((x - a) * 90.87, (y - b) * 110.95) <= 0.125001)
}
assert.equal(vertex, data.coordinates.length)
const hamamatsu = data.coordinates[data.stations.find(([name]) => name === '浜松')[1]]
assert.equal(terrainHeight(...hamamatsu, true), 0)
assert.equal(terrainHeight(...hamamatsu, true, true), 4)

// Verify the same path and the two MapLibre strokes across multiple trips
// through the four modes. No map instance, network or GPU is needed.
const sources = {}, layers = {}
const map = {
  getSource: id => sources[id],
  addSource(id, source) {
    assert.ok(!sources[id])
    sources[id] = source
  },
  addLayer(layer, before) {
    assert.equal(before, 'outline')
    assert.ok(!layers[layer.id])
    layers[layer.id] = layer
  },
  setLayoutProperty(id, key, value) {
    layers[id].layout[key] = value
  },
}
let path = '', changes = 0
const draw = comparisonTrace({
  setAttribute(name, value) {
    assert.equal(name, 'd')
    changes++
    path = value
  },
})
const modes = ['3d', 'cut', 'top', 'gsi', '3d', 'gsi', 'cut', '3d']
function camera(width, height, mode, landscape = false) {
  const { center: [longitude, latitude], zoom, pitch } =
    comparisonCamera(width, height, mode, landscape)
  return new WebMercatorViewport({ width, height, longitude, latitude, zoom, pitch })
}
for (const enabled of [false, true, false, true, false]) {
  for (const mode of modes) {
    const online = mode === 'gsi'
    const view = camera(1200, 520, mode)
    const factor = mode === 'top' || online ? 0 : 14
    comparisonLayers(map, enabled && online)
    draw(view, enabled && !online, factor)
    const before = changes
    draw(view, enabled && !online, factor)
    assert.equal(changes, before)
    assert.equal(!!path, enabled && !online)
    if (path) {
      assert.ok(path.startsWith('M'))
      assert.equal(path.split('L').length, trace.length)
      assert.doesNotMatch(path, /NaN|Infinity/)
    }
    const visible = Object.values(layers).filter(l => l.layout.visibility !== 'none')
    assert.equal(visible.length, enabled && online ? 2 : 0)
  }
  if (!changes) assert.equal(Object.keys(sources).length, 0)
}
assert.deepEqual(sources.tokaido.data.coordinates, data.coordinates)
assert.ok(layers['tokaido-track'].paint['line-dasharray'])
assert.equal(JSON.stringify(route), linear)
for (const s of stations) assert.equal(atKm(s.km), s.point)

// Project every sample, including the southern arc and the two termini.
const all = [...trace, ...route.map(p => p.slice(1, 4))]
for (const [w, h, landscape] of [
  [1920, 695], [1366, 415], [840, 400], [390, 500], [375, 300], [320, 249],
  [900, 240, true], [550, 190, true],
]) {
  for (const mode of ['3d', 'cut', 'top', 'gsi']) {
    const view = camera(w, h, mode, landscape)
    for (const [lng, lat, m] of all) {
      for (const factor of view.pitch ? [1, 14, 30] : [0]) {
        const [x, y, z] = view.project([lng, lat, m * factor])
        assert.ok(x > 12 && x < w - 12 && y > 20 && y < h - 20 && Math.abs(z) < 1)
        if (w <= 680 && !landscape) assert.ok(y < h - 72)
      }
    }
  }
}

// Comparison labels only occupy free space left by the Linear stations.
// At a closer scale all ten intermediate stations may be labelled.
const nodes = []
globalThis.document = {
  createElement: () => ({ style: {}, offsetWidth: 32, offsetHeight: 14 }),
}
const places = placeNames({ append: node => nodes.push(node) })
delete globalThis.document
const named = () => nodes.filter(n => !n.hidden && n.className.includes('tokaido-stop'))
const top = camera(1440, 540, 'top')
places(top, [], 0, 'top', false)
assert.equal(named().length, 0)
places(top, [], 0, 'top', true)
assert.deepEqual(named().map(n => n.textContent), ['熱海', '静岡', '浜松', '豊橋'])
places(top, [{ x: 0, y: 0, w: 1440, h: 540 }], 0, 'top', true)
assert.equal(named().length, 0)
const close = new WebMercatorViewport({
  width: 1750, height: 1100, longitude: 138.31, latitude: 35.26, zoom: 8.4,
})
places(close, [], 0, 'top', true)
assert.equal(named().length, 10)
places(top, [], 0, 'gsi', true)
assert.equal(named().length, 0)

// Switching back or exporting must restore the original footprint and
// shading, even after the south strip has changed the coastline cache.
function meshHash(cut, compare) {
  const { X, Y, Z, RGB, F, rows, columns } = surface(cut, 2, compare)
  assert.equal(columns, 1185)
  if (!cut) assert.equal(rows, compare ? 593 : 497)
  const digest = createHash('sha256')
  for (const a of [X, Y, Z, RGB, F]) digest.update(a)
  return digest.digest('hex')
}
const normal = meshHash(false, false)
const cut = meshHash(true, false)
assert.notEqual(meshHash(false, true), normal)
assert.equal(meshHash(true, true), cut)
assert.equal(meshHash(false, false), normal)
console.log('Tokaido line, 4 modes, 8 viewport sizes, optional terrain and north cut checked.')
