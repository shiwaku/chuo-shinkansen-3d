import { PathLayer, ScatterplotLayer } from '@deck.gl/layers'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { position, route, stations, sections, railColors, type Sample } from './route'

const red: [number, number, number] = [224, 47, 77]
const white: [number, number, number] = [255, 255, 255]
const params = { depthCompare: 'always' as const, depthWriteEnabled: false }

function rgb(hex: string): typeof red {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as typeof red
}
function railway(factor: number, split: boolean) {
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
    line('casing', split ? 4.6 : 6, white),
    line('line', split ? 2.7 : 3.4, split ? rgb(railColors.below) : red),
    ...(split
      ? [
          new PathLayer({
            id: 'above',
            billboard: true,
            data: sections
              .filter((s) => !s.below)
              .map((s) => s.points.map((p) => position(p, factor))),
            getPath: (d) => d,
            getColor: rgb(railColors.above),
            getWidth: 2.7,
            widthUnits: 'pixels',
            jointRounded: true,
            capRounded: true,
            parameters: params,
          }),
        ]
      : []),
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
  const overlay = new MapboxOverlay({ interleaved: false, useDevicePixels: Math.min(devicePixelRatio, 2) })
  let cached: { factor: number; split: boolean; layers: ReturnType<typeof railway> } | undefined
  function draw(point: Sample, factor: number, split: boolean) {
    if (cached?.factor !== factor || cached.split !== split)
      cached = { factor, split, layers: railway(factor, split) }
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
  return { overlay, draw }
}
