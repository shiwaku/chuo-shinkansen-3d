import { atKm, route, sections, railColors, stations, lengthKm, type Sample } from './route'

const fuji = 3776
const reference = '富士山 3,776 m（路線外・参考）'

// One vertical scale for the reference, the route and the moving markers.
// Only the route canvas participates in distance selection.
export function profileScale(w: number, h: number) {
  const small = w < 620
  const x0 = small ? 36 : 54
  const x1 = w - (small ? 15 : 34)
  const summit = small ? 9 : 11
  const sea = h - (h < 110 ? 25 : 32)
  const bottom = sea + (h < 110 ? 7 : 10)
  const x = (km: number) => x1 - (km / lengthKm) * (x1 - x0)
  const y = (m: number) => sea - (m / fuji) * (sea - summit)
  function pick(px: number, touch: boolean) {
    const station = stations.find((s) => Math.abs(x(s.km) - px) < (touch ? 10 : 5))
    return station?.km ?? atKm(((x1 - px) / (x1 - x0)) * lengthKm)[0]
  }
  return { x0, x1, x, y, pick, small, summit, sea, bottom }
}

export function profile(
  canvas: HTMLCanvasElement,
  select: (km: number, commit?: boolean) => void,
  split: () => boolean
) {
  const ctx = canvas.getContext('2d')!
  const base = document.createElement('canvas')
  let h: number, w: number, current: Sample
  let scale: ReturnType<typeof profileScale>
  const mountain = document.getElementById('fuji-art')!

  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    const ratio = Math.min(devicePixelRatio, 2)
    w = canvas.clientWidth
    h = canvas.clientHeight
    scale = profileScale(w, h)
    const { x0, x1, x, y, small, summit, sea, bottom } = scale
    mountain.style.top = summit + 'px'
    mountain.style.height = (sea - summit) + 'px'
    canvas.width = base.width = Math.round(w * ratio)
    canvas.height = base.height = Math.round(h * ratio)
    const c = base.getContext('2d')!
    c.scale(ratio, ratio)
    ctx.scale(ratio, ratio)
    c.font = (small ? 10 : 12) + 'px "Yu Gothic UI",Meiryo,sans-serif'
    c.textBaseline = 'middle'
    const dark = document.documentElement.classList.contains('dark')
    for (let i = 0; i < stations.length - 1; i++) {
      const start = x(stations[i + 1].km)
      c.fillStyle = dark ? (i % 2 ? '#223849' : '#203240') : i % 2 ? '#dce6f2' : '#eff2f9'
      c.fillRect(start, 0, x(stations[i].km) - start, bottom)
    }
    c.save()
    c.fillStyle = dark ? '#addbec' : '#225e77'
    c.strokeStyle = dark ? '#8ec3d9' : '#4b829b'
    c.font = '600 ' + (small ? 11 : 12) + 'px "Yu Gothic UI",Meiryo,sans-serif'
    const labelX = x0 + 8
    const labelWidth = Math.min(c.measureText(reference).width, x1 - labelX - 9)
    c.fillText(reference, labelX, y(fuji), labelWidth)
    c.setLineDash([5, 4])
    c.beginPath()
    c.moveTo(1, y(fuji))
    c.lineTo(x0, y(fuji))
    c.moveTo(labelX + labelWidth + 8, y(fuji))
    c.lineTo(x1, y(fuji))
    c.stroke()
    c.restore()
    c.fillStyle = getComputedStyle(canvas).getPropertyValue('--muted')
    c.textAlign = 'right'
    c.strokeStyle = '#889ca745'
    for (let m = 0; m <= 3000; m += 1000) {
      c.fillText(m.toLocaleString('en-US'), x0 - 5, y(m), x0 - 6)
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
      c.moveTo(x(km), summit + 8)
      c.lineTo(x(km), bottom)
      c.stroke()
      c.fillText(name + (small ? '' : '駅'), x(km), h - (h < 110 ? 8 : 10))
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
    const { x, y, summit, bottom } = scale
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(base, 0, 0, w, h)
    ctx.beginPath()
    ctx.moveTo(x(km), summit + 8)
    ctx.lineTo(x(km), bottom)
    ctx.strokeStyle = getComputedStyle(canvas).color
    ctx.lineWidth = 1.5
    ctx.stroke()
    for (const m of [g, r]) {
      ctx.fillStyle = m === r ? '#df304e' : '#187267'
      ctx.beginPath()
      ctx.arc(x(km), y(m), h < 110 ? 4 : 5, 0, Math.PI * 2)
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
    if (scale) select(scale.pick(px, e.pointerType === 'touch'), commit)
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
