// Shared terrain and north-side cut for the map and GLB export.
import { coastDistance, shadeGrid } from './relief.js'
import data from '#model'
import grid from '../../data/terrain.json'
import south from '../../data/terrain-south.json'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const { route, stops: stations } = data
const { width: W, height: H, spacing_m: spacingM } = grid
const step = spacingM / 1000

function decode(source) {
  const bytes = atob(source)
  const values = new Int16Array(bytes.length / 2)
  if (bytes.length !== values.byteLength) throw Error('標高データのサイズが不正です')
  for (let i = 0; i < values.length; i++)
    values[i] = bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8)
  return values
}
const dem = decode(grid.relief)
if (dem.length !== W * H) throw Error('標高データのサイズが不正です')

// The Pacific coast around Hamamatsu lies outside the original overview.
// Decode the south strip only on first use. Zero-height runs are implicit.
let extended
function comparisonDem() {
  if (!extended) {
    const joined = new Int16Array(W * (H + south.height))
    joined.set(dem)
    for (const [offset, bytes] of south.spans) joined.set(decode(bytes), dem.length + offset)
    extended = joined
  }
  return extended
}
const coords = route.map(([k, lon, lat, h, g]) => [
  (lon - 138.31) * 90.87,
  (35.37 - lat) * 110.95,
  h,
  g,
  k,
])
function along(d) {
  let lo = 0,
    hi = coords.length - 1
  while (hi - lo > 1) {
    let m = (lo + hi) >> 1
    if (coords[m][4] < d) lo = m
    else hi = m
  }
  return Math.abs(coords[lo][4] - d) < Math.abs(coords[hi][4] - d) ? coords[lo] : coords[hi]
}
export function terrainHeight(lng, lat, interpolate = false, compare = false) {
  const heights = compare ? comparisonDem() : dem
  const rows = heights.length / W
  const u = ((lng - 138.31) * 90.87 + 148) / step
  const v = ((35.37 - lat) * 110.95 + 62) / step
  if (interpolate && u >= 0 && u < W - 1 && v >= 0 && v < rows - 1) {
    const x = Math.floor(u), y = Math.floor(v)
    const p = y * W + x
    const a = lerp(heights[p], heights[p + 1], u - x)
    const b = lerp(heights[p + W], heights[p + W + 1], u - x)
    return Math.max(0, lerp(a, b, v - y))
  }
  const i = Math.round(u), j = Math.round(v)
  return i >= 0 && i < W && j >= 0 && j < rows ? Math.max(0, heights[j * W + i]) : 0
}

// Only shade vertices used by the first view. A full grid is reusable for
// every resolution, including interpolated cross sections and GLB exports.
let colors = new Uint8ClampedArray(W * H * 3)
let colorStep = Infinity

// Keep all perimeter walls during camera movement, reducing only the top grid.
function indices(rows, stride = 1, columns = W) {
  const sides = 2 * (columns + rows - 2)
  const cells = Math.ceil((columns - 1) / stride) * Math.ceil((rows - 1) / stride)
  const F = new Uint32Array((cells + sides) * 6)
  let offset = 0
  function quad(a, b, c, d) {
    F[offset++] = a
    F[offset++] = b
    F[offset++] = c
    F[offset++] = c
    F[offset++] = b
    F[offset++] = d
  }
  for (let i = 0; i < columns - 1; i += stride) {
    const left = i * rows,
      right = Math.min(columns - 1, i + stride) * rows
    for (let j = 0; j < rows - 1; j += stride) {
      const end = Math.min(rows - 1, j + stride)
      quad(left + j, right + j, left + end, right + end)
    }
  }
  for (let k = 0; k < sides; k++) {
    const p = columns * rows + 4 * k
    quad(p + 1, p, p + 3, p + 2)
  }
  return F
}

function surface(cut, sample = 1, compare = false) {
  const heights = compare && !cut ? comparisonDem() : dem
  const needed = cut ? 1 : sample
  // Recompute slopes and coastline across the join, with one colour cache.
  if (colors.length !== heights.length * 3) {
    colors = new Uint8ClampedArray(heights.length * 3)
    colorStep = Infinity
  }
  if (needed < colorStep) {
    shadeGrid(colors, heights, W, spacingM, coastDistance(heights, W), needed)
    colorStep = needed
  }
  return triangulate(cut, {
    dem: heights, colors, width: W, height: heights.length / W,
    west: -148, north: -62, step, coords, base: -3.4,
  }, sample, true)
}

// Both grids use kilometres east and south. Only the original overview
// pins the last row to the precomputed, 200 m-spaced profile. The detail
// section must retain the intervening elevations measured in the DEM.
export function triangulate(cut, grid, sample = 1, pinProfile = false) {
  const { dem, colors, width: W, height: H, west, north, step, coords, base } = grid
  const columns = (W - 1) / sample + 1
  const interval = step * sample
  // The north-side section ends exactly on the route at both resolutions.
  const rows = cut
    ? Math.ceil((Math.max(...coords.map((p) => p[1])) - north) / interval) + 1
    : (H - 1) / sample + 1
  const count = columns * rows + 8 * (columns + rows - 2)
  const X = new Float32Array(count),
    Y = new Float32Array(count),
    Z = new Float32Array(count)
  const RGB = new Uint8Array(3 * count)
  let idx = coords.length - 1
  for (let i = 0; i < columns; i++) {
    const x = i * interval + west
    while (idx > 1 && coords[idx - 1][0] < x) idx--
    const a = coords[idx],
      b = coords[idx - 1]
    const t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1)
    const edge = lerp(a[1], b[1], t)
    const onRoute = pinProfile && cut && x >= coords.at(-1)[0] && x <= coords[0][0]
    for (let j = 0; j < rows; j++) {
      const q = i * rows + j
      const y = cut ? lerp(north, edge, j / (rows - 1)) : j * interval + north
      const v = cut ? clamp((y - north) / step, 0, H - 1) : j * sample
      const r = Math.floor(v)
      const f = v - r
      const n = i * sample + r * W
      let h = f ? lerp(dem[n], dem[n + W], f) : dem[n]
      if (onRoute && j === rows - 1) h = lerp(a[3], b[3], t)
      X[q] = x
      Y[q] = y
      Z[q] = Math.max(0, h) / 1000
      for (let k = 0; k < 3; k++) {
        const c = colors[n * 3 + k]
        RGB[q * 3 + k] = f ? lerp(c, colors[(n + W) * 3 + k], f) : c
      }
    }
  }
  const border = []
  for (let i = 0; i < columns; i++) border.push(i * rows)
  for (let j = 1; j < rows; j++) border.push((columns - 1) * rows + j)
  for (let i = columns - 2; i >= 0; i--) border.push(i * rows + rows - 1)
  for (let j = rows - 2; j > 0; j--) border.push(j)
  let cursor = columns * rows
  function side(index, z, color) {
    X[cursor] = X[index]
    Y[cursor] = Y[index]
    Z[cursor] = z
    RGB.set(color, cursor * 3)
    cursor++
  }
  for (let k = 0; k < border.length; k++) {
    const a = border[k],
      b = border[(k + 1) % border.length]
    const face = cut && a % rows === rows - 1 && b % rows === rows - 1
    const top = face ? [192, 170, 133] : [107, 130, 130]
    const bottom = face ? [117, 102, 86] : [66, 91, 102]
    side(a, Z[a], top)
    side(b, Z[b], top)
    side(a, base, bottom)
    side(b, base, bottom)
  }
  return { X, Y, Z, RGB, F: indices(rows, 1, columns), rows, columns, cut }
}
export { surface, indices, spacingM, coords, along, stations }
