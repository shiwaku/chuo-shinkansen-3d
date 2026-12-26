import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const local = process.argv.includes('--local')
const file = new URL(
  '../../ChuoLinear-MapLibre' + (local ? '-Local' : '') + '.html',
  import.meta.url
)
const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
const requests = []
const page = await browser.newPage({
  viewport: { width: 1360, height: 870 },
  offline: true,
  colorScheme: 'light',
})
page.setDefaultTimeout(25000)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text())
})
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) requests.push(r.url())
})
const text = (selector) => page.locator(selector).innerText()
const check = async () => {
  await page.waitForSelector('#status', { state: 'hidden' })
  await page.waitForSelector('[data-mode=gsi][aria-pressed="false"]')
  assert.equal(await page.locator('[data-mode="3d"]').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('.station:visible').count(), 6)
  assert.equal(await text('#edition'), local ? '手元の概略線' : '6駅を結ぶ模式線')
  assert.equal(await page.locator('main canvas').count(), 2)
  assert.match(await page.locator('#licenses').textContent(), /MapLibre contributors/)
}
async function save(id) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#' + id)])
  return readFile(await download.path())
}
async function screenshot(name) {
  await page.waitForTimeout(450)
  await page.screenshot({ path: 'test-results/' + (local ? 'local-' : '') + name + '.png' })
  if (
    !local &&
    process.env.GITHUB_EVENT_NAME === 'pull_request' &&
    ['default', 'mobile', 'top'].includes(name)
  ) {
    const image = await page.screenshot({ type: 'jpeg', quality: 89 })
    for (let i = 0; i < image.length; i += 4500)
      console.log('PREVIEW_' + name + ' ' + image.subarray(i, i + 4500).toString('base64'))
  }
}

try {
  await mkdir('test-results', { recursive: true })
  await page.goto(file.href)
  await check()
  await screenshot('default')
  assert.equal(await page.locator('#labels.vertical .station:visible').count(), 6)
  assert.ok((await page.locator('.place.range:visible').count()) >= 1)
  assert.ok((await page.locator('.place.bay:visible').count()) >= 1)
  const plot = page.locator('#plot')
  const bounds = await plot.boundingBox()
  await plot.click({ position: { x: 3, y: 30 } })
  assert.equal(await text('#distance'), '285.6')
  await plot.click({ position: { x: bounds.width - 3, y: 30 } })
  assert.equal(await text('#distance'), '0.0')
  await plot.press('ArrowLeft')
  assert.equal(await text('#distance'), '1.0')
  await plot.press('ArrowRight')
  assert.equal(await text('#distance'), '0.0')
  const initial = new URLSearchParams(new URL(page.url()).hash.slice(1))
  assert.equal(initial.get('mode'), '3d')
  assert.match(initial.get('map'), /\/35\.46\/138\.31\/0\/47$/)
  await page.getByRole('button', { name: '長野県駅' }).click()
  assert.equal(await text('#distance'), '177.5')
  await page.click('[data-mode=cut]')
  await page.locator('#factor').press('End')
  assert.equal(await text('#mult'), '30倍')
  await page.locator('#factor').press('Home')
  assert.equal(await text('#mult'), '1倍')
  await page.locator('#factor').fill('14')
  await page.click('#save')
  const glb = await save('glb')
  assert.equal(glb.readUInt32LE(0), 0x46546c67)
  assert.equal(glb.readUInt32LE(8), glb.length)
  const metadata = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
  assert.equal(metadata.extras.vertical_exaggeration, 14)
  assert.equal(metadata.extras.terrain_grid_m, 125)
  assert.ok(metadata.accessors[0].count > 1_000_000)
  assert.equal(metadata.meshes.length, 8)
  assert.match(metadata.meshes[0].name, /断面/)
  assert.match(metadata.asset.copyright, /Copernicus/)
  const csv = (await save('csv')).toString()
  assert.equal(csv.split('\r\n').length, 1432)
  const geo = JSON.parse(await save('geo'))
  assert.equal(geo.features.length, 7)
  const model = JSON.parse(await readFile('../data/' + (local ? 'local' : 'model') + '.json'))
  assert.deepEqual(
    geo.features[0].geometry.coordinates,
    model.route.map((p) => p.slice(1, 3))
  )
  assert.deepEqual(
    geo.features[0].properties.rail_m_approx,
    model.route.map((p) => p[3])
  )
  assert.match((await save('credits')).toString(), /Mapterhorn/)
  await page.keyboard.press('Escape')
  await page.click('#alps')
  await screenshot('alps')
  await page.waitForFunction(() => {
    const params = new URLSearchParams(location.hash.slice(1))
    return params.get('map')?.endsWith('/0/66') && params.get('mode') === 'cut'
  })
  const alpsURL = page.url()
  await page.reload()
  await page.waitForSelector('[data-mode=cut][aria-pressed="true"]')
  await page.waitForTimeout(400)
  assert.equal(page.url(), alpsURL)
  await page.click('#reset')
  await screenshot('cut')
  await page.click('[data-mode=top]')
  await screenshot('top')
  await page.locator('#plot').press('Home')
  assert.equal(await text('#distance'), '0.0')
  await page.click('#play')
  await page.waitForFunction(() => Number(document.querySelector('#distance').textContent) > 0.4)
  await page.click('#play')
  assert.equal(await page.locator('#play').getAttribute('aria-label'), '再生')
  await page.click('#theme')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('[data-mode="3d"]')
  await check()
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  await screenshot('mobile')
  assert.deepEqual(requests, [])
  assert.deepEqual(errors, [])
  await page.context().setOffline(false)
  if (!local) {
    const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
    try {
      await page.goto(server.resolvedUrls.local[0])
      await check()
    } finally {
      await server.close()
    }
  }
  assert.deepEqual(errors, [])
  console.log('Passed:', file.pathname.split('/').at(-1))
} finally {
  await browser.close()
}
