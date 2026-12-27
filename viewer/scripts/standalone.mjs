import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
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
// Only the hosted public build needs app links and a scoped service worker.
const hosted = local ? index : index.replace(
  '<link rel="icon" href="data:," />',
  '<link rel="icon" href="./icon-192.png" />\n' +
  '    <link rel="apple-touch-icon" href="./apple-touch-icon.png" />\n' +
  '    <link rel="manifest" href="./manifest.webmanifest" />'
)
writeFileSync(dir + 'index.html', hosted)
if (!local) {
  const files = [
    'index.html', 'manifest.webmanifest', 'apple-touch-icon.png',
    ...JSON.parse(read('manifest.webmanifest')).icons.map((icon) => icon.src),
    ...readdirSync(dir + 'assets').map((name) => 'assets/' + name),
  ]
  const template = readFileSync('scripts/worker.js', 'utf8')
  const version = createHash('sha256').update(template)
  for (const path of files) version.update(path).update(readFileSync(dir + path))
  writeFileSync(dir + 'sw.js', template
    .replace('__VERSION__', version.digest('hex').slice(0, 16))
    .replace('__FILES__', JSON.stringify(files)))
}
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
