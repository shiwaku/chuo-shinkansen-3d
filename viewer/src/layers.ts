import { PathLayer, ScatterplotLayer } from '@deck.gl/layers'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { position, route, stations, type Sample } from './route'

const red: [number, number, number] = [224, 47, 77]
const white: [number, number, number] = [255, 255, 255]
const params = { depthCompare: 'always' as const, depthWriteEnabled: false }

function railway(factor: number) {
  const path = route.map((point) => position(point, factor))
  const line = (id: string, width: number, color: typeof red) =>
    new PathLayer({
      billboard: true,
      id,
      data: [path],
      getPath: (d) => d,
      getColor: color,
      getWidth: width,
      widthUnits: 'pixels',
      jointRounded: true,
      parameters: params,
    })
  return [
    line('casing', 6, white),
    line('line', 3.4, red),
    new ScatterplotLayer({
      billboard: true,
      id: 'stations',
      data: stations,
      getPosition: (d) => position(d.point, factor),
      getRadius: 5,
      radiusUnits: 'pixels',
      getFillColor: white,
      stroked: true,
      getLineColor: [19, 50, 70],
      getLineWidth: 2.5,
      lineWidthUnits: 'pixels',
      parameters: params,
      updateTriggers: { getPosition: factor },
    }),
  ]
}

export function createOverlay() {
  const overlay = new MapboxOverlay({ interleaved: false })
  let cached: { factor: number; layers: ReturnType<typeof railway> } | undefined
  function clear() {
    // deck.gl finalizes removed layers. Never reuse one when the height
    // is unchanged on the return trip from the basemap.
    cached = undefined
    overlay.setProps({ layers: [] })
  }
  function draw(point: Sample, factor: number) {
    if (cached?.factor !== factor) cached = { factor, layers: railway(factor) }
    const rail = position(point, factor)
    const ground: typeof rail = [point[1], point[2], point[4] * factor]
    const dot = (id: string, p: typeof rail, size: number, color: typeof red) =>
      new ScatterplotLayer({
        billboard: true,
        id,
        data: [p],
        getPosition: (d) => d,
        getRadius: size,
        radiusUnits: 'pixels',
        getFillColor: color,
        stroked: true,
        getLineColor: white,
        lineWidthUnits: 'pixels',
        getLineWidth: 2,
        parameters: params,
      })
    overlay.setProps({
      layers: [
        ...cached.layers,
        new PathLayer({
          billboard: true,
          id: 'depth',
          data: [[rail, ground]],
          getPath: (d) => d,
          widthUnits: 'pixels',
          getWidth: 2,
          getColor: [18, 55, 74],
          parameters: params,
        }),
        dot('ground', ground, 4, [12, 102, 94]),
        dot('cursor', rail, 7, red),
      ],
    })
  }
  return { overlay, draw, clear }
}
