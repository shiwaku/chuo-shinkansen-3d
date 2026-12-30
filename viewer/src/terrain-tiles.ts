// The public endpoint and the optional local archive serve the same
// Terrarium DEM. Missing children are cached separately from their parent.
export const maximum = 16
type Tile = { blob: Blob; level: number }
type Request = {
  promise: Promise<Tile | null>
  controller: AbortController
  pending: boolean
  users: number
}

export function terrainTiles(archives: boolean, request: typeof fetch = fetch) {
  const cache = new Map<string, Request>()
  const sources = new WeakMap<Blob, string>()

  function start(path: string, level: number): Request {
    const url = archives ? '/tiles/dem/' + path : 'https://tiles.mapterhorn.com/' + path + '.webp'
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)])
    const promise = request(url, { signal }).then(async (r) => {
      if (r.status === 204 || r.status === 404) return null
      if (!r.ok) throw Error('DEM ' + path + ' HTTP ' + r.status)
      const blob = await r.blob()
      if (!blob.size) throw Error('標高タイルが空です')
      sources.set(blob, path)
      return { blob, level }
    })
    const item = { promise, controller, pending: true, users: 0 }
    cache.set(path, item)
    if (cache.size > 100) cache.delete(cache.keys().next().value!)
    return item
  }

  async function load(z: number, x: number, y: number, signal?: AbortSignal): Promise<Tile> {
    signal?.throwIfAborted()
    const path = [z, x, y].join('/')
    const item = cache.get(path) ?? start(path, z)
    item.users++
    const release = () => {
      // A detail dialog, basemap and hillshade can share the same request.
      item.users--
      if (item.users === 0 && item.pending) {
        if (cache.get(path) === item) cache.delete(path)
        item.controller.abort()
      }
    }
    signal?.addEventListener('abort', release, { once: true })
    let result: Tile | null
    try {
      result = await item.promise
    } catch (error) {
      if (cache.get(path) === item) cache.delete(path)
      throw error
    } finally {
      item.pending = false
      signal?.removeEventListener('abort', release)
      if (!signal?.aborted) release()
    }
    signal?.throwIfAborted()
    if (result) return result
    if (z === 0) throw Error('標高タイルが見つかりません')
    return load(z - 1, x >> 1, y >> 1, signal)
  }

  return {
    load,
    peek: (z: number, x: number, y: number) => cache.get([z, x, y].join('/'))?.promise,
    discard(blob: Blob) {
      const path = sources.get(blob)
      if (path) cache.delete(path)
    },
  }
}

export async function neighbourhood(
  source: ReturnType<typeof terrainTiles>, x: number, y: number, signal: AbortSignal,
  decode: (blob: Blob) => Promise<Float32Array>
) {
  const pixels = new Map<Blob, Promise<Float32Array>>()
  return Promise.all(Array.from({ length: 9 }, async (_, i) => {
    const { blob, level } = await source.load(maximum, x + i % 3 - 1, y + Math.floor(i / 3) - 1, signal)
    signal.throwIfAborted()
    let values = pixels.get(blob)
    if (!values) {
      values = decode(blob).catch(error => {
        if (!signal.aborted) source.discard(blob)
        throw error
      })
      pixels.set(blob, values)
    }
    const data = await values
    signal.throwIfAborted()
    return { level, data }
  }))
}
