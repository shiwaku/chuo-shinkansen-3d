import './resolve.mjs'
import assert from 'node:assert/strict'
const { profileScale } = await import('../src/profile.ts')
const { atKm, route, stations, lengthKm } = await import('../src/route.ts')
const original = JSON.stringify(route)
let checked = 0
for (const [width, height] of [
  [300, 94], [340, 109], [370, 143], [556, 78], [655, 86],
  [619, 142], [620, 142], [676, 140], [973, 160], [1350, 234],
]) {
  const { x0, x1, x, y, pick, small, summit, sea, bottom } = profileScale(width, height)
  assert.equal(y(0), sea)
  assert.equal(y(3776), summit)
  assert.ok(summit >= 8 && y(3000) > summit + 8)
  assert.ok(y(2744) > summit + 11)
  assert.ok(y(-40) + 6 <= bottom)
  assert.ok(bottom <= height - 17)
  assert.ok(Math.abs((sea - y(1000)) * 3.776 - (sea - summit)) < 1e-9)
  assert.equal(x(0), x1)
  assert.equal(x(lengthKm), x0)
  const labels = stations.map(({ name, km }) => {
    const half = (name.length + (small ? 0 : 1)) * (small ? 10 : 12) / 2
    return [x(km) - half, x(km) + half]
  })
  assert.ok(labels.every(([a, b], i) => a >= 0 && b <= width && (!i || b < labels[i - 1][0])))
  for (const touch of [false, true]) {
    assert.equal(pick(3, touch), lengthKm)
    assert.equal(pick(width - 3, touch), 0)
    for (const { km } of stations) assert.equal(pick(x(km), touch), km)
    for (const point of route) {
      const px = x(point[0])
      const near = stations.find(station => Math.abs(x(station.km) - px) < (touch ? 10 : 5))
      assert.equal(pick(px, touch), near?.km ?? point[0])
      assert.equal(atKm(point[0]), point)
      for (const h of [point[3], point[4]]) assert.ok(y(h) >= summit && y(h) < height - 18)
      checked++
    }
  }
}
assert.equal(JSON.stringify(route), original)
console.log('Fuji height scale, six station labels and ' + checked + ' mouse/touch profile positions checked.')
