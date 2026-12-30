import type { WebMercatorViewport } from '@deck.gl/core'
import { terrainHeight } from './mesh.js'
import tokaido from '../../data/tokaido.json'

export type Box = { x: number; y: number; w: number; h: number }
export function overlaps(boxes: Box[], x: number, y: number, w: number, h: number) {
  return boxes.some(
    (b) => x < b.x + b.w + 3 && x + w + 3 > b.x && y < b.y + b.h + 3 && y + h + 3 > b.y
  )
}

// Approximate label anchors, not boundaries. Prefer the relief before minor labels.
type Place = [string, number, number, 'range' | 'peak' | 'pref' | 'bay' | 'tokaido-stop']
const stops = tokaido.stations.slice(1, -1).map(([name, index]): Place => {
  const [lon, lat] = tokaido.coordinates[Number(index)]
  return [String(name), lon, lat, 'tokaido-stop']
})
const places: Place[] = [
  ['富士山', 138.73, 35.3666, 'peak'],
  ['南アルプス', 138.11, 35.64, 'range'],
  ['中央アルプス', 137.79, 35.71, 'range'],
  ...stops,
  ['駿河湾', 138.58, 34.98, 'bay'],
  ['相模湾', 139.38, 35.12, 'bay'],
  ['東京湾', 139.85, 35.49, 'bay'],
  ['伊勢湾', 136.78, 34.91, 'bay'],
  ['愛知県', 137.24, 35.01, 'pref'],
  ['静岡県', 138.08, 35.01, 'pref'],
  ['神奈川県', 139.12, 35.34, 'pref'],
  ['岐阜県', 137.08, 35.56, 'pref'],
  ['山梨県', 138.62, 35.76, 'pref'],
  ['東京都', 139.55, 35.75, 'pref'],
  ['長野県', 137.99, 35.84, 'pref'],
]

export function placeNames(container: HTMLElement) {
  const items = places.map(([name, lon, lat, kind]) => {
    const node = document.createElement('span')
    node.className = 'place ' + kind
    node.textContent = name
    node.hidden = true
    container.append(node)
    const landmark = ['熱海', '静岡', '浜松', '豊橋'].includes(name)
    return { lon, lat, kind, node, landmark, alt: terrainHeight(lon, lat) }
  })
  return (view: WebMercatorViewport, boxes: Box[], factor: number, mode: string, compare: boolean) => {
    const small = view.width < 680
    for (const { lon, lat, alt, kind, node, landmark } of items) {
      const stop = kind === 'tokaido-stop'
      const range = kind === 'range'
      const region = kind === 'pref' || kind === 'bay'
      node.hidden =
        mode === 'gsi' ||
        (mode === 'cut' && !range && !stop) ||
        (stop && (!compare || (!landmark && view.zoom < 8))) ||
        (region && (view.zoom > 9 || small)) ||
        (small && range && view.zoom < 7)
      if (node.hidden) continue
      const ground = stop ? terrainHeight(lon, lat, true, true) : alt
      const [cx, cy] = view.project([lon, lat, ground * factor])
      const w = node.offsetWidth,
        h = node.offsetHeight
      const x = cx - w / 2
      const candidates = stop ? [9, -h - 9] : kind === 'peak' ? [-h - 4, 6] : [-h / 2, -h - 3, 4]
      const y = candidates
        .map((d) => cy + d)
        .find(
          (y) =>
            x >= 4 &&
            y >= 4 &&
            x + w <= view.width - 4 &&
            y + h <= view.height - 4 &&
            !overlaps(boxes, x, y, w, h)
        )
      if (y === undefined) {
        node.hidden = true
        continue
      }
      node.style.left = x + 'px'
      node.style.top = y + 'px'
      boxes.push({ x, y, w, h })
    }
  }
}
