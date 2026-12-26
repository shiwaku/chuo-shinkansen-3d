import { atKm, route, stations, lengthKm, type Sample } from './route'

export function profile(canvas: HTMLCanvasElement, select: (km: number) => void) {
  const ctx = canvas.getContext('2d')!
  const base = document.createElement('canvas')
  let x0: number, x1: number, h: number, w: number, current: Sample
  const x = (km: number) => x0 + (km / lengthKm) * (x1 - x0)
  const y = (m: number) => h - 32 - (m / 3200) * (h - 45)

  function resize() {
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
    c.strokeStyle = '#35897f'
    c.stroke(ground)
    ground.lineTo(x1, y(0))
    ground.lineTo(x0, y(0))
    const gradient = c.createLinearGradient(0, 0, 0, y(0))
    gradient.addColorStop(0, '#33867c')
    gradient.addColorStop(1, '#d3e9db')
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
      c.fillText(name, x(km), h - 10)
    }
    c.setLineDash([])
    c.lineWidth = 4
    c.strokeStyle = 'white'
    c.stroke(rail)
    c.lineWidth = 2.4
    c.strokeStyle = '#df304e'
    c.stroke(rail)
    if (current) draw(current)
  }

  function draw(point: Sample) {
    current = point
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
  function scrub(e: PointerEvent) {
    const px = e.clientX - canvas.getBoundingClientRect().left
    const station = stations.find((s) => Math.abs(x(s.km) - px) < 5)
    select(station?.km ?? atKm(((px - x0) / (x1 - x0)) * lengthKm)[0])
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    scrub(e)
  }
  canvas.onpointermove = (e) => {
    if (canvas.hasPointerCapture(e.pointerId)) scrub(e)
  }
  canvas.onkeydown = (e) => {
    const keys: Record<string, number> = {
      Home: 0,
      End: lengthKm,
      ArrowLeft: current[0] - 1,
      ArrowRight: current[0] + 1,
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
