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

// Mark, USGS OFR 92-422, https://pubs.usgs.gov/of/1992/of92-422/
// East/south gradients. Project the surface normal onto four lights at 30°
// and weight by sin²(aspect - azimuth) using the broader slope (ax, ay).
const horizontal = Math.sqrt(3) / 2
const diagonal = horizontal * Math.SQRT1_2
export function hillshade(dx, dy, ax = dx, ay = dy) {
  const sw = Math.max(0, 0.5 + diagonal * (dx - dy))
  const w = Math.max(0, 0.5 + horizontal * dx)
  const nw = Math.max(0, 0.5 + diagonal * (dx + dy))
  const n = Math.max(0, 0.5 + horizontal * dy)
  const length2 = ax * ax + ay * ay
  const light = length2
    ? ((ax + ay) ** 2 * sw + 2 * ay * ay * w + (ax - ay) ** 2 * nw + 2 * ax * ax * n) /
      (4 * length2)
    : (sw + w + nw + n) / 4
  return light / Math.sqrt(1 + dx * dx + dy * dy) - 0.5
}

const shadow = [26, 48, 76]
const sun = [255, 248, 217]
export function tint(out, offset, h, dx, dy, ax = dx, ay = dy, ridge = 0) {
  const color = palette[Math.min(3776, Math.max(0, Math.round(h)))]
  // Increase contrast on gentle slopes and roll off highlights on steep ones.
  const gain = 1.7 + 2.4 / (1 + 16 * (dx * dx + dy * dy))
  const contrast = gain * (1.45 * hillshade(dx, dy, ax, ay) + 0.85 * ridge)
  const tone = contrast / Math.sqrt(1 + contrast * contrast)
  const target = tone < 0 ? shadow : sun
  const amount = Math.abs(tone) * (tone < 0 ? 0.86 : 0.92)
  for (let k = 0; k < 3; k++) out[offset + k] = color[k] + amount * (target[k] - color[k])
}

// Separable 1:4:6:4:1 filter for lighting only. Never blend water or
// missing elevations into land. Reduce smoothing on grids coarser than 32 m.
function smooth(dem, width, strength) {
  const height = dem.length / width
  function pass(src, stride, mx, my) {
    const result = new Float32Array(src)
    for (let y = my; y < height - my; y++) {
      const end = (y + 1) * width - mx
      for (let i = y * width + mx; i < end; i++) {
        const h = src[i]
        if (!(h > 0)) continue
        const a = src[i - 2 * stride], b = src[i - stride]
        const c = src[i + stride], d = src[i + 2 * stride]
        if (a > 0 && b > 0 && c > 0 && d > 0)
          result[i] = h + (a + d + 4 * (b + c) - 10 * h) * (strength / 16)
      }
    }
    return result
  }
  return pass(pass(dem, 1, 2, 0), width, 0, 2)
}

// Both vertex RGB and Terrarium RGBA use the original elevation for colour.
// The broad slope looks up to six cells away, plus two for the filter.
const maxRadius = 6
export const tileMargin = maxRadius + 2
export function shadeGrid(out, dem, width, spacing, coast, sample = 1) {
  const height = dem.length / width
  const channels = out.length / dem.length
  const grid = smooth(dem, width, Math.min(1, 32 / spacing))
  const radius = Math.max(3, Math.min(maxRadius, Math.round(250 / spacing)))
  const half = 0.5 / spacing
  // Sample only the output. Even a coarse preview uses the native slopes.
  for (let y = 0; y < height; y += sample) {
    const ry = Math.min(radius, y, height - y - 1)
    for (let x = 0; x < width; x += sample) {
      const i = y * width + x
      const h = dem[i]
      if (!(h > 0)) {
        if (h <= 0) water(out, i * channels, coast ? coast[i] * spacing : 10500)
        continue
      }
      const rx = Math.min(radius, x, width - x - 1)
      const center = grid[i]
      const left = x > 0 ? grid[i - 1] : 0
      const right = x + 1 < width ? grid[i + 1] : 0
      const up = y > 0 ? grid[i - width] : 0
      const down = y + 1 < height ? grid[i + width] : 0
      const dx = slope(left, center, right) * half
      const dy = slope(up, center, down) * half
      let ax = dx,
        ay = dy,
        ridge = 0
      // Shorten each baseline near a boundary, keeping the other axis intact.
      if (rx) {
        const l = grid[i - rx], r = grid[i + rx]
        if (l > 0 && r > 0) {
          ax = (r - l) * half / rx
          ridge += (2 * center - l - r) / rx
        }
      }
      if (ry) {
        const u = grid[i - ry * width], d = grid[i + ry * width]
        if (u > 0 && d > 0) {
          ay = (d - u) * half / ry
          ridge += (2 * center - u - d) / ry
        }
      }
      tint(out, i * channels, h, 0.7 * dx + 0.3 * ax, 0.7 * dy + 0.3 * ay, ax, ay, ridge * half / 2)
    }
  }
}

// Twice the rise per cell. Use a one-sided difference at water or missing data.
function slope(a, h, b) {
  if (a > 0) return b > 0 ? b - a : 2 * (h - a)
  return b > 0 ? 2 * (b - h) : 0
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
export function decodeTerrarium(px) {
  const heights = new Float32Array(px.length / 4)
  for (let i = 0; i < heights.length; i++)
    heights[i] = px[i * 4 + 3] === 255
      ? px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768
      : NaN
  return heights
}
export function shadeTerrarium(px, z, tileY, width = 512) {
  const heights = decodeTerrarium(px)
  const spacing =
    40075016.686 / (512 * 2 ** z * Math.cosh(Math.PI * (1 - (2 * (tileY + 0.5)) / 2 ** z)))
  shadeGrid(px, heights, width, spacing)
}
