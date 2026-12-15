// Copies the MediaPipe WASM runtime from node_modules into public/ so the app
// serves it itself (no third-party CDN; photos never leave the device anyway).
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const src = path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm')
const dest = path.join(root, 'public/mediapipe/wasm')
fs.mkdirSync(dest, { recursive: true })
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  const from = path.join(src, f)
  const to = path.join(dest, f)
  const fresh = fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size
  if (!fresh) fs.copyFileSync(from, to)
}
console.log('mediapipe wasm ready in public/mediapipe/wasm')
