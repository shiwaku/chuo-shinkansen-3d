import { placeNames, overlaps } from './places'
import { elevationGradient } from './relief.js'
import { archives, paintRail, centerLevel, focusPoint, maximum, showBasemap } from './basemap'
import model from '#model'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { WebMercatorViewport } from '@deck.gl/core'
import { atKm, position, lengthKm, route, stations } from './route'
import { createOverlay } from './layers'
import { screenRoute } from './screen-route'
import { profile } from './profile'
import { terrain } from './terrain'
import { openDetail } from './detail'
import { geology } from './geology'
import { comparisonCamera, comparisonLayers, comparisonTrace } from './tokaido'
import { setupExports, local } from './exports'
import './style.css'

const el = (id: string) => document.getElementById(id)!
const canLoadTiles = () => archives || navigator.onLine
function hashMode(params = new URLSearchParams(location.hash.slice(1))) {
  const value = params.get('mode')
  if (value === 'gsi' && !canLoadTiles()) return '3d'
  return value === 'cut' || value === 'top' || value === 'gsi' ? value : '3d'
}
const state = { cut: false, flat: false, height: 14, compare: false }
let split = true
el('ramp').querySelector('i')!.style.backgroundImage = elevationGradient
const start = local ? 148.4 : 144.6
let km = start,
  mode: string = hashMode(),
  playing = false,
  first = true
let frame = 0,
  last = 0
const isOnlineMap = () => mode === 'gsi'
const factor = () => (isOnlineMap() || state.flat ? 0 : state.height)
const mapEl = el('map')

// Standalone HTML and the local archive server must never install a worker.
if (
  document.querySelector('link[rel="manifest"]') &&
  location.protocol !== 'file:' &&
  !archives &&
  'serviceWorker' in navigator
) {
  navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    .then(() => { el('offline-ready').hidden = false })
    .catch(() => console.warn('オフライン起動の準備ができませんでした。'))
}

setupExports(state)
try {
  document.documentElement.classList.toggle(
    'dark',
    (localStorage.getItem('theme') ||
      (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')) === 'dark'
  )
} catch {
  /* Some file: origins disable storage. */
}

if (import.meta.env.DEV) {
  el('licenses').textContent = '配布ビルドには使用ライブラリのライセンスが含まれます。'
}
const shortScreen = matchMedia('(max-height: 540px) and (orientation: landscape)')
const compact = matchMedia('(max-height: 540px) and (orientation: landscape), (max-height: 525px)')
const togglePlot = el('toggle-plot')
function expandPlot(open: boolean) {
  togglePlot.setAttribute('aria-expanded', String(open))
  el('panel').classList.toggle('collapsed', !open)
  el('plot').hidden = !open
}
expandPlot(!compact.matches)
compact.addEventListener('change', () => expandPlot(!compact.matches))
togglePlot.onclick = () => expandPlot(el('plot').hidden)

const chart = profile(el('plot') as HTMLCanvasElement, seek, () => split)
el('line-style').onclick = () => {
  split = !split
  el('line-style').setAttribute('aria-pressed', String(split))
  if (isOnlineMap() && map.getLayer('track')) paintRail(map, split)
  chart.resize()
  display(km)
}
el('theme').onclick = () => {
  const dark = document.documentElement.classList.toggle('dark')
  try {
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  } catch {
    /* optional */
  }
  chart.resize()
}

function showStatus(message = '') {
  el('status').hidden = !message
  el('status').textContent = message
}

function initMap() {
  try {
    return new maplibregl.Map({
      container: mapEl,
      style: { version: 8, sources: {}, layers: [] },
      ...overviewOptions(),
      hash: 'map',
      minZoom: 5,
      pixelRatio: Math.min(devicePixelRatio, 2),
      maxZoom: isOnlineMap() ? 18 : 11,
      maxPitch: 75,
      renderWorldCopies: false,
      attributionControl: false,
      canvasContextAttributes: { antialias: true },
    })
  } catch (e) {
    showStatus('地形の表示には WebGL 2 が必要です。ブラウザのグラフィック設定を確認してください。')
    throw e
  }
}
// Check before MapLibre handles the hash. An unusable camera should fit the
// whole line, not leave the previous (possibly highly zoomed) camera in place.
function readView(params = new URLSearchParams(location.hash.slice(1))) {
  const parts = params.get('map')?.split('/') ?? []
  const [zoom, lat, lng, bearing = 0, pitch = 0] = parts.map(Number)
  const online = params.get('mode') === 'gsi'
  const valid = (!online || canLoadTiles()) && parts.length >= 3 && parts.length <= 5 &&
    parts.every((v) => v.trim() && Number.isFinite(Number(v))) &&
    zoom >= 5 && zoom <= (online ? 18 : 11) && Math.abs(lat) <= 85.05113 &&
    Math.abs(lng) <= 180 && Math.abs(bearing) <= 180 && pitch >= 0 && pitch <= 75
  const raw = params.get('km')?.trim()
  const distance = Number(raw)
  // Older detail URLs only recorded the camera centred on the selected sample.
  const selected = raw && Number.isFinite(distance) && distance >= 0 && distance <= lengthKm
    ? atKm(distance)[0]
    : online && zoom >= 14
      ? route.find((p) => Math.abs(p[1] - lng) < 0.00001 && Math.abs(p[2] - lat) < 0.00001)?.[0]
      : undefined
  km = selected ?? start
  first = selected === undefined
  if (!valid && params.has('map')) {
    params.delete('map')
    history.replaceState(history.state, '', '#' + params)
  }
  return valid
}
function saveSelection() {
  const params = new URLSearchParams(location.hash.slice(1))
  const distance = atKm(km)[0].toFixed(1)
  if (first || params.get('km') === distance) return
  params.set('km', distance)
  history.replaceState(history.state, '', '#' + params.toString().replaceAll('%2F', '/'))
}
const hasInitialView = readView()
// Register before MapLibre so an in-page link to Z16 first lifts the 3D zoom limit.
let ready = false
window.addEventListener('hashchange', (event) => {
  if (!ready) return
  const requested = new URLSearchParams(new URL(event.newURL).hash.slice(1))
  const next = hashMode(requested)
  pause(false)
  const hasView = readView(requested)
  if (next !== mode || !hasView) setMode(next, !hasView)
  else display(km)
  // Lowering the zoom limit can write a temporary Z11 camera on moveend.
  // MapLibre reads the hash next. Give it the validated link, including
  // the absence of a camera when the requested view fell back to overview.
  requested.set('mode', next)
  const hash = '#' + requested.toString().replaceAll('%2F', '/')
  if (location.hash !== hash) history.replaceState(history.state, '', hash)
})
const map = initMap()
let railway: ReturnType<typeof createOverlay> | undefined
let screenRail: ReturnType<typeof screenRoute> | undefined
let useScreen = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0

function switchToScreen() {
  if (isOnlineMap() || screenRail) return
  useScreen = true
  if (railway) {
    map.removeControl(railway.overlay)
    railway = undefined
  }
  screenRail = screenRoute(map.getCanvasContainer())
  screenRail.draw(viewport(), atKm(km), factor(), split)
}

// A device can reclaim the overlay alone while the terrain stays visible.
mapEl.addEventListener('webglcontextlost', (event) => {
  // Unbind the DEM before MapLibre snapshots the style. Restoring terrain
  // with the old render textures can produce a black tile grid.
  if (ready && event.target === map.getCanvas() && isOnlineMap()) map.setTerrain(null)
  if (event.target instanceof HTMLCanvasElement && event.target.id === 'deckgl-overlay') {
    queueMicrotask(switchToScreen)
  }
}, true)
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }))
map.addControl(new maplibregl.FullscreenControl({ container: document.body }))
map.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 100 }), 'bottom-left')

const drawGeology = geology(map, layoutLabels)
const drawComparison = comparisonTrace(document.querySelector<SVGPathElement>('#tokaido-line')!)
const compareInput = el('tokaido') as HTMLInputElement
function setComparison(enabled: boolean) {
  state.compare = compareInput.checked = enabled
  el('comparison-key').hidden = el('comparison-export').hidden = !enabled
  if (!ready) return
  comparisonLayers(map, enabled && isOnlineMap())
  // Resizing after the legend changes also refits an unmodified overview.
  map.resize()
  map.triggerRepaint()
  layoutLabels()
}
compareInput.onchange = () => setComparison(compareInput.checked)
el('hide-tokaido').onclick = () => {
  setComparison(false)
  el('geology').focus()
}
const layoutPlaces = placeNames(el('labels'))
const labels = stations.map(({ name, km }, i) => {
  const node = document.createElement('button')
  node.textContent = name + '駅'
  node.className = 'station' + (i === 0 || i === stations.length - 1 ? ' end' : '')
  node.onclick = () => seek(km)
  el('labels').append(node)
  return node
})

function viewport() {
  const { lng, lat } = map.getCenter()
  return new WebMercatorViewport({
    longitude: lng,
    latitude: lat,
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    width: mapEl.clientWidth,
    height: mapEl.clientHeight,
  })
}

function screen(view: WebMercatorViewport, point: (typeof route)[number]) {
  if (!isOnlineMap()) return view.project(position(point, factor()))
  const { x, y } = map.project([point[1], point[2]])
  return [x, y]
}
function layoutLabels() {
  const view = viewport()
  drawGeology(view, mode, factor())
  drawComparison(view, state.compare && !isOnlineMap(), factor())
  screenRail?.draw(view, atKm(km), factor(), split)
  const small = view.width < 680 || view.height < 245
  const vertical = view.width >= 840 && view.height >= 355
  el('labels').classList.toggle('vertical', vertical)
  // Keep the whole label clickable, including on short landscape displays.
  const origin = mapEl.getBoundingClientRect()
  const blockers = document.querySelectorAll<HTMLElement>(
    '#tools,#views,#ramp,#dem-info,#credit,.maplibregl-ctrl-group,.maplibregl-ctrl-scale'
  )
  const boxes = Array.from(blockers, (node) => node.getBoundingClientRect())
    .filter((box) => box.width && box.height)
    .map((box) => ({
      x: box.left - origin.left,
      y: box.top - origin.top,
      w: box.width,
      h: box.height,
    }))
  const points = stations.map((s) => screen(view, s.point))
  for (const [x, y] of points) boxes.push({ x: x - 6, y: y - 6, w: 12, h: 12 })
  for (const [i, [x, y]] of points.entries()) {
    const node = labels[i]
    node.hidden = x < 0 || x > view.width || y < 0 || y > view.height
    if (node.hidden) continue
    const w = node.offsetWidth,
      h = node.offsetHeight
    const centered = Math.max(3, Math.min(x - w / 2, view.width - w - 3))
    const preferred =
      (small ? 18 : 34) + ([3, 4].includes(i) && !isOnlineMap() ? (small ? 14 : 26) : 0)
    const gaps = vertical
      ? [5, 15, h + 8]
      : [preferred, 12, 6, preferred + h + 4, preferred + 2 * (h + 4)]
    const offsets = gaps.flatMap((gap) =>
      vertical ? [gap + 5, -gap - h - 5] : [-gap - h - 5, gap + 5]
    )
    const candidates = [centered, x - w + 5, x - 5].flatMap((left) =>
      offsets.map((offset) => ({ left, offset, top: y + offset }))
    )
    const placement = candidates.find(({ left, top }) => {
      return (
        left >= 3 &&
        left + w <= view.width - 3 &&
        top >= 3 &&
        top + h <= view.height - 3 &&
        !overlaps(boxes, left, top, w, h)
      )
    })
    if (!placement) {
      node.hidden = true
      continue
    }
    const { left, top, offset } = placement
    boxes.push({ x: left, y: top, w, h })
    node.classList.toggle('below', offset > 0)
    node.style.left = left + w / 2 + 'px'
    node.style.top = top + h + 'px'
    node.style.setProperty('--stem', (offset > 0 ? offset - 5 : -offset - h - 5) + 'px')
    node.style.setProperty('--anchor', x - left + 'px')
  }
  if (!isOnlineMap()) {
    for (let i = 0; i < route.length; i += 12) {
      const [x, y] = screen(view, route[i])
      boxes.push({ x: x - 6, y: y - 4, w: 12, h: 8 })
    }
  }
  layoutPlaces(view, boxes, factor(), mode, state.compare)
}

function display(distance: number, follow = false) {
  km = Math.max(0, Math.min(lengthKm, distance))
  const point = atKm(km)
  const [d, lng, lat, r, g] = point
  el('distance').textContent = d.toFixed(1)
  el('ground').textContent = g.toLocaleString('ja-JP')
  el('rail').textContent = r.toLocaleString('ja-JP')
  stations.forEach((s, i) => labels[i].classList.toggle('selected', d === s.km))
  if (isOnlineMap()) focusPoint(map, point)
  else if (screenRail) screenRail.draw(viewport(), point, factor(), split)
  else railway?.draw(point, factor(), split)
  const z = model.ground_zoom?.[route.indexOf(point)]
  el('ground').title = z ? 'Mapterhorn Z' + z : 'Mapterhorn'
  chart.draw(point)
  if (follow) {
    const view = viewport()
    const [x, y] = screen(view, point)
    if (x < 20 || x > view.width - 20 || y < 65 || y > view.height - 32)
      map.jumpTo({ center: [lng, lat] })
  }
}
function pause(save = true) {
  if (playing && save) saveSelection()
  playing = false
  cancelAnimationFrame(frame)
  el('play').textContent = '▶'
  el('play').setAttribute('aria-label', '再生')
}
function seek(d: number, commit = true) {
  first = false
  pause(false)
  display(d, true)
  if (commit) saveSelection()
}
window.addEventListener('pagehide', saveSelection)
function tick(now: number) {
  if (!playing) return
  // At Z16 the screen may be only a few hundred metres wide. Avoid
  // crossing many viewports every second and requesting unseen tiles.
  const widthKm =
    (mapEl.clientWidth * 40075 * Math.cos((map.getCenter().lat * Math.PI) / 180)) /
    (512 * 2 ** map.getZoom())
  const speed = isOnlineMap() ? Math.min(9, widthKm / 3) : 9
  display(km + (Math.max(0, Math.min(250, now - last)) * speed) / 1000, true)
  last = now
  if (km >= lengthKm) pause()
  else frame = requestAnimationFrame(tick)
}
el('play').onclick = () => {
  if (playing) return pause()
  if (first || km >= lengthKm) display(0, true)
  first = false
  playing = true
  el('play').textContent = 'Ⅱ'
  el('play').setAttribute('aria-label', '一時停止')
  last = performance.now()
  frame = requestAnimationFrame(tick)
}

let overviewCamera: ReturnType<typeof camera> | undefined
function camera() {
  const { lng, lat } = map.getCenter()
  return [lng, lat, map.getZoom(), map.getBearing(), map.getPitch()]
}
function overviewOptions(): maplibregl.CameraOptions {
  const w = mapEl.clientWidth,
    h = mapEl.clientHeight
  if (state.compare) return comparisonCamera(w, h, mode, shortScreen.matches)
  const pitch = mode === 'cut' ? 64 : mode === '3d' ? 47 : 0
  const maxWidth = w * (w < 680 ? 0.85 : 0.9)
  const usableHeight = shortScreen.matches ? Math.max(110, h - 66) : Math.max(130, h - 112)
  const pixelsPerKm = Math.min(maxWidth / 296, usableHeight / (pitch === 0 ? 124 : 118))
  // Perspective makes the southern edge wider. Fit it as well as the endpoints.
  const scale =
    pixelsPerKm / (1 + (pixelsPerKm * 62 * Math.sin((pitch * Math.PI) / 180)) / (1.5 * h))
  const zoom = Math.log2((scale * 40075 * Math.cos((35.37 * Math.PI) / 180)) / 512)
  return {
    center: [138.31, mode === 'cut' ? 35.67 : mode === '3d' ? 35.46 : 35.37],
    zoom,
    bearing: 0,
    pitch,
  }
}
function overview() {
  map.jumpTo(overviewOptions())
  overviewCamera = camera()
}

function setMode(next: string, resetView = true) {
  mode = next
  state.cut = mode === 'cut'
  state.flat = mode === 'top'
  const online = isOnlineMap()
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]'))
    b.setAttribute('aria-pressed', String(b.dataset.mode === next))
  el('height').hidden = mode === 'top' || online
  el('detail').title = online ? '淡色地図で選択地点をZ16に拡大' : '選択地点の約1 km四方を詳細表示してGLBに保存'
  el('photo').hidden = !online
  el('gsi').hidden = !online
  mapEl.parentElement!.classList.toggle('basemap', online)
  map.setMaxZoom(online ? 18 : 11)
  if (online && map.getLayer('terrain')) map.removeLayer('terrain')
  // Only MapLibre draws the route on the DEM. Detach Deck before enabling
  // terrain and discard its cache: removing a control finalizes its layers.
  if (online && railway) {
    map.removeControl(railway.overlay)
    railway = undefined
  }
  if (online && screenRail) {
    screenRail.remove()
    screenRail = undefined
  }
  el('shade-control').hidden = !online
  el('dem-info').hidden = !online
  showBasemap(map, online, (el('aerial') as HTMLInputElement).checked)
  comparisonLayers(map, online && state.compare)
  if (online) paintRail(map, split)
  if (!online && !railway && !screenRail) {
    if (useScreen) switchToScreen()
    else {
      railway = createOverlay()
      map.addControl(railway.overlay)
    }
  }
  if (!online && !map.getLayer('terrain')) map.addLayer(terrain(state))
  showStatus()
  if (resetView) overview()
  else {
    // MapLibre rounds zoom to hundredths. Recognise a restored full view
    // so it continues to fit on rotation, while preserving manual zooms.
    const options = overviewOptions()
    const [lng, lat] = options.center as [number, number]
    const full = [lng, lat, options.zoom!, 0, options.pitch!]
    const current = camera()
    overviewCamera = full.every((v, i) => Math.abs(v - current[i]) < (i === 2 ? 0.0051 : 0.0001))
      ? current : undefined
  }
  // MapLibre maintains the named camera hash, including any sibling parameters.
  const params = new URLSearchParams(location.hash.slice(1))
  if (params.get('mode') !== mode) {
    params.set('mode', mode)
    history.replaceState(history.state, '', '#' + params.toString().replaceAll('%2F', '/'))
  }
  void showLevel()
  display(km)
  layoutLabels()
}

function updateConnection() {
  const offline = !canLoadTiles()
  for (const id of ['[data-mode="gsi"]', '#detail', '#open-detail', '#detail-gsi']) {
    const button = document.querySelector<HTMLButtonElement>(id)!
    button.disabled = offline
  }
  el('connection').hidden = !offline
  if (offline && isOnlineMap() && ready) {
    pause()
    setMode('3d')
  }
}
window.addEventListener('offline', updateConnection)
window.addEventListener('online', updateConnection)
updateConnection()

map.on('load', () => {
  ready = true
  const fallback = isOnlineMap() && !canLoadTiles()
  setMode(fallback ? '3d' : mode, fallback || !hasInitialView)
  function zoomBasemap() {
    if (!canLoadTiles()) return
    if (!isOnlineMap()) setMode('gsi')
    pause()
    first = false
    saveSelection()
    const [, lon, lat] = atKm(km)
    map.jumpTo({ center: [lon, lat], zoom: maximum, pitch: 40, bearing: 0 })
  }
  function showDetail() {
    if (!canLoadTiles() || !ready) return
    pause()
    first = false
    saveSelection()
    openDetail(atKm(km), mode, split, zoomBasemap)
  }
  el('detail').onclick = () => isOnlineMap() ? zoomBasemap() : showDetail()
  el('open-detail').onclick = () => {
    const downloads = el('downloads') as HTMLDialogElement
    downloads.close()
    showDetail()
  }
  el('opacity').oninput = (e) => {
    const percent = Number((e.target as HTMLInputElement).value)
    map.setPaintProperty('shaded-relief', 'raster-opacity', percent / 100)
    el('opacity-value').textContent = percent + '%'
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]'))
    b.onclick = () => setMode(b.dataset.mode!)
  el('aerial').onchange = (e) => {
    showStatus()
    const enabled = (e.target as HTMLInputElement).checked
    map.setLayoutProperty('photo', 'visibility', enabled ? 'visible' : 'none')
    if (enabled && map.getZoom() < 14)
      map.jumpTo({ zoom: 14, center: atKm(km).slice(1, 3) as [number, number] })
  }
  el('reset').onclick = overview
  el('alps').onclick = () => {
    if (!state.cut) setMode('cut')
    seek(start)
    const [, lng, lat] = atKm(start)
    // Leave the ground marker below the toolbar when it spans the map centre.
    const height = mapEl.clientHeight
    const tools = el('tools').getBoundingClientRect()
    const mapBox = mapEl.getBoundingClientRect()
    const space = tools.right > mapBox.left + mapBox.width / 2 - 8
      ? Math.max(60, height * 0.53 - (tools.bottom - mapBox.top))
      : height * 0.67
    map.jumpTo({
      center: [lng, lat + 0.08],
      zoom: Math.min(9.4, Math.log2((space * 64) / (3.4 * state.height + 25))),
      pitch: 66,
    })
  }
})
let sequence = 0
async function showLevel() {
  const token = ++sequence
  if (!isOnlineMap()) return
  el('dem-info').textContent = '標高を取得中…'
  try {
    const z = await centerLevel(map)
    if (token === sequence)
      el('dem-info').textContent = '中心の標高タイル　Z' + z + ' ／ 最大 Z' + maximum
  } catch {
    if (token === sequence) el('dem-info').textContent = '標高タイルを取得できません'
  }
  if (token === sequence && ready) layoutLabels()
}
map.on('moveend', () => {
  if (isOnlineMap()) showStatus()
  void showLevel()
  map.triggerRepaint()
})
map.on('idle', layoutLabels)
map.on('move', layoutLabels)
// MapLibre restores its style after GPU loss, but custom terrain is not serialized.
map.on('webglcontextlost', () => {
  if (!ready) return
  ready = false
  pause()
  el('tools').inert = el('views').inert = el('panel').inert = true
  showStatus('地図の描画を復旧中です。戻らない場合はページを再読み込みしてください。')
  map.once('style.load', () => {
    ready = true
    const fallback = isOnlineMap() && !canLoadTiles()
    setMode(fallback ? '3d' : mode, fallback)
    el('tools').inert = el('views').inert = el('panel').inert = false
  })
})
map.on('resize', () => {
  const current = camera()
  if (overviewCamera?.every((v, i) => Math.abs(v - current[i]) < 0.001)) overview()
  layoutLabels()
})
map.on('click', (e) => {
  const view = viewport()
  let nearest = 15,
    distance: number | undefined
  // The samples may be several screens apart on the photo basemap.
  let [ax, ay] = screen(view, route[0])
  for (let i = 1; i < route.length; i++) {
    const [bx, by] = screen(view, route[i])
    const dx = bx - ax,
      dy = by - ay
    const t = Math.max(
      0,
      Math.min(1, ((e.point.x - ax) * dx + (e.point.y - ay) * dy) / (dx * dx + dy * dy || 1))
    )
    const d = Math.hypot(ax + dx * t - e.point.x, ay + dy * t - e.point.y)
    if (d < nearest) {
      nearest = d
      distance = route[t < 0.5 ? i - 1 : i][0]
    }
    ax = bx
    ay = by
  }
  if (distance !== undefined) seek(distance)
})
map.on('error', (e) => {
  const message = String(e.error?.message ?? e.error)
  if (e.error instanceof Error && e.error.name === 'AbortError') return
  const photo = message.includes('/seamlessphoto/')
  if (photo && (!isOnlineMap() || !(el('aerial') as HTMLInputElement).checked)) return
  if (!isOnlineMap() && /\/tiles\/|pmtiles|Failed to fetch/.test(message)) return
  console.warn(message)
  if (photo) showStatus('空中写真を読み込めません。通信状態を確認してください。')
  else if (isOnlineMap())
    showStatus('地図の一部を読み込めませんでした。立体・断面・真上はオフラインで利用できます。')
  else showStatus('地形を読み込めませんでした。')
})
el('factor').oninput = (e) => {
  state.height = Number((e.target as HTMLInputElement).value)
  el('mult').textContent = state.height + '倍'
  map.triggerRepaint()
  display(km)
  layoutLabels()
}
display(km)
