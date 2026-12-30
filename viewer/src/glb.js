import { surface, spacingM, coords, along, stations } from './mesh.js'
// Generate glTF 2.0 binary with separate terrain, track and station meshes.
export function makeGLB(cut, factor, credit, modelInfo, detail) {
  const grid = detail?.grid
  const meta = {
    asset: { version: '2.0', generator: 'Chuo Linear 3D', copyright: credit },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    buffers: [],
    bufferViews: [],
    accessors: [],
    materials: [],
    extras: {
      origin_lon: grid?.origin.lng ?? 138.31,
      origin_lat: grid?.origin.lat ?? 35.37,
      km_per_unit: 1,
      vertical_exaggeration: factor,
      terrain_grid_m: grid ? grid.step * 1000 : spacingM,
      ...(grid && {
        width_m: -2000 * grid.west,
        source_zooms: grid.levels,
        center_zoom: grid.centerLevel,
        source_tiles_3x3: grid.sourceTiles,
        km_from_shinagawa: grid.selected[4],
        projection: 'Web Mercator scaled to ground metres at origin',
        extent: cut ? 'north of schematic alignment' : 'square',
      }),
      axes: '+X east, +Z south, +Y up',
      marker_sizes: 'symbolic',
      source: modelInfo,
    },
  }
  const parts = []
  let size = 0
  function storeArray(arr, num, type, options = {}) {
    const i = meta.bufferViews.length
    meta.bufferViews.push({
      buffer: 0,
      byteOffset: size,
      byteLength: arr.byteLength,
      target: num === 1 ? 34963 : 34962,
    })
    meta.accessors.push({
      bufferView: i,
      componentType: type,
      count: arr.length / num,
      type: num === 1 ? 'SCALAR' : 'VEC' + num,
      ...options,
    })
    parts.push(arr)
    size += arr.byteLength
    return i
  }
  function add(name, pos, tri, col, base, emissive = [0, 0, 0]) {
    let min = [Infinity, Infinity, Infinity],
      max = min.map((v) => -v)
    for (let i = 0; i < pos.length; i++) {
      let k = i % 3
      min[k] = Math.min(min[k], pos[i])
      max[k] = Math.max(max[k], pos[i])
    }
    let attr = {
      POSITION: storeArray(pos instanceof Float32Array ? pos : new Float32Array(pos), 3, 5126, {
        min,
        max,
      }),
    }
    if (col) attr.COLOR_0 = storeArray(col, 4, 5121, { normalized: true })
    let n = meta.meshes.length
    meta.materials.push({
      name,
      doubleSided: true,
      pbrMetallicRoughness: {
        baseColorFactor: [...base, 1],
        metallicFactor: 0,
        roughnessFactor: 0.87,
      },
      emissiveFactor: emissive,
    })
    meta.meshes.push({
      name,
      primitives: [
        {
          attributes: attr,
          indices: storeArray(tri instanceof Uint32Array ? tri : new Uint32Array(tri), 1, 5125),
          material: n,
        },
      ],
    })
    meta.nodes.push({ mesh: n, name })
    meta.scenes[0].nodes.push(n)
  }
  let { X, Y, Z, F, RGB } = detail?.mesh ?? surface(cut),
    P = new Float32Array(X.length * 3),
    color = new Uint8Array(X.length * 4)
  const linear = Uint8Array.from({ length: 256 }, (_, c) =>
    Math.round(255 * Math.pow(c / 255, 2.2))
  )
  for (let i = 0; i < X.length; i++) {
    P[3 * i] = X[i]
    P[3 * i + 1] = !grid && Z[i] < 0 ? Z[i] : Z[i] * factor
    P[3 * i + 2] = Y[i]
    for (let k = 0; k < 3; k++) color[4 * i + k] = linear[RGB[3 * i + k]]
    color[4 * i + 3] = 255
  }
  let tri = F.slice()
  for (let i = 0; i < tri.length; i += 3) {
    let a = tri[i]
    tri[i] = tri[i + 1]
    tri[i + 1] = a
  }
  add(cut ? '地形・北側断面' : grid ? '地形・詳細' : '地形・全体', P, tri, color, [1, 1, 1])
  function tube(name, points, radius, base, emission) {
    let pos = [],
      idx = [],
      rings = 12
    for (let i = 0; i < points.length; i++) {
      let [x, h, z] = points[i],
        a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)],
        angle = Math.atan2(b[2] - a[2], b[0] - a[0])
      for (let j = 0; j < rings; j++) {
        let phi = (j * 2 * Math.PI) / rings,
          u = radius * Math.cos(phi),
          v = radius * Math.sin(phi)
        pos.push(x - u * Math.sin(angle), h + v, z + u * Math.cos(angle))
        if (i) {
          let m = i * rings + j,
            n = i * rings + ((j + 1) % rings)
          idx.push(m - rings, m, n, n, n - rings, m - rings)
        }
      }
    }
    for (let j = 1; j < rings - 1; j++) {
      let e = (points.length - 1) * rings
      idx.push(0, j, j + 1, e, e + j + 1, e + j)
    }
    add(name, pos, idx, null, base, emission)
  }
  tube(
    '中央新幹線・概略線形',
    (grid?.coords ?? coords).map(([x, z, h]) => [x, (h / 1000) * factor, z]),
    grid ? 0.004 : 0.42,
    [0.92, 0.014, 0.05],
    [0.51, 0.008, 0.025]
  )
  const stops = grid?.stops ?? stations.map(([name, k]) => ({ name, coord: along(k) }))
  stops.forEach(({ name, coord }) => {
    let [x, z, h] = coord,
      m = h * 0.001 * factor
    let p = [],
      f = [],
      r = grid ? 0.012 : 1.08
    for (let i = 0; i <= 10; i++)
      for (let j = 0; j < 16; j++) {
        let a = (i * Math.PI) / 10,
          b = (j * Math.PI) / 8
        p.push(
          x + r * Math.sin(a) * Math.cos(b),
          m + r * Math.cos(a),
          z + r * Math.sin(a) * Math.sin(b)
        )
        if (i) {
          let u = i * 16 + j,
            v = i * 16 + ((j + 1) % 16)
          f.push(u - 16, v - 16, u, v - 16, v, u)
        }
      }
    add(name + '駅', p, f, null, [0.96, 0.96, 1], [0.21, 0.22, 0.25])
  })
  meta.buffers.push({ byteLength: size })
  const json = new TextEncoder().encode(JSON.stringify(meta)),
    jlen = (json.length + 3) & ~3
  const out = new Uint8Array(28 + jlen + size)
  new Uint32Array(out.buffer, 0, 5).set([0x46546c67, 2, out.length, jlen, 0x4e4f534a])
  out.fill(32, 20, 20 + jlen)
  out.set(json, 20)
  new Uint32Array(out.buffer, 20 + jlen, 2).set([size, 0x004e4942])
  let off = 28 + jlen
  for (let arr of parts) {
    out.set(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), off)
    off += arr.byteLength
  }
  return out
}
