// Integration test for scripts/serve.py with the local Japanese PMTiles.
import { checkRoute } from './route-pixels.mjs'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage({ viewport: { width: 1360, height: 870 } })
const errors = []
const paths = []
page.setDefaultTimeout(25000)
page.on('pageerror', (error) => errors.push(error.message))
page.on('requestfailed', (request) => {
  const failure = request.failure()?.errorText || ''
  if (request.url().includes('/tiles/') && !failure.includes('ABORTED'))
    errors.push(request.url() + ' ' + failure)
})
page.on('response', (response) => {
  if (response.url().includes('/tiles/') && response.status() >= 400)
    errors.push(response.url() + ' ' + response.status())
  if (response.status() === 200) paths.push(new URL(response.url()).pathname)
})
async function settle() {
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(850)
  assert.ok(await page.locator('#status').isHidden(), await page.locator('#status').textContent())
}
try {
  await mkdir('test-results', { recursive: true })
  await page.goto(process.argv[2] || 'http://127.0.0.1:4173/')
  await page.waitForSelector('[data-mode=gsi][aria-pressed="false"]')
  await settle()
  assert.equal(await page.locator('[data-mode="3d"]').getAttribute('aria-pressed'), 'true')
  assert.ok(await page.locator('#height').isVisible())
  assert.equal(await page.locator('.station:visible').count(), 6)
  assert.ok(!paths.some((p) => p.startsWith('/tiles/')))
  await page.click('[data-mode=gsi]')
  await page.waitForSelector('#dem-info:visible')
  await settle()
  assert.ok(paths.some((p) => p.startsWith('/tiles/vector/')))
  await page.screenshot({ path: 'test-results/archives.png' })
  await checkRoute(page, 'real tiles')
  const image = () => page.locator('.maplibregl-canvas').screenshot()
  await page.locator('#opacity').fill('0')
  await settle()
  const plain = await image()
  await page.locator('#opacity').fill('85')
  await settle()
  assert.notDeepEqual(await image(), plain)
  await page.click('#detail')
  await page.waitForFunction(() =>
    document.querySelector('#dem-info').textContent.includes('Z16 ／')
  )
  await settle()
  assert.ok(paths.some((p) => p.startsWith('/tiles/dem/16/')))
  await page.screenshot({ path: 'test-results/archives-detail.png' })
  await page.setViewportSize({ width: 1320, height: 870 })
  await settle()
  assert.match(await page.locator('#dem-info').innerText(), /Z16 ／/)
  const distance = async () => Number(await page.locator('#distance').innerText())
  const start = await distance()
  await page.click('#play')
  await page.waitForFunction(
    (d) => Number(document.querySelector('#distance').textContent) > d,
    start
  )
  await page.waitForTimeout(1600)
  await page.click('#play')
  const end = await distance()
  assert.ok(end > start && end < start + 4, 'Zoomed playback: ' + start + ' → ' + end)
  await settle()
  await page.click('#reset')
  await page.getByRole('button', { name: '名古屋駅' }).click()
  await page.click('#detail')
  await page.waitForFunction(() =>
    document.querySelector('#dem-info').textContent.includes('Z14 ／')
  )
  await settle()
  // Exercise the external photo failure path without contacting GSI.
  await page.route('https://cyberjapandata.gsi.go.jp/**', (r) => r.abort('failed'))
  await page.check('#aerial')
  await page.waitForSelector('#status:visible')
  await page.uncheck('#aerial')
  await settle()
  await page.click('#reset')
  for (const [width, height] of [
    [320, 590],
    [390, 844],
    [768, 660],
    [1360, 650],
    [1360, 870],
  ]) {
    await page.setViewportSize({ width, height })
    await settle()
    const stations = page.locator('.station')
    assert.equal(await stations.count(), 6)
    for (let i = 0; i < 6; i++) await stations.nth(i).click({ trial: true, timeout: 2500 })
  }
  await page.click('[data-mode=cut]')
  await settle()
  assert.equal(await page.locator('.station:visible').count(), 6)
  await checkRoute(page, 'real tiles to cut')
  await page.click('[data-mode=gsi]')
  await settle()
  await page.click('#detail')
  await page.waitForFunction(
    () => location.hash.includes('map=16/') && location.hash.includes('mode=gsi')
  )
  const detailURL = page.url()
  await page.click('[data-mode=cut]')
  await settle()
  await page.goto(detailURL)
  await page.waitForSelector('[data-mode=gsi][aria-pressed="true"]')
  await settle()
  assert.match(await page.locator('#dem-info').innerText(), /Z14 ／/)
  assert.equal(page.url(), detailURL)
  assert.equal(await distance(), 285.6)
  await page.reload()
  await page.waitForSelector('[data-mode=gsi][aria-pressed="true"]')
  await settle()
  assert.equal(page.url(), detailURL)
  assert.equal(await distance(), 285.6)
  assert.match(await page.locator('#dem-info').innerText(), /Z14 ／/)
  assert.deepEqual(errors, [])
  console.log(
    'Real PMTiles: GSI vector, multiply opacity, Z16, Z14 fallback, playback, photo failure recovery, responsive labels and cross-section passed.'
  )
} finally {
  await browser.close()
}
