import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { checkRoute } from './route-pixels.mjs'

const server = await preview({
  base: '/chuo-shinkansen-3d/',
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const browser = await chromium.launch({
  channel: process.env.BROWSER || 'chrome',
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  })
  const errors = []
  context.on('weberror', (e) => errors.push(e.error().message))
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const url = server.resolvedUrls.local[0]
  assert.ok(url.endsWith('/chuo-shinkansen-3d/'))
  await page.goto(url)
  const ready = () => page.waitForSelector('[data-mode="3d"][aria-pressed=true]:visible ~ [data-mode=gsi][aria-pressed=false]')
  await ready()
  await page.waitForFunction(() => navigator.serviceWorker.controller)
  const app = await page.evaluate(async () => {
    const manifest = document.querySelector('link[rel=manifest]').href
    const config = await (await fetch(manifest)).json()
    for (const icon of config.icons) {
      const img = new Image()
      img.src = new URL(icon.src, manifest)
      await img.decode()
      if (img.naturalWidth + 'x' + img.naturalHeight !== icon.sizes) throw Error(icon.src)
    }
    return [config.display, new URL(config.start_url, manifest).href,
      (await navigator.serviceWorker.ready).scope]
  })
  assert.deepEqual(app, ['standalone', url, url])
  async function layout(width, height) {
    await page.setViewportSize({ width, height })
    await page.waitForFunction(() => {
      const map = document.querySelector('#map')
      return Math.abs(map.querySelector('canvas').clientWidth - map.clientWidth) <= 1 &&
        document.querySelectorAll('.station:not([hidden])').length === 6
    })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const problems = await page.evaluate(() => {
      const doc = document.documentElement
      const bad = []
      if (doc.scrollWidth > innerWidth || doc.scrollHeight > innerHeight) bad.push('scroll')
      for (const el of document.querySelectorAll('button, input, #plot, #credit, .readings')) {
        const b = el.getBoundingClientRect()
        if (!b.width || !b.height) continue
        if (b.left < -1 || b.top < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1)
          bad.push(el.id || el.className)
        if (el.matches('button,input') && !el.contains(document.elementFromPoint(
          b.x + b.width / 2, b.y + b.height / 2))) bad.push('covered ' + (el.id || el.textContent))
      }
      return bad
    })
    assert.deepEqual(problems, [], width + 'x' + height + ': ' + problems.join(', '))
    console.log('Touch layout', width, height)
  }
  await layout(1280, 820)
  await page.reload()
  await ready()
  for (const [w, h] of [
    [390, 844], [320, 568], [320, 480], [360, 640], [768, 541], [900, 565], [920, 600],
    [844, 390], [667, 375], [568, 320], [390, 844],
  ]) {
    await layout(w, h)
    if (h <= 540) {
      assert.ok(await page.locator('#plot').isHidden())
      await page.tap('#toggle-plot')
      await page.waitForSelector('#plot')
      await layout(w, h)
      await page.locator('#plot').tap({ position: { x: 3, y: 30 } })
      assert.equal(await page.innerText('#distance'), '285.6')
      await page.tap('#toggle-plot')
    }
  }
  for (const [open, dialog] of [['#info', '#about'], ['#save', '#downloads']]) {
    await page.tap(open)
    await page.waitForSelector(dialog)
    assert.ok(await page.locator(dialog).evaluate((d) => d.scrollWidth <= d.clientWidth))
    await page.tap(dialog + ' form button')
  }
  // Flick across the profile and immediately tap the line legend.
  const input = await context.newCDPSession(page)
  const box = await page.locator('#plot').boundingBox()
  const drag = (type, offset) => input.send('Input.dispatchTouchEvent', {
    type,
    touchPoints: offset == null ? [] : [{ x: box.x + offset, y: box.y + 25, id: 3 }],
  })
  await drag('touchStart', 35)
  for (let x = 70; x <= 350; x += 35) await drag('touchMove', x)
  await drag('touchEnd')
  assert.equal(await page.innerText('#distance'), '0.0')
  await page.tap('#line-style')
  assert.equal(await page.getAttribute('#line-style', 'aria-pressed'), 'false')
  await page.tap('#line-style')
  await input.detach()
  await page.getByRole('button', { name: '長野県駅' }).tap()
  assert.equal(await page.innerText('#distance'), '177.5')
  await page.tap('#play')
  await page.waitForFunction(() => Number(document.querySelector('#distance').textContent) > 177.5)
  await page.tap('#play')
  const paused = await page.innerText('#distance')
  assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('km'), paused)
  await page.reload()
  await ready()
  assert.equal(await page.innerText('#distance'), paused)
  await page.tap('#line-style')
  await page.tap('#reset')
  await checkRoute(page, 'touch red before GPU reset', false)
  await page.waitForSelector('.screen-route')
  await page.evaluate(() => new Promise((resolve) => {
    const canvas = document.querySelector('.maplibregl-canvas')
    const ext = canvas.getContext('webgl2').getExtension('WEBGL_lose_context')
    canvas.addEventListener('webglcontextlost', () => {
      setTimeout(() => {
        resolve(document.querySelector('#panel').inert)
        ext.restoreContext()
      }, 150)
    }, { once: true })
    ext.loseContext()
  })).then((paused) => assert.equal(paused, true))
  await page.waitForSelector('#panel:not([inert])')
  await page.waitForSelector('#status', { state: 'hidden' })
  await checkRoute(page, 'touch red after GPU reset', false)
  assert.equal(await page.getAttribute('#line-style', 'aria-pressed'), 'false')
  await context.setOffline(true)
  await page.waitForSelector('#connection')
  await page.goto(url + '?launch=offline#mode=gsi&map=16/35.6/138.2')
  await ready()
  assert.equal(await page.isDisabled('#detail'), true)
  assert.equal(await page.isDisabled('[data-mode=gsi]'), true)
  await page.waitForFunction(() => document.querySelectorAll('.station:not([hidden])').length === 6)
  for (const mode of ['cut', 'top', '3d']) {
    await page.tap('[data-mode="' + mode + '"]')
    assert.equal(await page.getAttribute('[data-mode="' + mode + '"]', 'aria-pressed'), 'true')
  }
  await page.locator('#plot').tap({ position: { x: 3, y: 25 } })
  await checkRoute(page, 'touch split after offline restart')
  await page.tap('#alps')
  await page.waitForFunction(() => {
    const c = document.querySelector('.screen-route')
    const box = c.getBoundingClientRect()
    const top = document.querySelector('#tools').getBoundingClientRect().bottom - box.top
    const pixels = c.getContext('2d').getImageData(c.width / 2, 0, 1, c.height).data
    // The green ground marker must be visible below the height slider.
    const green = pixels.findIndex((red, i) =>
      i % 4 === 0 && red === 12 && pixels[i + 1] === 102 && pixels[i + 2] === 94)
    return green / 4 * box.height / c.height > top
  })
  await context.setOffline(false)
  await page.waitForSelector('#detail:enabled')
  assert.deepEqual(errors, [])
  console.log('Passed: mobile gestures, PWA scope, icons, offline navigation and recovery')
} finally {
  await browser.close()
  await server.close()
}
