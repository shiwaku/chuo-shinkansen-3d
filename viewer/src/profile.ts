import { atKm, route, sections, railColors, stations, lengthKm, type Sample } from './route'

export function profile(
  canvas: HTMLCanvasElement,
  select: (km: number, commit?: boolean) => void,
  split: () => boolean
) {
  const ctx = canvas.getContext('2d')!
  const base = document.createElement('canvas')
  let x0: number, x1: number, h: number, w: number, current: Sample
  const x = (km: number) => x1 - (km / lengthKm) * (x1 - x0)
  const y = (m: number) => h - 32 - (m / 3200) * (h - 45)

  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    const ratio = Math.min(devicePixelRatio, 2)
    w = canvas.clientWidth
    h = canvas.clientHeight
    const small = w < 620
    x0 = small ? 33 : 54
    x1 = w - (small ? 19 : 34)
    canvas.width = base.width = Math.round(w * ratio)
    canvas.height = base.height = Math.round(h * ratio)
    const c = base.getContext('2d')!
    c.scale(ratio, ratio)
    ctx.scale(ratio, ratio)
    c.font = (small ? 10 : 12) + 'px "Yu Gothic UI",sans-serif'
    c.textBaseline = 'middle'
    const dark = document.documentElement.classList.contains('dark')
    for (let i = 0; i < stations.length - 1; i++) {
      const start = x(stations[i + 1].km)
      c.fillStyle = dark ? (i % 2 ? '#223849' : '#203240') : i % 2 ? '#dce6f2' : '#eff2f9'
      c.fillRect(start, 0, x(stations[i].km) - start, h - 24)
    }
    c.fillStyle = getComputedStyle(canvas).getPropertyValue('--muted')
    c.textAlign = 'right'
    c.strokeStyle = '#889ca745'
    for (let m = 0; m <= 3000; m += 1000) {
      c.fillText(m.toLocaleString('en-US'), x0 - 6, y(m))
      c.beginPath()
      c.moveTo(x0, y(m))
      c.lineTo(x1, y(m))
      c.stroke()
    }
    const ground = new Path2D()
    const rail = new Path2D()
    for (const [km, , , r, g] of route) {
      ground.lineTo(x(km), y(g))
      rail.lineTo(x(km), y(r))
    }
    c.strokeStyle = '#85683a'
    c.stroke(ground)
    ground.lineTo(x0, y(0))
    ground.lineTo(x1, y(0))
    const gradient = c.createLinearGradient(0, y(0), 0, y(3200))
    gradient.addColorStop(0, '#79b443')
    gradient.addColorStop(0.25, '#afbd65')
    gradient.addColorStop(0.57, '#ccaa50')
    gradient.addColorStop(0.84, '#b37733')
    gradient.addColorStop(1, '#f8eac2')
    c.fillStyle = gradient
    c.fill(ground)
    c.textAlign = 'center'
    c.fillStyle = getComputedStyle(canvas).color
    c.strokeStyle = '#75909c90'
    c.setLineDash([3, 3])
    for (const { km, name } of stations) {
      c.beginPath()
      c.moveTo(x(km), 9)
      c.lineTo(x(km), h - 24)
      c.stroke()
      c.fillText(name + (small ? '' : '駅'), x(km), h - 10)
    }
    c.setLineDash([])
    c.lineWidth = 4
    c.strokeStyle = 'white'
    c.stroke(rail)
    c.lineWidth = 2.4
    c.lineCap = 'round'
    c.strokeStyle = split() ? railColors.below : railColors.red
    c.stroke(rail)
    if (split()) {
      c.strokeStyle = railColors.above
      for (const s of sections) {
        if (s.below) continue
        c.beginPath()
        for (const [km, , , m] of s.points) c.lineTo(x(km), y(m))
        c.stroke()
      }
    }
    if (current) draw(current)
  }

  function draw(point: Sample) {
    current = point
    if (canvas.hidden || !w || !h) return
    const [km, , , r, g] = point
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(base, 0, 0, w, h)
    ctx.beginPath()
    ctx.moveTo(x(km), 4)
    ctx.lineTo(x(km), h - 23)
    ctx.strokeStyle = getComputedStyle(canvas).color
    ctx.lineWidth = 1.5
    ctx.stroke()
    for (const m of [g, r]) {
      ctx.fillStyle = m === r ? '#df304e' : '#187267'
      ctx.beginPath()
      ctx.arc(x(km), y(m), 5, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.stroke()
    }
    canvas.setAttribute('aria-valuenow', String(km))
    canvas.setAttribute('aria-valuetext', `品川から${km} km、地表${g} m、線路${r} m`)
  }
  function scrub(e: PointerEvent, commit = true) {
    const px = e.clientX - canvas.getBoundingClientRect().left
    const radius = e.pointerType === 'touch' ? 10 : 5
    const station = stations.find((s) => Math.abs(x(s.km) - px) < radius)
    select(station?.km ?? atKm(((x1 - px) / (x1 - x0)) * lengthKm)[0], commit)
  }
  // A fast scrub must not start browser fling suppression of the next button tap.
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  canvas.onpointerdown = (e) => {
    if (!e.isPrimary) return
    canvas.setPointerCapture(e.pointerId)
    scrub(e)
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) scrub(e, false)
  }
  canvas.onpointerup = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) scrub(e)
  }
  canvas.onpointercancel = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
  }
  canvas.onkeydown = (e) => {
    const keys: Record<string, number> = {
      Home: 0,
      End: lengthKm,
      ArrowLeft: current[0] + 1,
      ArrowRight: current[0] - 1,
    }
    if (Object.hasOwn(keys, e.key)) {
      e.preventDefault()
      select(atKm(keys[e.key])[0])
    }
  }
  resize()
  new ResizeObserver(resize).observe(canvas)
  return { draw, resize }
}
