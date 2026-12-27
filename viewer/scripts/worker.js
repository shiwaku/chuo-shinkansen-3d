// Installs one consistent build. Only the files in the published shell are cached.
const root = self.registration.scope
const prefix = 'chuo-viewer:' + root + ':'
const version = prefix + '__VERSION__'
const files = new Set(__FILES__.map((path) => new URL(path, root).href))
const index = new URL('index.html', root).href

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(version)
    await cache.addAll([...files].map((url) => new Request(url, { cache: 'reload' })))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter((k) => k.startsWith(prefix) && k !== version)
      .map((k) => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  url.hash = ''
  if (request.mode === 'navigate') url.search = ''
  const key = url.href === root ? index : url.href
  if (!files.has(key)) return
  event.respondWith((async () => {
    const cache = await caches.open(version)
    return (await cache.match(key)) || fetch(request)
  })())
})
