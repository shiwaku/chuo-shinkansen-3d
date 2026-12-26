import { readFileSync, writeFileSync } from 'node:fs'
const local = process.argv.includes('--local')
const dir = local ? 'dist-local/' : 'dist/'
const read = (path) => readFileSync(dir + path, 'utf8')
const notices =
  read('licenses.md') +
  '\n\n## maplibre-multiply-blend-demo (pale style)\n\n' +
  readFileSync('../docs/maplibre-multiply-blend-demo-LICENSE.txt', 'utf8')
writeFileSync(dir + 'licenses.md', notices)
const licenses = notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const index = read('index.html').replace(
  '<pre id="licenses"></pre>',
  () => '<pre id="licenses">' + licenses + '</pre>'
)
if (!index.includes('MapLibre contributors')) throw Error('License notices missing')
writeFileSync(dir + 'index.html', index)
const html = index
  .replace(
    /<link rel="stylesheet"[^>]*href="([^"]+)".*?>/,
    (_, file) => '<style>' + read(file) + '</style>'
  )
  .replace(
    /<script type="module"[^>]*src="([^"]+)".*?<\/script>/,
    (_, file) =>
      '<script type="module">' + read(file).replace(/<\/script/gi, '<\\/script') + '</script>'
  )
if (/<(?:script [^>]*src|link [^>]*href)="\.\//.test(html)) throw Error('External assets remain')
writeFileSync(local ? '../ChuoLinear-MapLibre-Local.html' : '../ChuoLinear-MapLibre.html', html)
