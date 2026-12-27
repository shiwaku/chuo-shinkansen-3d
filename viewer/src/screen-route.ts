import type { WebMercatorViewport } from '@deck.gl/core'
import { position, railColors, route, sections, stations, type Sample } from './route'

// Use the same camera as the station labels. No second WebGL context is needed.
export function screenRoute(container: HTMLElement) {
  const canvas = document.createElement('canvas')
  canvas.className = 'screen-route'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText = 'position:absolute;inset:0;pointer-events:none;width:100%;height:100%'
  const ctx = canvas.getContext('2d')!
  container.append(canvas)
  let key = ''
  let path: Path2D, above: Path2D
  function draw(view: WebMercatorViewport, point: Sample, factor: number, split: boolean) {
    const { width, height, latitude, longitude, zoom, pitch, bearing } = view
    const ratio = Math.min(devicePixelRatio, 2)
    const next = [width, height, latitude, longitude, zoom, pitch, bearing, factor, ratio].join()
    const project = (p: Sample) => view.project(position(p, factor))
    if (next !== key) {
      key = next
      if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
        canvas.width = Math.round(width * ratio)
        canvas.height = Math.round(height * ratio)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      const append = (line: Path2D, samples: Sample[]) => {
        for (const [i, sample] of samples.entries()) {
          const [x, y] = project(sample)
          if (i === 0) line.moveTo(x, y)
          else line.lineTo(x, y)
        }
      }
      path = new Path2D()
      above = new Path2D()
      append(path, route)
      for (const section of sections) if (!section.below) append(above, section.points)
    }
    ctx.clearRect(0, 0, width, height)
    const stroke = (line: Path2D, color: string, size: number) => {
      ctx.strokeStyle = color
      ctx.lineWidth = size
      ctx.stroke(line)
    }
    const dot = ([x, y]: number[], radius: number, color: string, border: string) => {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.lineWidth = 2
      ctx.strokeStyle = border
      ctx.stroke()
    }
    stroke(path, '#fff', 6)
    stroke(path, split ? railColors.below : railColors.red, 3.5)
    if (split) stroke(above, railColors.above, 3.5)
    for (const station of stations) dot(project(station.point), 4.5, '#fff', '#133246')

    const rail = project(point)
    const ground = view.project([point[1], point[2], point[4] * factor])
    const depth = new Path2D()
    depth.moveTo(rail[0], rail[1])
    depth.lineTo(ground[0], ground[1])
    stroke(depth, '#12374a', 2)
    dot(ground, 4, '#0c665e', '#fff')
    dot(rail, 6, railColors.red, '#fff')
  }
  return { draw, remove: () => canvas.remove() }
}
