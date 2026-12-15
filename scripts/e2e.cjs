/**
 * End-to-end check with a real browser and a (fake) camera device:
 *   camera permission -> live preview -> 9 captures (manual + auto burst)
 *   -> studio edits -> PNG/JPG export -> file verification -> session restore.
 *
 * Usage: npm run build && node scripts/e2e.cjs [baseUrl]
 * Expects the built app to be served (e.g. `npx vite preview --port 4173`).
 */
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright')

const BASE = process.argv[2] || 'http://localhost:4173/heart9/'
const OUT = process.env.E2E_OUT || path.join(__dirname, '..', 'test-results')
fs.mkdirSync(OUT, { recursive: true })

let failures = 0
const ok = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`)
  if (!cond) failures++
}

/** Read width/height from a PNG or JPEG file. */
function imageSize(buf) {
  if (buf.slice(1, 4).toString() === 'PNG') return { type: 'png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i < buf.length) {
      if (buf[i] !== 0xff) return null
      const marker = buf[i + 1]
      const len = buf.readUInt16BE(i + 2)
      if (marker >= 0xc0 && marker <= 0xc3) return { type: 'jpeg', h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
      i += 2 + len
    }
  }
  return null
}

async function launch() {
  return chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  })
}

async function waitCameraReady(page) {
  await page.waitForFunction(() => {
    const v = document.querySelector('video')
    return v && v.videoWidth > 0 && v.readyState >= 2
  }, null, { timeout: 15000 })
}

const progress = (page) => page.locator('[data-testid="progress"]').innerText()

async function setTimerOff(page) {
  for (let i = 0; i < 4; i++) {
    const pressed = await page.locator('[data-testid="timer"]:visible').first().getAttribute('aria-pressed')
    if (pressed === 'false') return
    await page.locator('[data-testid="timer"]:visible').first().click()
  }
}

/** Does the image contain the guide's pink band colour along the heart path? */
async function guideLeakCheck(page, file) {
  const b64 = fs.readFileSync(file).toString('base64')
  return page.evaluate(async (data) => {
    const img = new Image()
    img.src = `data:image/png;base64,${data}`
    await img.decode()
    const c = document.createElement('canvas')
    c.width = 300
    c.height = 300
    const ctx = c.getContext('2d')
    ctx.drawImage(img, 0, 0, 300, 300)
    const { data: px } = ctx.getImageData(0, 0, 300, 300)
    // sample points on the big heart path (board coordinates == 300px image)
    const pts = [[30, 150], [270, 150], [150, 70], [92, 22], [208, 22], [150, 280], [63, 200], [237, 200]]
    let pink = 0
    for (const [x, y] of pts) {
      const i = (y * 300 + x) * 4
      const [r, g, b] = [px[i], px[i + 1], px[i + 2]]
      if (r > 200 && g > 130 && g < 200 && b > 150 && b < 215 && r - g > 35) pink++
    }
    return pink
  }, b64)
}

async function run() {
  const browser = await launch()
  const errors = []
  const benign = (t) => /^INFO: Created TensorFlow Lite XNNPACK delegate/.test(t)

  // ---------------------------------------------------------------- mobile, manual mode
  {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      permissions: ['camera'],
      acceptDownloads: true,
      locale: 'ko-KR',
    })
    const page = await ctx.newPage()
    page.on('console', (m) => m.type() === 'error' && !benign(m.text()) && errors.push(`[mobile] ${m.text()}`))
    page.on('pageerror', (e) => errors.push(`[mobile] ${e.message}`))

    await page.goto(BASE)
    await page.waitForSelector('[data-testid="start"]')
    await page.screenshot({ path: path.join(OUT, 'm1-home.png') })

    // PWA plumbing
    const manifestHref = await page.getAttribute('link[rel="manifest"]', 'href')
    ok(!!manifestHref, `manifest linked (${manifestHref})`)
    const manifest = await page.evaluate(async (href) => (await fetch(href)).json(), manifestHref)
    ok(manifest.display === 'standalone' && manifest.icons.length >= 3, 'manifest: standalone + icons')
    const swOk = await page.evaluate(async () => {
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 8000))])
      return !!reg && !!reg.active
    })
    ok(swOk, 'service worker active')

    await page.click('[data-testid="start"]')
    await waitCameraReady(page)
    const vw = await page.evaluate(() => [document.querySelector('video').videoWidth, document.querySelector('video').videoHeight])
    ok(vw[0] > 0, `camera stream running (${vw[0]}x${vw[1]})`)
    ok(await page.locator('svg[role="img"]').count() === 1, 'guide overlay visible on camera')
    await page.waitForSelector('[data-testid="shutter"]:visible:not([disabled])')
    await page.waitForTimeout(500)
    await page.screenshot({ path: path.join(OUT, 'm2-camera.png') })

    // live retouch while shooting
    await page.click('[data-testid="beauty-chip"]')
    await page.locator('[data-testid="beauty-smooth"]:visible').fill('0.6')
    await page.waitForSelector('[data-testid="live-beauty"]', { timeout: 3000 })
    const liveDrawn = await page.waitForFunction(() => {
      const c = document.querySelector('[data-testid="live-beauty"]')
      return c && c.width > 100 && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] === 255
    }, null, { timeout: 5000 }).then(() => true, () => false)
    ok(liveDrawn, 'live retouch preview drawn on the camera')
    await page.screenshot({ path: path.join(OUT, 'm2b-live-beauty.png') })
    await page.locator('[data-testid="beauty-smooth"]:visible').fill('0')
    await page.waitForSelector('[data-testid="live-beauty"]', { state: 'detached', timeout: 3000 })
    await page.click('[data-testid="beauty-chip"]')

    // shoot one with the 3 s timer to verify countdown
    await page.locator('[data-testid="shutter"]:visible').click()
    await page.waitForSelector('[data-testid="countdown"]', { timeout: 3000 })
    ok(true, 'countdown displayed')
    await page.screenshot({ path: path.join(OUT, 'm3-countdown.png') })
    await page.waitForFunction(() => document.querySelector('[data-testid="progress"]').innerText.startsWith('1'), null, { timeout: 6000 })
    ok((await progress(page)).startsWith('1'), 'photo 1 captured after timer')

    // the rest without timer
    await setTimerOff(page)
    for (let n = 2; n <= 9; n++) {
      await page.locator('[data-testid="shutter"]:visible').click()
      if (n < 9) {
        await page.waitForFunction((k) => document.querySelector('[data-testid="progress"]').innerText.startsWith(String(k)), n, { timeout: 4000 })
      }
      await page.waitForTimeout(150)
    }
    // completes -> goes to studio automatically
    await page.waitForSelector('[data-testid="collage"]', { timeout: 5000 })
    ok(true, '9 photos captured, moved to studio automatically')
    await page.waitForTimeout(400)
    await page.screenshot({ path: path.join(OUT, 'm4-studio.png') })

    // select cell 5, zoom and drag
    await page.click('[data-testid="collage"] [data-cell="4"]')
    await page.waitForSelector('[data-testid="cell-tools"]')
    await page.locator('input[type="range"]').fill('1.8')
    const box = await page.locator('[data-testid="collage"] [data-cell="4"]').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 30, box.y + box.height / 2 + 10, { steps: 5 })
    await page.mouse.up()
    ok(true, 'cell 5 zoomed and dragged')

    // export PNG, original filter, no gap -> check guide did not leak into the photos
    await page.click('[data-testid="tab-frame"]')
    await page.getByRole('radio', { name: /없음|None/ }).click()
    await page.click('[data-testid="tab-save"]')
    await page.waitForSelector('[data-testid="save"]:not([disabled])', { timeout: 20000 })
    await page.screenshot({ path: path.join(OUT, 'm5-save.png') })
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="save"]')])
    const pngPath = path.join(OUT, dl.suggestedFilename())
    await dl.saveAs(pngPath)
    const pngSize = imageSize(fs.readFileSync(pngPath))
    ok(pngSize && pngSize.type === 'png' && pngSize.w === 3600 && pngSize.h === 3600, `PNG saved: ${dl.suggestedFilename()} ${JSON.stringify(pngSize)}`)
    ok((await guideLeakCheck(page, pngPath)) === 0, 'no guide overlay pixels in the exported image')

    // JPG + filter + medium size
    await page.click('[data-testid="tab-filter"]')
    await page.getByRole('radio', { name: /크림|Cream/ }).click()
    await page.click('[data-testid="tab-save"]')
    await page.getByRole('radio', { name: /JPG/ }).click()
    await page.getByRole('radio', { name: /2700px/ }).click()
    await page.waitForFunction(() => document.querySelector('[data-testid="file-info"]')?.innerText.includes('2700'), null, { timeout: 20000 })
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="save"]')])
    const jpgPath = path.join(OUT, dl2.suggestedFilename())
    await dl2.saveAs(jpgPath)
    const jpgSize = imageSize(fs.readFileSync(jpgPath))
    ok(jpgSize && jpgSize.type === 'jpeg' && jpgSize.w === 2700, `JPG saved: ${dl2.suggestedFilename()} ${JSON.stringify(jpgSize)}`)

    // reload -> resume from IndexedDB
    await page.waitForTimeout(800)
    await page.reload()
    await page.waitForSelector('text=/이어서 하기|Continue/', { timeout: 5000 })
    await page.click('text=/이어서 하기|Continue/')
    await page.waitForSelector('[data-testid="collage"]', { timeout: 8000 })
    const restored = await page.locator('h1').innerText()
    ok(/9 \/ 9/.test(restored), `session restored after reload (${restored.replace(/\s+/g, ' ')})`)
    await ctx.close()
  }

  // ---------------------------------------------------------------- desktop, auto burst mode
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera'], acceptDownloads: true, locale: 'en-US' })
    const page = await ctx.newPage()
    page.on('console', (m) => m.type() === 'error' && !benign(m.text()) && errors.push(`[desktop] ${m.text()}`))
    page.on('pageerror', (e) => errors.push(`[desktop] ${e.message}`))
    await page.goto(BASE)
    await page.click('[data-testid="start"]')
    await waitCameraReady(page)
    await page.screenshot({ path: path.join(OUT, 'd1-camera.png') })
    // auto mode, no timer -> app uses 3 s per shot automatically
    await setTimerOff(page)
    await page.locator('[data-testid="mode"]:visible').first().click()
    const t0 = Date.now()
    await page.locator('[data-testid="shutter"]:visible').click()
    await page.waitForTimeout(5200)
    await page.screenshot({ path: path.join(OUT, 'd2-auto.png') })
    await page.waitForSelector('[data-testid="collage"]', { timeout: 60000 })
    ok(true, `auto burst captured 9 photos in ${((Date.now() - t0) / 1000).toFixed(1)}s and opened studio`)
    // retouch: skin smoothing + face shaping (loads the on-device face model)
    await page.click('[data-testid="tab-beauty"]')
    const tR = Date.now()
    await page.locator('[data-testid="beauty-smooth"]').fill('0.6')
    await page.locator('[data-testid="beauty-slim"]').fill('0.5')
    await page.waitForSelector('[data-testid="retouching"]', { timeout: 3000 })
    await page.waitForSelector('[data-testid="retouching"]', { state: 'detached', timeout: 60000 })
    ok(true, `retouch applied to 9 photos incl. face model load in ${((Date.now() - tR) / 1000).toFixed(1)}s`)
    // the fake camera shows no faces -> the app must say so instead of failing
    await page.waitForSelector('[data-testid="face-missing"]', { timeout: 5000 })
    ok(/9/.test(await page.locator('[data-testid="face-missing"]').innerText()), 'no-face photos reported (face shaping skipped)')
    await page.screenshot({ path: path.join(OUT, 'd3-beauty.png') })
    await page.click('[data-testid="tab-save"]')
    await page.waitForSelector('[data-testid="save"]:not([disabled])', { timeout: 20000 })
    const [dlB] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="save"]')])
    const bPath = path.join(OUT, 'retouched-' + dlB.suggestedFilename())
    await dlB.saveAs(bPath)
    ok(imageSize(fs.readFileSync(bPath))?.w === 3600, 'retouched collage saved at 3600px')
    await page.screenshot({ path: path.join(OUT, 'd3-studio.png') })
    // retake a single cell from studio
    await page.click('[data-testid="collage"] [data-cell="7"]')
    await page.getByRole('button', { name: 'Retake' }).click()
    await waitCameraReady(page)
    ok(/Retaking #8/.test(await progress(page)), 'retake mode for cell 8')
    await page.locator('[data-testid="shutter"]:visible').click()
    await page.waitForSelector('[data-testid="collage"]', { timeout: 15000 })
    ok(true, 'retake returned to studio')
    await ctx.close()
  }

  // ---------------------------------------------------------------- layout on other screen sizes
  for (const [name, vp, touch] of [['se', { width: 375, height: 667 }, true], ['ipad', { width: 820, height: 1180 }, true], ['ipad-land', { width: 1180, height: 820 }, true]]) {
    const ctx = await browser.newContext({ viewport: vp, hasTouch: touch, permissions: ['camera'], locale: 'ko-KR' })
    const page = await ctx.newPage()
    await page.goto(BASE)
    await page.click('[data-testid="start"]')
    await waitCameraReady(page)
    await page.waitForTimeout(600)
    const v = await page.locator('[data-testid="viewport"]').boundingBox()
    const sh = await page.locator('[data-testid="shutter"]:visible').boundingBox()
    ok(v.width > 200 && Math.abs(v.width - v.height) < 2 && sh.y + sh.height <= vp.height, `${name}: square camera ${Math.round(v.width)}px, shutter on screen`)
    await page.screenshot({ path: path.join(OUT, `l-${name}.png`) })
    await ctx.close()
  }

  // ---------------------------------------------------------------- permission denied path
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' })
    const page = await ctx.newPage()
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'))
    })
    await page.goto(BASE)
    await page.click('[data-testid="start"]')
    await page.waitForSelector('[data-testid="camera-error"]', { timeout: 5000 })
    ok(/권한/.test(await page.locator('[data-testid="camera-error"]').innerText()), 'permission denied message + gallery fallback shown')
    await page.screenshot({ path: path.join(OUT, 'm6-denied.png') })
    await ctx.close()
  }

  await browser.close()
  ok(errors.length === 0, `no console errors${errors.length ? ':\n  ' + errors.join('\n  ') : ''}`)
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
  process.exit(failures ? 1 : 0)
}

run().catch((e) => {
  console.error(e)
  process.exit(1)
})
