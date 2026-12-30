import './resolve.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { WebMercatorViewport } from '@deck.gl/core'
const { trace, sectionAt, showTrace, linePath, geology } = await import('../src/geology.ts')

const controls = ['istl', 'mtl']
const points = controls.map(trace)
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1])
assert.equal(ids.length, new Set(ids).size)
for (const id of controls) {
  assert.ok(ids.includes(id) && ids.includes(id + '-line'))
  assert.equal(html.split('href="#' + id + '-line"').length, 2)
}
const view = new WebMercatorViewport({
  width: 890, height: 560, longitude: 138.31, latitude: 35.46, zoom: 7, pitch: 47,
})
for (const { full, cut } of points) {
  assert.ok(full.length > 400 && cut.length > 100 && cut.length < full.length)
  assert.ok(full.every(p => p.every(Number.isFinite) && p[2] > 0))
  assert.ok(full.every((p, i) => i === 0 || p[1] < full[i - 1][1]))
  assert.ok(cut.every(([x, y]) => y >= sectionAt(x).lat))
  const [lng, lat, h] = cut.at(-1)
  assert.deepEqual(sectionAt(lng), { lat, ground: h })
  assert.ok(full.slice(cut.length).every(([x, y]) => y < sectionAt(x).lat))
  const d = linePath(full, ([x, y, z]) => view.project([x, y, z * 14]))
  assert.equal(d.split('L').length, full.length)
  assert.doesNotMatch(d, /NaN|Infinity/)
}
assert.ok(points[0].cut.at(-1)[0] > points[1].cut.at(-1)[0])
assert.ok(showTrace(true, 10))
assert.ok(!showTrace(true, 10.001) && !showTrace(false, 9))
assert.equal(linePath([[1, 2], [NaN, 0], [2, 3]], p => p), 'M1.0 2.0M2.0 3.0')

// A small set of plain records captures the adapter's state changes, without
// creating a document, starting a renderer or issuing any tile requests.
const records = {}
function find(key) {
  return records[key] ??= {
    checked: false, querySelector: find, classList: { toggle() {} },
    getAttribute(name) { return this[name] },
    setAttribute(name, value) { this[name] = value },
  }
}
let attached = 0
const map = {
  getCanvas: () => ({ after: () => attached++ }),
  project: ([lng, lat]) => ({ x: lng * 100, y: lat * 100 }),
}
globalThis.document = { querySelector: find }
const draw = geology(map, () => draw(view, '3d', 14))
delete globalThis.document
function paths() {
  return controls.map(id => records['#' + id + '-line'].d ?? '')
}
draw(view, '3d', 14)
assert.deepEqual(paths(), ['', ''])
records['#istl'].checked = true
records['#istl'].onchange()
assert.ok(paths()[0] && !paths()[1])
records['#mtl'].checked = true
records['#mtl'].onchange()
const original = paths()
for (const mode of ['cut', 'top', 'gsi', '3d', 'gsi', 'cut', '3d']) {
  draw(view, mode, mode === 'top' ? 0 : 14)
  assert.ok(paths().every(d => d.startsWith('M') && !d.includes('NaN')))
  if (mode === '3d') assert.deepEqual(paths(), original)
  if (mode === 'cut') assert.ok(paths().every((d, i) => d.length < original[i].length))
  if (mode === 'gsi') {
    draw({ zoom: 16 }, 'gsi', 0)
    assert.deepEqual(paths(), ['', ''])
    assert.ok(controls.every(id => records['#' + id].checked))
  }
}
records['#istl'].checked = false
records['#istl'].onchange()
assert.deepEqual(paths(), ['', original[1]])
records['#mtl'].checked = false
records['#mtl'].onchange()
assert.deepEqual(paths(), ['', ''])
assert.equal(attached, 1)
console.log('Geological boundaries, cut clipping, visibility and mode changes checked.')
