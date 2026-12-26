// Shared terrain and north-side cut for the map and GLB export.
import data from '#model'
import grid from '../../data/terrain.json'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const { route, stops: stations } = data
const { width: W, height: H, spacing_m: spacingM } = grid
const step = spacingM / 1000

function decode(source) {
  const bytes = atob(source)
  const values = new Int16Array(W * H)
  if (bytes.length !== values.byteLength) throw Error('標高データのサイズが不正です')
  for (let i = 0; i < values.length; i++)
    values[i] = bytes.charCodeAt(2 * i) | (bytes.charCodeAt(2 * i + 1) << 8)
  return values
}
const dem = decode(grid.relief)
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
let ramp = [
  [0, 169, 202, 141],
  [80, 137, 186, 127],
  [280, 98, 162, 119],
  [600, 64, 133, 111],
  [1000, 55, 113, 96],
  [1450, 103, 130, 99],
  [1800, 165, 157, 118],
  [2200, 184, 164, 138],
  [2600, 182, 174, 164],
  [3000, 228, 228, 218],
  [3500, 255, 255, 252],
]
const palette = Array.from({ length: 4001 }, (_, h) => {
  let i = 0
  while (i < ramp.length - 2 && h > ramp[i + 1][0]) i++
  let a = ramp[i],
    b = ramp[i + 1]
  return [1, 2, 3].map((k) => lerp(a[k], b[k], clamp((h - a[0]) / (b[0] - a[0]), 0, 1)))
})

const colors = new Uint8ClampedArray(W * H * 3)
for (let j = 0; j < H; j++) {
  for (let i = 0; i < W; i++) {
    const n = i + W * j,
      h = dem[n]
    if (h <= 0) {
      colors[3 * n] = 92
      colors[3 * n + 1] = 174
      colors[3 * n + 2] = 201
      continue
    }
    // Gradients use the actual grid pitch. A little extra contrast brings out ridges.
    const dx = (dem[n + (i < W - 1 ? 1 : 0)] - dem[n - (i ? 1 : 0)]) / spacingM
    const dy = (dem[n + (j < H - 1 ? W : 0)] - dem[n - (j ? W : 0)]) / spacingM
    const shade = 0.48 + (0.72 * (0.79 + 0.5 * dx + 0.36 * dy)) / Math.sqrt(1 + dx * dx + dy * dy)
    const c = palette[h]
    colors[n * 3] = c[0] * shade
    colors[n * 3 + 1] = c[1] * shade + 4
    colors[n * 3 + 2] = c[2] * shade + 7
  }
}

// Keep all perimeter walls during camera movement, reducing only the top grid.
function indices(rows, stride = 1) {
  const sides = 2 * (W + rows - 2)
  const cells = Math.ceil((W - 1) / stride) * Math.ceil((rows - 1) / stride)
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
  for (let i = 0; i < W - 1; i += stride) {
    const left = i * rows,
      right = Math.min(W - 1, i + stride) * rows
    for (let j = 0; j < rows - 1; j += stride) {
      const end = Math.min(rows - 1, j + stride)
      quad(left + j, right + j, left + end, right + end)
    }
  }
  for (let k = 0; k < sides; k++) {
    const p = W * rows + 4 * k
    quad(p + 1, p, p + 3, p + 2)
  }
  return F
}

function surface(cut) {
  // The north-side section ends exactly on the route. Avoid stretching any
  // north-south interval beyond one DEM cell, even near Nagoya.
  const rows = cut ? Math.ceil((62 + Math.max(...coords.map((p) => p[1]))) / step) + 1 : H
  const count = W * rows + 8 * (W + rows - 2)
  const X = new Float32Array(count),
    Y = new Float32Array(count),
    Z = new Float32Array(count)
  const RGB = new Uint8Array(3 * count)
  let idx = coords.length - 1
  for (let i = 0; i < W; i++) {
    const x = i * step - 148
    while (idx > 1 && coords[idx - 1][0] < x) idx--
    const a = coords[idx],
      b = coords[idx - 1]
    const t = clamp((x - a[0]) / (b[0] - a[0]), 0, 1)
    const edge = lerp(a[1], b[1], t)
    const onRoute = cut && x >= coords.at(-1)[0] && x <= coords[0][0]
    for (let j = 0; j < rows; j++) {
      const q = i * rows + j
      const y = cut ? lerp(-62, edge, j / (rows - 1)) : j * step - 62
      const v = (y + 62) / step,
        r = Math.min(H - 2, Math.floor(v)),
        f = v - r
      const n = i + r * W
      let h = lerp(dem[n], dem[n + W], f)
      if (onRoute && j === rows - 1) h = lerp(a[3], b[3], t)
      X[q] = x
      Y[q] = y
      Z[q] = Math.max(0, h) / 1000
      for (let k = 0; k < 3; k++)
        RGB[q * 3 + k] = lerp(colors[n * 3 + k], colors[(n + W) * 3 + k], f)
    }
  }
  const border = []
  for (let i = 0; i < W; i++) border.push(i * rows)
  for (let j = 1; j < rows; j++) border.push((W - 1) * rows + j)
  for (let i = W - 2; i >= 0; i--) border.push(i * rows + rows - 1)
  for (let j = rows - 2; j > 0; j--) border.push(j)
  let cursor = W * rows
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
    side(a, -3.4, bottom)
    side(b, -3.4, bottom)
  }
  return { X, Y, Z, RGB, F: indices(rows), rows }
}
export { surface, indices, spacingM, coords, along, stations }
