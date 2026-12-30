import type { DetailGrid } from './detail-grid'

// East, south and elevation are all in km about the patch origin. Project
// the rail, scale bar and terrain with the same orthographic transform.
export type Pose = {
  yaw: number
  pitch: number
  factor: number
  zoom: number
  dx: number
  dy: number
}

export function detailProjection(grid: DetailGrid, pose: Pose, width: number, height: number) {
  const { factor, zoom, dx, dy } = pose
  const c = Math.cos(pose.yaw), s = Math.sin(pose.yaw)
  const cp = Math.cos(pose.pitch), sp = Math.sin(pose.pitch)
  const span = -2 * grid.west * (Math.abs(c) + Math.abs(s))
  const relief = (grid.high - grid.base) * factor
  const mid = (grid.high + grid.base) / 2
  const fit = Math.min(width / span, height / (cp * span + sp * relief))
  const scale = 0.9 * fit * zoom
  const sx = 2 * scale / width, sy = 2 * scale / height
  const depth = 1.95 / (sp * span + cp * relief)
  const matrix = new Float32Array([
    sx * c, sy * s * cp, depth * s * sp, 0,
    sx * s, -sy * c * cp, -depth * c * sp, 0,
    0, sy * sp * factor, -depth * cp * factor, 0,
    2 * dx / width, -sy * sp * mid * factor - 2 * dy / height, depth * cp * mid * factor, 1,
  ])
  function project([x, y, h]: number[]): [number, number] {
    const u = c * x + s * y
    const v = cp * (c * y - s * x) - sp * (h / 1000 - mid) * factor
    return [width / 2 + dx + scale * u, height / 2 + dy + scale * v]
  }
  // The north vector is shortened vertically by the camera's tilt.
  const north = Math.atan2(-s, c * cp)
  return { matrix, project, scale, north }
}
