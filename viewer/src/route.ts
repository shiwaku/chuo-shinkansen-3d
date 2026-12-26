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

// Split at the interpolated height crossing, not at the nearest station.
// These are visual estimates, not surveyed tunnel portals.
export const railColors = { above: '#de267b', below: '#1156ae', red: '#df304e' }
export const sections: { below: boolean; points: Sample[] }[] = []
for (let i = 1; i < route.length; i++) {
  const a = route[i - 1],
    b = route[i]
  const da = a[3] - a[4],
    db = b[3] - b[4]
  if (da * db < 0) {
    const t = da / (da - db)
    const crossing = a.map((v, k) => v + t * (b[k] - v)) as Sample
    append(a, crossing, da < 0)
    append(crossing, b, db < 0)
  } else append(a, b, da + db < 0)
}
function append(a: Sample, b: Sample, below: boolean) {
  const last = sections.at(-1)
  if (last && last.below === below) last.points.push(b)
  else sections.push({ below, points: [a, b] })
}

export const stations = stops.map(([name, km]) => ({ name, km, point: atKm(km) }))
export function position([, lng, lat, rail]: Sample, factor: number): [number, number, number] {
  return [lng, lat, rail * factor]
}
