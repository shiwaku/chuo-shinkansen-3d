import { MercatorCoordinate, type CustomLayerInterface } from 'maplibre-gl'
import { surface, indices } from './mesh.js'

const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 color;
uniform mat4 matrix;
uniform float height;
out vec3 rgb;
void main(){
  float z = point.z < 0.0 ? point.z : point.z * height;
  gl_Position = matrix * vec4(point.xy, z, 1.);
  rgb = color;
}`
const fragment = `#version 300 es
precision mediump float;
in vec3 rgb;
out vec4 pixel;
void main(){pixel=vec4(rgb, 1.);}`

export function program(gl: WebGL2RenderingContext) {
  const result = gl.createProgram()!
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader)!)
    gl.attachShader(result, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(result)
  if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result)!)
  return result
}

function mercatorPoints(mesh: ReturnType<typeof surface>) {
  const { X, Y, Z, rows, columns, cut } = mesh
  const points = new Float32Array(3 * X.length)
  // Mercator Y and the vertical scale depend only on latitude. On the
  // rectangular grid project each row once instead of every coloured vertex.
  let i = 0
  if (!cut) {
    const latitudes = Array.from({ length: rows }, (_, j) =>
      MercatorCoordinate.fromLngLat([0, 35.37 - Y[j] / 110.95], 1000)
    )
    for (let col = 0; col < columns; col++) {
      const x = MercatorCoordinate.fromLngLat([138.31 + X[i] / 90.87, 0]).x
      for (const p of latitudes) {
        points[3 * i] = x
        points[3 * i + 1] = p.y
        points[3 * i + 2] = p.z * Z[i]
        i++
      }
    }
  }
  // Cross sections and perimeter walls do not lie on regular rows.
  for (; i < X.length; i++) {
    const p = MercatorCoordinate.fromLngLat(
      [138.31 + X[i] / 90.87, 35.37 - Y[i] / 110.95],
      Z[i] * 1000
    )
    points[3 * i] = p.x
    points[3 * i + 1] = p.y
    points[3 * i + 2] = p.z
  }
  return points
}

export function upload(
  gl: WebGL2RenderingContext,
  mesh: ReturnType<typeof surface>,
  points = mercatorPoints(mesh)
) {
  const { RGB, F, rows, columns } = mesh
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const preview = indices(rows, 4, columns)
  const sizes = [F.length, preview.length]
  const buffers = [points, RGB, F, preview].map((data, i) => {
    const buffer = gl.createBuffer()
    const target = i >= 2 ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER
    gl.bindBuffer(target, buffer)
    gl.bufferData(target, data, gl.STATIC_DRAW)
    if (i < 2) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, i ? gl.UNSIGNED_BYTE : gl.FLOAT, !!i, 0, 0)
    }
    return buffer
  })
  gl.bindVertexArray(null)
  return {
    draw(fast: boolean) {
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[2 + Number(fast)])
      gl.drawElements(gl.TRIANGLES, sizes[Number(fast)], gl.UNSIGNED_INT, 0)
      gl.bindVertexArray(null)
    },
    remove() {
      gl.deleteVertexArray(vao)
      for (const b of buffers) gl.deleteBuffer(b)
    },
  }
}

// Static geometry is shared with the GLB exporter. Exaggeration is a shader uniform.
export function terrain(state: {
  cut: boolean
  flat: boolean
  compare: boolean
  height: number
}): CustomLayerInterface {
  let shader: WebGLProgram, model: ReturnType<typeof upload> | undefined
  let moving: () => boolean, cut: boolean, extended: boolean
  let sample = 1
  let sampling: () => number
  return {
    id: 'terrain',
    type: 'custom',
    renderingMode: '3d',
    onAdd(map, gl) {
      if (!(gl instanceof WebGL2RenderingContext)) throw Error('WebGL 2 が必要です')
      shader = program(gl)
      moving = () => map.isMoving()
      // Quarter the vertex count on touch devices at overview scale only.
      const touch = matchMedia('(pointer: coarse)').matches
      sampling = () => touch && map.getZoom() < 8 ? 2 : 1
    },
    render(gl, { defaultProjectionData }) {
      const next = model && moving() ? sample : sampling()
      const compare = state.compare && !state.cut
      if (!model || cut !== state.cut || next !== sample || extended !== compare) {
        model?.remove()
        cut = state.cut
        sample = next
        extended = compare
        model = upload(gl, surface(cut, sample, extended))
      }
      gl.useProgram(shader)
      gl.uniformMatrix4fv(
        gl.getUniformLocation(shader, 'matrix'),
        false,
        defaultProjectionData.mainMatrix
      )
      gl.uniform1f(gl.getUniformLocation(shader, 'height'), state.flat ? 0 : state.height)
      gl.disable(gl.CULL_FACE)
      gl.enable(gl.DEPTH_TEST)
      gl.depthMask(true)
      model.draw(moving())
    },
    onRemove(_, gl) {
      model?.remove()
      gl.deleteProgram(shader)
    },
  }
}
