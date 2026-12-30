import type { WebMercatorViewport } from '@deck.gl/core'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { terrainHeight } from './mesh.js'
import { route } from './route'

// Schematic, north to south. These are rounded outcrop locations and
// geographic waypoints, not surveyed fault traces. See docs/data-sources.md.
const anchors = {
  istl: [
    [138.30, 35.80], [138.33, 35.78], // 武川付近
    [138.337, 35.641], [138.311, 35.555], // 夜叉神峠・西山温泉
    [138.326, 35.491], [138.345, 35.458], // 新倉露頭・早川
    [138.37, 35.40], [138.38, 35.34], [138.39, 35.26], // 春木川・大城西方・十枚山東側
  ],
  mtl: [
    [138.081, 35.793], [138.067, 35.699], // 溝口・分杭峠
    [138.065, 35.676], [138.060, 35.656], [138.057, 35.639], // 北川・地獄谷・女高
    [138.051, 35.599], [138.035, 35.550], // 塩原・城の腰
    [138.023, 35.514], [138.015, 35.490], // 勘馬沢・安康
    [138.010, 35.482], [137.989, 35.430], // 地蔵峠・程野
    [137.97, 35.39], [137.913, 35.252], // 遠山・青崩峠
  ],
}
type Line = keyof typeof anchors
type Point = [number, number, number]

// Match the surface cut in mesh.js, including its pinned profile elevations.
export function sectionAt(lng: number) {
  let lo = 0, hi = route.length - 1
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1
    if (route[m][1] > lng) lo = m
    else hi = m
  }
  const a = route[lo], b = route[hi]
  const t = (lng - a[1]) / (b[1] - a[1])
  return {
    lat: a[2] + (b[2] - a[2]) * t,
    ground: a[4] + (b[4] - a[4]) * t,
  }
}

export function trace(line: Line) {
  const points = anchors[line]
  const full: Point[] = []
  let cut: Point[] | undefined
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [lng, lat] = points[i]
    // Sample the surface at approximately the 125 m DEM spacing.
    const n = Math.ceil(Math.hypot((lng - x) * 90.87, (lat - y) * 110.95) / 0.125)
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      const u = x + (lng - x) * j / n, v = y + (lat - y) * j / n
      if (!cut && v <= sectionAt(u).lat) {
        const [a, b] = full.at(-1)!
        let lo = 0, hi = 1
        for (let k = 0; k < 24; k++) {
          const t = (lo + hi) / 2
          if (b + (v - b) * t > sectionAt(a + (u - a) * t).lat) lo = t
          else hi = t
        }
        const end = a + (u - a) * lo
        const edge = sectionAt(end)
        cut = [...full, [end, edge.lat, edge.ground]]
      }
      full.push([u, v, terrainHeight(u, v, true)])
    }
  }
  return { full, cut: cut ?? full }
}

export function linePath(points: Point[], project: (p: Point) => number[]) {
  let d = '', start = true
  for (const point of points) {
    const [x, y, z] = project(point)
    // A pitched camera can put part of the trace behind the viewer.
    if (!Number.isFinite(x + y) || (z !== undefined && (z < -1 || z > 1))) {
      start = true
      continue
    }
    d += (start ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1)
    start = false
  }
  return d
}

export const showTrace = (checked: boolean, zoom: number) => checked && zoom <= 10

export function geology(map: MapLibreMap, update: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#geology-options')!
  const button = document.querySelector<HTMLButtonElement>('#geology')!
  button.onclick = () => dialog.showModal()
  const svg = document.querySelector<SVGSVGElement>('#geology-lines')!
  // Keep the same overlay below the railway when Deck is replaced on touch
  // devices or the basemap style is toggled. Never add a layer per mode.
  map.getCanvas().after(svg)
  const lines = (['istl', 'mtl'] as const).map(id => {
    const input = dialog.querySelector<HTMLInputElement>('#' + id)!
    const path = svg.querySelector<SVGPathElement>('#' + id + '-line')!
    const key = button.querySelector<HTMLElement>('.' + id)!
    input.onchange = update
    return { input, path, key, id, points: undefined as ReturnType<typeof trace> | undefined }
  })
  let enabled = false
  button.title = '東海道新幹線と地質構造線の表示設定'
  return (view: WebMercatorViewport, mode: string, height: number) => {
    const active = lines.some(l => l.input.checked)
    if (!active && !enabled) return
    enabled = active
    const hidden = active && !showTrace(true, view.zoom)
    button.classList.toggle('active', active)
    button.classList.toggle('zoomed', hidden)
    const title = hidden ? '地質構造線はズーム10以下で表示します' : '東海道新幹線と地質構造線の表示設定'
    button.title = title
    const project = ([lng, lat, h]: Point) => {
      if (mode !== 'gsi') return view.project([lng, lat, h * height])
      const p = map.project([lng, lat])
      return [p.x, p.y]
    }
    for (const line of lines) {
      const { input, path, key } = line
      key.hidden = !input.checked
      let d = ''
      if (showTrace(input.checked, view.zoom)) {
        const points = line.points ??= trace(line.id)
        d = linePath(mode === 'cut' ? points.cut : points.full, project)
      }
      if (d !== path.getAttribute('d')) path.setAttribute('d', d)
    }
  }
}
