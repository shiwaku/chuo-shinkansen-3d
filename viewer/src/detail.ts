import { archives, neighbourhood } from './basemap'
import { buildGrid, centerTile, type DetailGrid } from './detail-grid'
import { detailProjection, type Pose } from './detail-projection'
import { saveDetail } from './exports'
import { triangulate } from './mesh.js'
import { railColors, type Sample } from './route'
import { program, upload } from './terrain'

const el = (id: string) => document.getElementById(id)!
const dialog = el('terrain-detail') as HTMLDialogElement
const stage = el('detail-stage')
const canvas = el('detail-surface') as HTMLCanvasElement
const overlay = el('detail-track') as HTMLCanvasElement
const message = el('detail-message')
const download = el('detail-glb') as HTMLButtonElement
const slider = el('detail-factor') as HTMLInputElement
const controls = dialog.querySelectorAll<HTMLButtonElement>('[data-detail-mode]')
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

function drawRail(
  grid: DetailGrid, ctx: CanvasRenderingContext2D,
  { project, scale, north }: ReturnType<typeof detailProjection>, split: boolean
) {
  const line = (p: number[], q: number[], color: string, width: number) => {
    ctx.beginPath()
    ctx.moveTo(...project(p))
    ctx.lineTo(...project(q))
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  const dot = (p: number[], r: number, color: string, edge: string) => {
    ctx.beginPath()
    ctx.arc(...project(p), r, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.strokeStyle = edge
    ctx.lineWidth = 1.8
    ctx.stroke()
  }
  ctx.lineCap = 'round'
  const points = grid.coords
  for (let i = 1; i < points.length; i++) line(points[i - 1], points[i], '#fff', 6)
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i]
    const da = a[2] - a[3], db = b[2] - b[3]
    const color = (d: number) => d < 0 ? railColors.below : railColors.above
    if (split && da * db < 0) {
      const p = a.map((v, k) => v + (b[k] - v) * da / (da - db))
      line(a, p, color(da), 3.5)
      line(p, b, color(db), 3.5)
    } else line(a, b, split ? color(da + db) : railColors.red, 3.5)
  }
  for (const stop of grid.stops) dot(stop.coord, 5, '#fff', '#153246')
  const [x, y, , h] = grid.selected
  const ground = [x, y, h]
  line(grid.selected, ground, '#16354b', 2)
  dot(ground, 4, '#0c665e', '#fff')
  dot(grid.selected, 5.5, railColors.red, '#fff')
  const metres = [500, 200, 100, 50, 20, 10, 5, 2, 1].find(m => m * scale <= 95000) ?? 1
  el('detail-scale').style.width = metres * scale / 1000 + 'px'
  el('detail-scale').textContent = metres + ' m'
  el('detail-north').style.transform = 'rotate(' + north + 'rad)'
}

function drawingContexts() {
  const gl = canvas.getContext('webgl2', { antialias: true })
  const ctx = overlay.getContext('2d')
  if (!gl || !ctx) throw Error('詳細地形の表示には WebGL 2 が必要です。')
  return { gl, ctx }
}

function scene(grid: DetailGrid, initial: string, split: boolean, signal: AbortSignal) {
  const { gl, ctx } = drawingContexts()
  const shader = program(gl)
  let model: ReturnType<typeof upload> | undefined
  let mesh: ReturnType<typeof triangulate> | undefined
  const pose: Pose = { yaw: 0, pitch: 0, factor: 1, zoom: 1, dx: 0, dy: 0 }
  let mode = initial, frame = 0
  const pointers = new Map<number, { x: number; y: number }>()
  const opts = { signal }
  const resize = new ResizeObserver(() => repaint())
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
    model?.remove()
    gl.deleteProgram(shader)
    canvas.width = canvas.height = overlay.width = overlay.height = 1
  }, { once: true })
  function repaint() {
    if (frame || signal.aborted) return
    frame = requestAnimationFrame(() => {
      frame = 0
      const width = stage.clientWidth, height = stage.clientHeight
      if (!width || !height || !model || gl.isContextLost()) return
      const ratio = Math.min(2, devicePixelRatio)
      const w = Math.round(width * ratio), h = Math.round(height * ratio)
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = overlay.width = w
        canvas.height = overlay.height = h
      }
      const view = detailProjection(grid, pose, width, height)
      gl.viewport(0, 0, w, h)
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.useProgram(shader)
      gl.enable(gl.DEPTH_TEST)
      gl.uniformMatrix4fv(gl.getUniformLocation(shader, 'matrix'), false, view.matrix)
      gl.uniform1f(gl.getUniformLocation(shader, 'height'), 1)
      model.draw(pointers.size > 0)
      ctx.setTransform(w / width, 0, 0, h / height, 0, 0)
      ctx.clearRect(0, 0, width, height)
      drawRail(grid, ctx, view, split)
    })
  }
  function reset(next: string) {
    mode = next
    const cut = mode === 'cut'
    if (!mesh || mesh.cut !== cut) {
      model?.remove()
      mesh = triangulate(cut, grid)
      const { X, Y, Z } = mesh
      const points = new Float32Array(3 * X.length)
      for (let i = 0; i < X.length; i++) {
        points[i * 3] = X[i]
        points[i * 3 + 1] = Y[i]
        points[i * 3 + 2] = Z[i]
      }
      model = upload(gl, mesh, points)
    }
    for (const b of controls) b.setAttribute('aria-pressed', String(b.dataset.detailMode === mode))
    pose.yaw = 0
    pose.pitch = mode === 'top' ? 0 : cut ? 1.19 : 0.73
    pose.zoom = 1
    pose.dx = pose.dy = 0
    slider.disabled = mode === 'top'
    el('detail-hint').textContent = mode === 'top'
      ? 'ドラッグで移動 · ホイールまたはピンチで拡大'
      : 'ドラッグで回転 · 2本指または Shift ＋ ドラッグで移動'
    download.textContent = cut ? '断面GLBを保存' : '詳細GLBを保存'
    repaint()
  }
  function zoom(factor: number) {
    pose.zoom = clamp(pose.zoom * factor, 0.6, 8)
    repaint()
  }
  function pan(dx: number, dy: number) {
    const w = stage.clientWidth * pose.zoom / 2, h = stage.clientHeight * pose.zoom / 2
    pose.dx = clamp(pose.dx + dx, -w, w)
    pose.dy = clamp(pose.dy + dy, -h, h)
  }
  function drag(dx: number, dy: number, move: boolean) {
    if (move || mode === 'top') pan(dx, dy)
    else {
      pose.yaw += dx * 0.009
      pose.pitch = clamp(pose.pitch + dy * 0.008, 0, 1.52)
    }
    repaint()
  }
  stage.addEventListener('pointerdown', (e) => {
    stage.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }, opts)
  stage.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId)
    if (!p) return
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    const other = [...pointers.values()].find(q => q !== p)
    if (other) {
      const before = Math.hypot(other.x - p.x, other.y - p.y)
      if (before > 1) zoom(Math.hypot(other.x - e.clientX, other.y - e.clientY) / before)
      pan(dx / 2, dy / 2)
    } else drag(dx, dy, e.shiftKey)
    p.x = e.clientX
    p.y = e.clientY
  }, opts)
  stage.addEventListener('lostpointercapture', (e) => {
    pointers.delete(e.pointerId)
    repaint()
  }, opts)
  stage.addEventListener('wheel', (e) => {
    e.preventDefault()
    zoom(Math.exp(-Math.sign(e.deltaY) * 0.15))
  }, { signal, passive: false })
  stage.addEventListener('keydown', (e) => {
    const step = 14
    if (e.key === 'ArrowLeft') drag(-step, 0, e.shiftKey)
    else if (e.key === 'ArrowRight') drag(step, 0, e.shiftKey)
    else if (e.key === 'ArrowUp') drag(0, -step, e.shiftKey)
    else if (e.key === 'ArrowDown') drag(0, step, e.shiftKey)
    else if (e.key === '+' || e.key === '=') zoom(1.25)
    else if (e.key === '-') zoom(0.8)
    else if (e.key === 'Home') reset(mode)
    else return
    e.preventDefault()
  }, opts)
  for (const b of controls) b.addEventListener('click', () => reset(b.dataset.detailMode!), opts)
  el('detail-reset').addEventListener('click', () => reset(mode), opts)
  el('detail-in').addEventListener('click', () => zoom(1.25), opts)
  el('detail-out').addEventListener('click', () => zoom(0.8), opts)
  slider.value = '1'
  el('detail-mult').textContent = '1倍'
  slider.addEventListener('input', () => {
    pose.factor = Number(slider.value)
    el('detail-mult').textContent = slider.value + '倍'
    repaint()
  }, opts)
  download.addEventListener('click', () => {
    if (mesh) saveDetail(grid, mesh, pose.factor)
  }, opts)
  reset(initial)
  resize.observe(stage)
}

export function openDetail(point: Sample, mode: string, split: boolean, openMap: () => void) {
  const session = new AbortController()
  const { signal } = session
  const start = mode === 'gsi' ? '3d' : mode
  const info = el('detail-resolution')
  el('detail-location').textContent = '品川から ' + point[0].toFixed(1) + ' km'
  info.textContent = ''
  stage.hidden = el('detail-settings').hidden = download.hidden = true
  message.hidden = false
  message.textContent = '選択地点周辺の標高を取得中…'
  const retry = el('detail-retry') as HTMLButtonElement
  retry.hidden = true
  retry.disabled = false
  const options = { signal }
  const close = () => {
    session.abort()
    dialog.close()
  }
  dialog.addEventListener('close', () => session.abort(), { once: true })
  window.addEventListener('hashchange', close, options)
  el('detail-gsi').addEventListener('click', () => {
    close()
    openMap()
  }, options)
  dialog.showModal()
  let attempt: AbortController | undefined
  let loading = false
  function fail(text: string) {
    loading = false
    attempt?.abort()
    stage.hidden = el('detail-settings').hidden = download.hidden = true
    retry.hidden = message.hidden = false
    message.textContent = text
  }
  // Losing the connection only affects a pending request. Keep an already
  // loaded model available for changing views and saving the GLB.
  function connection() {
    retry.disabled = !archives && !navigator.onLine
    if (retry.disabled && loading) fail('オフラインです。接続が戻ったら再試行してください。')
  }
  window.addEventListener('offline', connection, options)
  window.addEventListener('online', connection, options)
  async function load() {
    if (loading) return
    loading = true
    connection()
    if (retry.disabled) return
    const controller = new AbortController()
    attempt = controller
    const task = AbortSignal.any([controller.signal, signal])
    retry.hidden = true
    message.textContent = '選択地点周辺の標高を取得中…'
    try {
      const [x, y] = centerTile(point)
      const tiles = await neighbourhood(x, y, task)
      task.throwIfAborted()
      loading = false
      const grid = buildGrid(point, tiles)
      const levels = grid.levels.map(z => 'Z' + z).join('・')
      info.textContent = '約' + Math.round(-2000 * grid.west) + ' m四方  ·  ' + levels +
        '  ·  格子 ' + (grid.step * 1000).toFixed(2) + ' m' +
        (grid.levels.length > 1 ? '（中心 Z' + grid.centerLevel + '）' : '')
      message.hidden = true
      stage.hidden = el('detail-settings').hidden = download.hidden = false
      scene(grid, start, split, task)
    } catch (error) {
      if (task.aborted) return
      const msg = error instanceof Error ? error.message : ''
      fail(/^(標高|詳細地形)/.test(msg) ? msg : '詳細地形を取得できません。通信状態を確認して再試行してください。')
    }
  }
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    fail('地形の描画が中断しました。復旧後に再試行できます。')
  }, options)
  retry.addEventListener('click', load, options)
  void load()
}
