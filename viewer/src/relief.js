// One hypsometric scale for the WebGL mesh, exported GLB and Terrarium tiles.
const ramp = [
  [0, 123, 184, 65],
  [100, 143, 191, 83],
  [250, 179, 196, 134],
  [450, 201, 193, 161],
  [700, 187, 172, 144],
  [1100, 177, 149, 102],
  [1550, 170, 126, 60],
  [2150, 185, 132, 53],
  [2750, 220, 169, 82],
  [3250, 238, 204, 146],
  [3776, 255, 253, 241],
]
export const elevationGradient =
  'linear-gradient(90deg,' +
  ramp
    .map(([m, r, g, b]) => 'rgb(' + [r, g, b].join(',') + ') ' + (100 * m) / 3776 + '%')
    .join(',') +
  ')'

const palette = Array.from({ length: 3777 }, (_, h) => {
  let index = 1
  while (h > ramp[index][0]) index++
  const a = ramp[index - 1],
    b = ramp[index]
  return [1, 2, 3].map((k) => a[k] + ((b[k] - a[k]) * (h - a[0])) / (b[0] - a[0]))
})

// Lighting from the northwest. Gradients are eastward and southward.
export function tint(out, offset, h, dx, dy) {
  const c = palette[Math.min(3776, Math.max(0, Math.round(h)))]
  const light = (0.78 + 0.47 * dx + 0.39 * dy) / Math.sqrt(1 + dx * dx + dy * dy)
  const shade = 0.43 + 0.74 * light
  const highlight = Math.max(0, shade - 1) * 110
  for (let k = 0; k < 3; k++) out[offset + k] = c[k] * shade + highlight
}

// Two-pass distance to land, in grid cells. Coastal tint is not bathymetry.
export function coastDistance(dem, w) {
  const d = new Float32Array(dem.length)
  for (let i = 0; i < d.length; i++) {
    if (dem[i] > 0) continue
    const west = i % w !== 0
    d[i] = Math.min(
      west ? d[i - 1] + 1 : Infinity,
      i >= w ? d[i - w] + 1 : Infinity,
      west && i >= w ? d[i - w - 1] + Math.SQRT2 : Infinity,
      (i + 1) % w && i >= w ? d[i - w + 1] + Math.SQRT2 : Infinity
    )
  }
  for (let i = d.length - 1; i >= 0; i--) {
    if (!d[i]) continue
    const east = (i + 1) % w !== 0,
      south = i + w < d.length
    d[i] = Math.min(
      d[i],
      east ? d[i + 1] + 1 : Infinity,
      south ? d[i + w] + 1 : Infinity,
      east && south ? d[i + w + 1] + Math.SQRT2 : Infinity,
      i % w && south ? d[i + w - 1] + Math.SQRT2 : Infinity
    )
  }
  return d
}
export function water(out, offset, metres) {
  const t = Math.max(0, 1 - metres / 10500)
  out[offset] = 83 + 87 * t
  out[offset + 1] = 194 + 28 * t
  out[offset + 2] = 242 + 8 * t
}
// Differentiate *decoded heights*, never blend the raw RGB encoding into a map.
export function shadeTerrarium(px, z, tileY) {
  const heights = new Float32Array(512 * 512)
  for (let i = 0; i < heights.length; i++)
    heights[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768
  const spacing =
    40075016.686 / (512 * 2 ** z * Math.cosh(Math.PI * (1 - (2 * (tileY + 0.5)) / 2 ** z)))
  for (let i = 0; i < heights.length; i++) {
    const col = i % 512,
      row = i >> 9
    const left = Math.min(col, 2),
      right = Math.min(511 - col, 2)
    const up = Math.min(row, 2),
      down = Math.min(511 - row, 2)
    const dx = (heights[i + right] - heights[i - left]) / ((right + left) * spacing)
    const dy = (heights[i + 512 * down] - heights[i - 512 * up]) / ((down + up) * spacing)
    if (heights[i] <= 0) water(px, i * 4, 10500)
    else tint(px, i * 4, heights[i], dx, dy)
  }
}
