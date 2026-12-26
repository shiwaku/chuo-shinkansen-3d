import data from '#model'

export type Sample = [km: number, lng: number, lat: number, rail: number, ground: number]
export const route = data.route as Sample[]
export const stops = data.stops as [string, number][]
export const lengthKm = route.at(-1)![0]

export function atKm(km: number): Sample {
  let left = 0,
    right = route.length - 1
  while (right - left > 1) {
    const mid = (left + right) >> 1
    if (route[mid][0] < km) left = mid
    else right = mid
  }
  const a = route[left],
    b = route[right]
  return km - a[0] < b[0] - km ? a : b
}

export const stations = stops.map(([name, km]) => ({ name, km, point: atKm(km) }))
export function position([, lng, lat, rail]: Sample, factor: number): [number, number, number] {
  return [lng, lat, rail * factor]
}
