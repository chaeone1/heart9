// Renders public/favicon.svg into the PNG icons the manifest and iOS need.
// Usage: node scripts/generate-icons.cjs   (uses the locally installed Playwright Chromium)
const fs = require('fs')
const path = require('path')
const { chromium } = require('playwright')

const root = path.join(__dirname, '..')
const svg = fs.readFileSync(path.join(root, 'public/favicon.svg'), 'utf8')
const out = path.join(root, 'public/icons')
fs.mkdirSync(out, { recursive: true })

// Square, full-bleed variant (no rounded corners: iOS/Android apply their own mask).
const fullBleed = svg.replace('rx="66"', 'rx="0"')

const jobs = [
  { file: 'icon-192.png', size: 192, svg, pad: 0, bg: 'transparent' },
  { file: 'icon-512.png', size: 512, svg, pad: 0, bg: 'transparent' },
  { file: 'apple-touch-icon.png', size: 180, svg: fullBleed, pad: 0, bg: '#FBF6EE' },
  // maskable: keep artwork inside the 80% safe zone
  { file: 'maskable-512.png', size: 512, svg: fullBleed, pad: 0.12, bg: '#FBF6EE' },
]

;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ deviceScaleFactor: 1 })
  for (const j of jobs) {
    const inner = Math.round(j.size * (1 - 2 * j.pad))
    await page.setViewportSize({ width: j.size, height: j.size })
    await page.setContent(
      `<html><body style="margin:0;background:${j.bg};display:flex;align-items:center;justify-content:center;width:${j.size}px;height:${j.size}px">` +
        j.svg.replace('<svg ', `<svg width="${inner}" height="${inner}" `) +
        '</body></html>',
    )
    await page.screenshot({ path: path.join(out, j.file), omitBackground: j.bg === 'transparent' })
    console.log('wrote', j.file)
  }
  await browser.close()
})()
