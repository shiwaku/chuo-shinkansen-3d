import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { tint } from '../src/relief.js'
import { checkRoute } from './route-pixels.mjs'

const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 780 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text().slice(0, 240))
  })
  // Isolate the WebGL/GeoJSON lifecycle from third-party tile availability.
  const flat = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'rgb(128,70,0)'
    ctx.fillRect(0, 0, 512, 512)
    return canvas.toDataURL().split(',')[1]
  })
  const url = server.resolvedUrls.local[0]
  await page.route(url, async (r) => {
    const res = await r.fetch()
    await r.fulfill({
      response: res,
      body: (await res.text()).replace('<html ', '<html data-archives="true" '),
    })
  })
  await page.route('**/tiles/dem/**', (r) =>
    r.fulfill({ contentType: 'image/png', body: Buffer.from(flat, 'base64') })
  )
  await page.route('**/tiles/vector/**', (r) =>
    r.fulfill({ contentType: 'application/x-protobuf', body: Buffer.alloc(0) })
  )
  await page.goto(url)
  await page.waitForSelector('[data-mode=gsi][aria-pressed="false"]')
  await checkRoute(page, 'initial')
  async function switchMode(mode) {
    await page.click('[data-mode="' + mode + '"]')
    await page.waitForSelector('[data-mode="' + mode + '"][aria-pressed="true"]')
  }

  await switchMode('gsi')
  await checkRoute(page, 'two-colour GSI')
  // An empty vector tile leaves the pale style background. Compare a uniform
  // patch at 0% and 100% with the product of the background and the 70m tint.
  async function patch() {
    const b = await page.locator('#map').boundingBox()
    const png = await page.screenshot({
      clip: {
        x: Math.round(b.x + b.width * 0.5),
        y: Math.round(b.y + b.height * 0.7),
        width: 24,
        height: 24,
      },
    })
    return page.evaluate(async (data) => {
      const bitmap = await createImageBitmap(
        new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' })
      )
      const ctx = new OffscreenCanvas(24, 24).getContext('2d')
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      const pixels = ctx.getImageData(0, 0, 24, 24).data
      return [0, 1, 2].map((c) => pixels.filter((_, i) => i % 4 === c).sort()[288])
    }, png.toString('base64'))
  }
  async function checkOpacity(percent, expected) {
    await page.locator('#opacity').fill(String(percent))
    assert.equal(await page.locator('#opacity-value').innerText(), percent + '%')
    // Headless software rendering may take multiple frames to present a tile.
    const deadline = Date.now() + 12000
    let rgb
    do {
      rgb = await patch()
      if (rgb.every((channel, i) => Math.abs(channel - expected[i]) < 10)) return rgb
      await page.waitForTimeout(200)
    } while (Date.now() < deadline)
    assert.fail('Opacity ' + percent + '%, RGB ' + rgb + ' expected ' + expected)
  }
  // pale.json background at 4 <= zoom < 8 on an empty vector tile.
  const plain = await checkOpacity(0, [205, 220, 240])
  const color = new Uint8ClampedArray(3)
  tint(color, 0, 70, 0, 0)
  const expected = plain.map((channel, i) => Math.round((channel * color[i]) / 255))
  const shaded = await checkOpacity(100, expected)
  console.log('GSI background, multiplied and expected RGB', plain, shaded, expected)
  // Restoring the camera and the route alone is insufficient: the actual
  // render-to-texture result must survive a lost main WebGL context.
  await page.evaluate(() => new Promise((resolve) => {
    const canvas = document.querySelector('.maplibregl-canvas')
    const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    canvas.addEventListener('webglcontextlost', () => {
      setTimeout(() => {
        ext.restoreContext()
        resolve()
      }, 150)
    }, { once: true })
    ext.loseContext()
  }))
  await page.waitForSelector('#panel:not([inert])')
  await checkOpacity(100, expected)
  await checkRoute(page, 'GSI after GPU reset')
  await page.locator('#opacity').fill('85')

  await page.click('#line-style')
  await checkRoute(page, 'red GSI', false)
  await page.click('#line-style')
  await checkRoute(page, 'GSI back to split')
  await page.click('#line-style')
  await checkRoute(page, 'GSI red again', false)
  await switchMode('3d')
  await checkRoute(page, 'red 3d', false)
  // Each directed transition between the four modes, including all exits from GSI.
  for (const mode of [
    'gsi',
    '3d',
    'cut',
    'gsi',
    'cut',
    'top',
    'gsi',
    'top',
    'cut',
    '3d',
    'top',
    '3d',
  ]) {
    await switchMode(mode)
    await checkRoute(page, mode, false)
  }
  await page.evaluate(() => {
    for (const mode of ['gsi', 'cut', 'gsi', 'top', 'gsi', '3d'])
      document.querySelector('[data-mode="' + mode + '"]').click()
  })
  await checkRoute(page, 'rapid switches', false)
  await page.click('#line-style')
  assert.equal(await page.locator('#line-style').getAttribute('aria-pressed'), 'true')
  // Changing the factor must not mask reuse of an already finalized layer.
  await page.locator('#factor').fill('30')
  await checkRoute(page, '3d at 30x')
  await switchMode('gsi')
  await checkRoute(page, 'gsi after 30x')
  await switchMode('cut')
  assert.equal(await page.locator('#factor').inputValue(), '30')
  await checkRoute(page, 'cut after 30x round trip')

  // Start a fresh document with native terrain and no existing Deck instance.
  await switchMode('gsi')
  await page.waitForFunction(() => {
    const hash = new URLSearchParams(location.hash.slice(1))
    return hash.get('mode') === 'gsi' && hash.get('map')?.includes('/35.37/138.31')
  })
  await page.reload()
  await page.waitForSelector('[data-mode=gsi][aria-pressed="true"]')
  await checkRoute(page, 'gsi from URL')
  await switchMode('3d')
  await checkRoute(page, '3d after gsi from URL')
  await page.setViewportSize({ width: 360, height: 640 })
  await switchMode('gsi')
  await page.waitForFunction(() => document.querySelectorAll('.station:not([hidden])').length === 6)
  await page.click('#line-style')
  await checkRoute(page, 'mobile red GSI', false)
  await switchMode('3d')
  await checkRoute(page, 'mobile red after GSI', false)
  await page.evaluate(() => {
    const gl = document.querySelector('#deckgl-overlay').getContext('webgl2')
    gl.getExtension('WEBGL_lose_context').loseContext()
  })
  await page.waitForSelector('.screen-route')
  await checkRoute(page, '2D fallback after lost deck context', false)
  await switchMode('gsi')
  await checkRoute(page, 'fallback to GSI', false)
  await switchMode('cut')
  await checkRoute(page, 'fallback cut after GSI', false)
  await page.goto(url + '#mode=gsi&map=16/35.171/136.882/0/40')
  await page.waitForFunction(() => document.querySelector('#distance').textContent === '285.6')
  await page.goto(url + '#mode=top&map=invalid')
  await page.waitForFunction(() => document.querySelectorAll('.station:not([hidden])').length === 6)
  assert.equal(await page.getAttribute('[data-mode=top]', 'aria-pressed'), 'true')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server.close()
}
