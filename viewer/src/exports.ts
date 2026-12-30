import data from '#model'
import { route, stations } from './route'
import { makeGLB } from './glb.js'
import type { DetailGrid } from './detail-grid'
import type { triangulate } from './mesh.js'

export const local = import.meta.env?.MODE === 'localdata'
export const modelInfo = local
  ? '手元の資料から読み取った概略線と線路標高です。元の地図と縦断面図の再利用条件は未確認です。公開用には使用しないでください。'
  : '6駅の概略座標を直線でつないだ模式線です。線路標高はＪＲ東海の工事実施計画の縦断面図を参考にした少数の概算値を線形補間しています。公式の線形・設計値ではありません。'
export const credit =
  '国土地理院 基盤地図情報（数値標高モデル）を加工 · Mapterhorn Terrain 各地点の最大ズーム（上限 Z16） https://mapterhorn.com/attribution/ — produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.'
const prefix = local ? 'ChuoLinear-Local' : 'ChuoLinear-Schematic'

function download(name: string, body: BlobPart, type: string) {
  const anchor = document.createElement('a')
  anchor.download = prefix + name
  anchor.href = URL.createObjectURL(new Blob([body], { type }))
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 5000)
}

export function saveDetail(
  grid: DetailGrid, mesh: ReturnType<typeof triangulate>, factor: number
) {
  const bytes = makeGLB(mesh.cut, factor, credit, modelInfo, { grid, mesh })
  const km = grid.selected[4].toFixed(1)
  download(`-Detail-${km}km-${mesh.cut ? 'Cut' : 'Full'}-${factor}x.glb`, bytes, 'model/gltf-binary')
}

export function setupExports(state: { cut: boolean; height: number }) {
  const button = (id: string) => document.getElementById(id)!
  button('source').textContent = button('export-info').textContent = modelInfo
  button('edition').textContent = local ? '手元の概略線' : '6駅を結ぶ模式線'
  for (const node of document.querySelectorAll('#about .notice, #downloads .notice')) node.textContent = credit
  button('info').onclick = () => (button('about') as HTMLDialogElement).showModal()
  button('save').onclick = () => (button('downloads') as HTMLDialogElement).showModal()
  button('credits').onclick = () =>
    download('-sources.txt', modelInfo + '\n' + credit, 'text/plain')
  button('glb').onclick = () => {
    const bytes = makeGLB(state.cut, state.height, credit, modelInfo)
    download(`-${state.cut ? 'Cut' : 'Full'}-${state.height}x.glb`, bytes, 'model/gltf-binary')
  }
  button('csv').onclick = () => {
    const rows = route.map((p, i) =>
      [
        ...p,
        stations.find((s) => s.km === p[0])?.name ?? '',
        local ? 'local' : 'schematic',
        data.ground_zoom?.[i] ?? '',
        credit,
      ].join(',')
    )
    download(
      '.csv',
      '\ufeffkm_from_shinagawa,longitude,latitude,rail_m_approx,ground_m_mapterhorn,station,model,ground_zoom,attribution\r\n' +
        rows.join('\r\n'),
      'text/csv;charset=utf-8'
    )
  }
  button('geo').onclick = () => {
    const features = [
      {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: route.map((p) => p.slice(1, 3)) },
        properties: {
          model: modelInfo,
          km: route.map((p) => p[0]),
          rail_m_approx: route.map((p) => p[3]),
        },
      },
      ...stations.map(({ name, km, point: p }) => ({
        type: 'Feature',
        properties: { name, km, rail_m_approx: p[3] },
        geometry: { type: 'Point', coordinates: p.slice(1, 3) },
      })),
    ]
    download(
      '.geojson',
      JSON.stringify({ type: 'FeatureCollection', features }),
      'application/geo+json'
    )
  }
}
