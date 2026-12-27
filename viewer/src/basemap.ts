import { shadeTerrarium } from './relief.js'
import * as ml from 'maplibre-gl'
import worker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw'
import { Protocol } from 'pmtiles'
import pale from './pale.json'
import { sections, railColors, route, stations, type Sample } from './route'

export const archives = document.documentElement.dataset.archives === 'true'
export const maximum = 16
const bounds: [number, number, number, number] = [135.01, 32.41, 140.62, 36.59]
const protocol = new Protocol()
ml.addProtocol('pmtiles', protocol.tile)
ml.setWorkerUrl(URL.createObjectURL(new Blob([worker], { type: 'text/javascript' })))

// The local archive and the public endpoint use the same lossless Terrarium encoding.
// Keep a small compressed cache shared between terrain and shaded relief requests.
type Tile = { blob: Blob; level: number }
const cache = new Map<string, Promise<Tile>>()
function load(z: number, x: number, y: number): Promise<Tile> {
  const path = z + '/' + x + '/' + y
  const existing = cache.get(path)
  if (existing) return existing
  const url = archives ? '/tiles/dem/' + path : 'https://tiles.mapterhorn.com/' + path + '.webp'
  const task: Promise<Tile> = fetch(url)
    .then(async (r) => {
      if ((r.status === 204 || r.status === 404) && z > 0) return load(z - 1, x >> 1, y >> 1)
      if (!r.ok || r.status === 204) throw Error('DEM ' + path + ' HTTP ' + r.status)
      return { blob: await r.blob(), level: z }
    })
    .catch((e) => {
      cache.delete(path)
      throw e
    })
  cache.set(path, task)
  if (cache.size > 100) cache.delete(cache.keys().next().value!)
  return task
}

ml.addProtocol('chuo', async ({ url }, controller) => {
  const [, kind, z, x, y] = /^chuo:\/\/(shade|dem)\/(\d+)\/(\d+)\/(\d+)/.exec(url)!
  const { blob, level } = await load(+z, +x, +y)
  controller.signal.throwIfAborted()
  if (kind === 'dem' && level === +z) return { data: await blob.arrayBuffer() }
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' })
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const scale = 2 ** (+z - level)
  // Crop the corresponding sub-tile when the DEM is missing at this level.
  // Nearest sampling preserves channel carries in the encoded elevations.
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(
    bitmap,
    ((+x % scale) * 512) / scale,
    ((+y % scale) * 512) / scale,
    512 / scale,
    512 / scale,
    0,
    0,
    512,
    512
  )
  bitmap.close()
  if (kind === 'shade') {
    const image = ctx.getImageData(0, 0, 512, 512)
    shadeTerrarium(image.data, +z, +y)
    ctx.putImageData(image, 0, 0)
  }
  return { data: await createImageBitmap(canvas) }
})

export async function centerLevel(map: ml.Map) {
  const z = Math.min(maximum, Math.max(0, Math.round(map.getZoom())))
  const p = ml.MercatorCoordinate.fromLngLat(map.getCenter())
  const tile = await load(z, Math.floor(p.x * 2 ** z), Math.floor(p.y * 2 ** z))
  return tile.level
}

const labels = (layer: ml.LayerSpecification) => layer.type === 'symbol'
const ids: string[] = []
function setup(map: ml.Map) {
  const style = pale as unknown as ml.StyleSpecification
  if (!archives) {
    map.setGlyphs(style.glyphs)
    map.setSprite(style.sprite as string)
  }
  const v = style.sources.v as ml.VectorSourceSpecification
  map.addSource('v', {
    ...v,
    bounds,
    minzoom: 4,
    tiles: archives ? [location.origin + '/tiles/vector/{z}/{x}/{y}'] : v.tiles,
  })
  map.addSource('dem', {
    type: 'raster-dem',
    encoding: 'terrarium',
    tileSize: 512,
    maxzoom: maximum,
    bounds,
    tiles: ['chuo://dem/{z}/{x}/{y}'],
  })
  map.addSource('shade', {
    type: 'raster',
    tileSize: 512,
    maxzoom: maximum,
    bounds,
    tiles: ['chuo://shade/{z}/{x}/{y}'],
  })
  map.addSource('photo', {
    type: 'raster',
    tileSize: 256,
    minzoom: 14,
    maxzoom: 18,
    bounds,
    tiles: ['https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg'],
  })
  const layers = style.layers.filter((l) => l.layout?.visibility !== 'none')
  // Native MapLibre blending runs below the annotation symbols.
  const add = (layer: ml.LayerSpecification) => {
    if (archives && layer.type === 'symbol' && layer.layout) {
      // Offline glyphs are rasterized from system fonts. No external icon sprite is bundled.
      if (!layer.layout['text-field']) return
      delete layer.layout['icon-image']
    }
    ids.push(layer.id)
    map.addLayer(layer)
  }
  for (const l of layers) if (!labels(l)) add(l)
  map.addLayer({
    id: 'photo',
    type: 'raster',
    source: 'photo',
    minzoom: 14,
    layout: { visibility: 'none' },
  })
  add({
    id: 'shaded-relief',
    type: 'raster',
    source: 'shade',
    paint: {
      'raster-layer-blend': 'multiply',
      'raster-opacity': 0.85,
      'raster-opacity-transition': { duration: 0, delay: 0 },
      'raster-fade-duration': 0,
    },
  })
  for (const l of layers) if (labels(l)) add(l)
  map.addSource('rail', {
    type: 'geojson',
    data: {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: route.map((p) => p.slice(1, 3)),
      },
    },
  })
  map.addSource('above-rail', {
    type: 'geojson',
    data: {
      type: 'MultiLineString',
      coordinates: sections.filter((s) => !s.below).map((s) => s.points.map((p) => [p[1], p[2]])),
    },
  })
  map.addSource('stops', {
    type: 'geojson',
    data: {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'MultiPoint',
        coordinates: stations.map((s) => s.point.slice(1, 3)),
      },
    },
  })
  map.addSource('focus', {
    type: 'geojson',
    data: { type: 'Point', coordinates: route[0].slice(1, 3) },
  })
  for (const [id, width, color] of [
    ['outline', 6, '#fff'],
    ['track', 3.4, '#df304e'],
  ] as const) {
    add({
      id,
      source: 'rail',
      type: 'line',
      layout: { 'line-join': 'round' },
      // Terrain tiles can retain the first frame of a colour transition.
      paint: {
        'line-width': width,
        'line-color': color,
        'line-color-transition': { duration: 0, delay: 0 },
      },
    })
  }
  add({
    id: 'above',
    type: 'line',
    source: 'above-rail',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': railColors.above, 'line-width': 3.4 },
  })
  for (const id of ['stops', 'focus']) {
    const focus = id === 'focus'
    add({
      id,
      source: id,
      type: 'circle',
      paint: {
        'circle-radius': focus ? 7 : 5,
        'circle-color': focus ? '#df304e' : '#fff',
        'circle-stroke-color': focus ? '#fff' : '#18364d',
        'circle-stroke-width': 2,
      },
    })
  }
}

export function showBasemap(map: ml.Map, show: boolean, photo: boolean) {
  if (!map.getSource('v')) {
    if (!show) return
    setup(map)
  }
  for (const id of ids) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none')
  map.setLayoutProperty('photo', 'visibility', show && photo ? 'visible' : 'none')
  map.setTerrain(show ? { source: 'dem', exaggeration: 1 } : null)
}

export function paintRail(map: ml.Map, split: boolean) {
  map.setPaintProperty('track', 'line-color', split ? railColors.below : railColors.red)
  map.setLayoutProperty('above', 'visibility', split ? 'visible' : 'none')
}

export function focusPoint(map: ml.Map, p: Sample) {
  const source = map.getSource<ml.GeoJSONSource>('focus')
  source?.setData({ type: 'Point', coordinates: p.slice(1, 3) })
}
