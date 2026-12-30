import { MercatorCoordinate } from 'maplibre-gl'
import { coastDistance, shadeGrid } from './relief.js'
import { route, stations, type Sample } from './route'
import { maximum } from './terrain-tiles'

const size = 512
const world = size * 2 ** maximum
export type Tile = { level: number; data: Float32Array }
export type DetailGrid = ReturnType<typeof buildGrid>

// Read a parent at its native pixel centres, interpolating decoded metres
// only. At a boundary use the adjacent parent if present, otherwise clamp.
function mosaic(tiles: Tile[], x: number, y: number, stride: number) {
  const west = (x - 1) * size
  const north = (y - 1) * size
  const parents = new Map<string, Float32Array>()
  for (const [i, tile] of tiles.entries()) {
    const scale = 2 ** (maximum - tile.level)
    const col = Math.floor((x - 1 + i % 3) / scale)
    const row = Math.floor((y - 1 + Math.floor(i / 3)) / scale)
    parents.set([scale, col, row].join('/'), tile.data)
  }
  return (px: number, py: number) => {
    const tile = tiles[Math.floor((py - north) / size) * 3 + Math.floor((px - west) / size)]
    const scale = 2 ** (maximum - tile.level)
    const u = px / scale - 0.5, v = py / scale - 0.5
    const i = Math.floor(u), j = Math.floor(v)
    if (scale === stride) return tile.data[(j % size) * size + i % size]
    function sample(a: number, b: number) {
      const col = Math.floor(px / scale / size), row = Math.floor(py / scale / size)
      const dx = a - col * size, dy = b - row * size
      if (dx >= 0 && dx < size && dy >= 0 && dy < size) return tile.data[dy * size + dx]
      const other = parents.get([scale, Math.floor(a / size), Math.floor(b / size)].join('/'))
      if (other) return other[(b % size) * size + a % size]
      return tile.data[Math.max(0, Math.min(511, dy)) * size + Math.max(0, Math.min(511, dx))]
    }
    const fx = u - i, fy = v - j
    const a = sample(i, j) * (1 - fx) + sample(i + 1, j) * fx
    const b = sample(i, j + 1) * (1 - fx) + sample(i + 1, j + 1) * fx
    return a * (1 - fy) + b * fy
  }
}

// The schematic runs east to west. Clip the two end segments as well
// as the sample points so the route meets the walls of the model.
function clip(points: number[][], half: number) {
  const result: number[][] = []
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    let lo = 0, hi = 1
    for (let k = 0; k < 2; k++) {
      const delta = b[k] - a[k]
      if (!delta) {
        if (Math.abs(a[k]) > half) hi = -1
        continue
      }
      const t0 = (-half - a[k]) / delta, t1 = (half - a[k]) / delta
      lo = Math.max(lo, Math.min(t0, t1))
      hi = Math.min(hi, Math.max(t0, t1))
    }
    if (hi <= lo) continue
    const mix = (t: number) => t === 0 ? a : t === 1 ? b : a.map((v, j) => v + (b[j] - v) * t)
    if (!result.length) result.push(mix(lo))
    result.push(mix(hi))
  }
  if (result.length < 2) throw Error('路線の範囲外です')
  return result
}

export function centerTile(point: Sample) {
  const p = MercatorCoordinate.fromLngLat([point[1], point[2]])
  return [Math.floor(p.x * 2 ** maximum), Math.floor(p.y * 2 ** maximum)]
}

export function buildGrid(point: Sample, tiles: Tile[]) {
  if (tiles.length !== 9 || tiles.some(t =>
    !Number.isInteger(t.level) || t.level < 0 || t.level > maximum || t.data.length !== size ** 2
  )) throw Error('標高タイルの構成が不正です')
  const center = MercatorCoordinate.fromLngLat([point[1], point[2]])
  const [x, y] = centerTile(point)
  const levels = [...new Set(tiles.map(t => t.level))].sort((a, b) => b - a)
  // Don't inflate a uniformly coarser area to a million vertices.
  const stride = Math.min(size, 2 ** (maximum - levels[0]))
  const width = 2 * size / stride + 1
  const px = (Math.floor(center.x * world / stride) + 0.5) * stride
  const py = (Math.floor(center.y * world / stride) + 0.5) * stride
  const origin = new MercatorCoordinate(px / world, py / world)
  const metres = 1 / (world * origin.meterInMercatorCoordinateUnits())
  const spacing = metres * stride
  const half = size * metres / 1000
  function project([km, lng, lat, rail, ground]: Sample) {
    const p = MercatorCoordinate.fromLngLat([lng, lat])
    return [(p.x * world - px) * metres / 1000, (p.y * world - py) * metres / 1000, rail, ground, km]
  }
  const coords = clip(route.map(project), half)
  const stops = stations.map(s => ({ name: s.name, coord: project(s.point) }))
    .filter(({ coord }) => Math.abs(coord[0]) <= half && Math.abs(coord[1]) <= half)
  const read = mosaic(tiles, x, y, stride)
  const dem = new Float32Array(width ** 2)
  let low = Infinity, high = 0
  for (let j = 0; j < width; j++) {
    for (let i = 0; i < width; i++) {
      const h = read(px - size + i * stride, py - size + j * stride)
      if (!Number.isFinite(h)) throw Error('標高データに欠測があります')
      dem[j * width + i] = h
      low = Math.min(low, Math.max(0, h))
      high = Math.max(high, h)
    }
  }
  // Place the ground marker on the detailed surface even when the profile
  // was sampled from an earlier version of the DEM or rounded to metres.
  const selected = project(point)
  const u = (center.x * world - px + size) / stride
  const v = (center.y * world - py + size) / stride
  const index = Math.floor(v) * width + Math.floor(u)
  const fx = u % 1, fy = v % 1
  const row = (p: number) => dem[p] * (1 - fx) + dem[p + 1] * fx
  selected[3] = Math.max(0, row(index) * (1 - fy) + row(index + width) * fy)

  const colors = new Uint8ClampedArray(dem.length * 3)
  shadeGrid(colors, dem, width, spacing, coastDistance(dem, width))
  const base = (Math.min(low, ...coords.map(p => p[2])) - 60) / 1000
  return {
    dem, colors, coords, stops, origin: origin.toLngLat(), levels, centerLevel: tiles[4].level,
    sourceTiles: { z: maximum, x: x - 1, y: y - 1, levels: tiles.map(t => t.level) },
    width, height: width, west: -half, north: -half, step: spacing / 1000, base,
    high: Math.max(high, ...coords.map(p => p[2])) / 1000, selected,
  }
}
