import type { WebMercatorViewport } from '@deck.gl/core'
import type { Map as MapLibreMap } from 'maplibre-gl'
import data from '../../data/tokaido.json'
import { terrainHeight } from './mesh.js'
import { linePath } from './geology'

type Point = [number, number, number]

// Heights are sampled from the map, including across tunnelled mountains.
// Keep the N02 vertices and subdivide long spans at the overview DEM spacing.
export function groundTrace() {
  const points: Point[] = []
  const { coordinates } = data
  for (let i = 1; i < coordinates.length; i++) {
    const [x, y] = coordinates[i - 1], [lng, lat] = coordinates[i]
    const n = Math.ceil(Math.hypot((lng - x) * 90.87, (lat - y) * 110.95) / 0.125)
    for (let j = i === 1 ? 0 : 1; j <= n; j++) {
      const u = x + (lng - x) * j / n, v = y + (lat - y) * j / n
      points.push([u, v, terrainHeight(u, v, true, true)])
    }
  }
  return points
}

// Use the same SVG plane as the geology traces, below the interactive route.
// Reuse the projected path while the selected kilometre or playback changes.
export function comparisonTrace(path: SVGPathElement) {
  let full: Point[] | undefined
  let key = ''
  return (view: WebMercatorViewport, enabled: boolean, factor: number) => {
    const { width, height, latitude, longitude, zoom, pitch, bearing } = view
    const next = enabled ? [width, height, latitude, longitude, zoom, pitch, bearing, factor].join() : ''
    if (next === key) return
    key = next
    const d = enabled
      ? linePath(full ??= groundTrace(), ([x, y, h]) => view.project([x, y, h * factor]))
      : ''
    path.setAttribute('d', d)
  }
}

// On the pale map, let MapLibre drape the line on its native DEM. Insert
// both strokes below the Linear rail and its pick markers, once per style.
export function comparisonLayers(map: MapLibreMap, enabled: boolean) {
  if (!map.getSource('tokaido')) {
    if (!enabled) return
    map.addSource('tokaido', {
      type: 'geojson',
      data: { type: 'LineString', coordinates: data.coordinates },
    })
    for (const [id, width, color] of [
      ['tokaido-border', 5, '#40321d'],
      ['tokaido-track', 2.8, '#ffd35c'],
    ] as const) {
      map.addLayer({
        id, type: 'line', source: 'tokaido',
        layout: { 'line-join': 'round' },
        paint: {
          'line-width': width,
          'line-color': color,
          ...(id === 'tokaido-track' ? { 'line-dasharray': [3, 1.8] } : {}),
        },
      }, 'outline')
    }
    return
  }
  for (const id of ['tokaido-border', 'tokaido-track'])
    map.setLayoutProperty(id, 'visibility', enabled ? 'visible' : 'none')
}

// The optional grid spans 296 × 148 km. Allow for perspective along its
// southern edge and reserve space for the bottom controls on narrow screens.
export function comparisonCamera(w: number, h: number, mode: string, landscape: boolean) {
  const pitch = mode === 'cut' ? 64 : mode === '3d' ? 47 : 0
  const mobile = w <= 680 && !landscape
  const bottom = mobile ? (mode === 'gsi' ? 104 : 78) : 34
  const top = landscape ? 62 : mode === 'top' ? 58 : w <= 1010 ? 96 : 76
  const usable = Math.max(84, h - top - bottom)
  const pixels = Math.min(w * 0.92 / 296, usable / (pitch ? 115 : 148))
  const scale = pixels / (1 + pixels * 74 * Math.sin(pitch * Math.PI / 180) / (1.5 * h))
  const zoom = Math.max(5, Math.log2(scale * 40075 * Math.cos(35.26 * Math.PI / 180) / 512))
  const shift = Math.max(-12, Math.min(14, (top - bottom) / (2 * scale)))
  const latitude = 35.26 + shift / 110.95
  return { center: [138.31, latitude] as [number, number], zoom, bearing: 0, pitch }
}
