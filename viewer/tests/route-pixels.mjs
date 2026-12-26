import assert from 'node:assert/strict'

// Measure the composited map only. A red cursor, selected label or profile
// cannot substitute for a route crossing all five station intervals.
export async function checkRoute(page, name, split = true) {
  const map = page.locator('#map')
  let coverage
  for (let attempt = 0; attempt < 4; attempt++) {
    const shot = await map.screenshot({ scale: 'css' })
    coverage = await page.evaluate(
      async ({ encoded, split }) => {
        const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
        const bitmap = await createImageBitmap(new Blob([data], { type: 'image/png' }))
        const { width, height } = bitmap
        const ctx = new OffscreenCanvas(width, height).getContext('2d')
        ctx.drawImage(bitmap, 0, 0)
        bitmap.close()
        const pixels = ctx.getImageData(0, 0, width, height).data
        const columns = new Uint8Array(width)
        let pink = 0,
          blue = 0
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i],
            g = pixels[i + 1],
            b = pixels[i + 2]
          const isPink = r > 185 && g < 88 && b >= 105 && b < 160 && b - g >= 58
          const isBlue = r < 60 && g > 55 && g < 125 && b > 140 && b < 211 && b - g > 60
          if (isPink) pink++
          if (isBlue) blue++
          if (
            split
              ? isPink || isBlue
              : r > 185 && r < 248 && g < 95 && b < 110 && b > g && b - g < 55
          )
            columns[(i / 4) % width] = 1
        }
        if (split && (pink < 30 || blue < 30)) return []
        const left = document.querySelector('#map').getBoundingClientRect().left
        const xs = Array.from(document.querySelectorAll('.station'), (el) =>
          Math.round(
            el.getBoundingClientRect().left -
              left +
              parseFloat(el.style.getPropertyValue('--anchor'))
          )
        ).sort((a, b) => a - b)
        return xs.slice(1).map((end, i) => {
          const span = columns.slice(xs[i] + 7, end - 7)
          return Math.round((100 * span.reduce((a, b) => a + b, 0)) / span.length) || 0
        })
      },
      { encoded: shot.toString('base64'), split }
    )
    if (coverage.length === 5 && coverage.every((value) => value >= 70)) {
      console.log(name, 'route coverage (%)', coverage.join(' '))
      return
    }
    await page.waitForTimeout(350)
  }
  assert.fail(
    name +
      (split ? ' missing two-colour route' : ' missing red route') +
      ', coverage per interval (%): ' +
      coverage.join(' ')
  )
}
