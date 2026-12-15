/** Longest side kept for a captured frame – plenty for a 1200px cell, safe for iOS memory. */
export const MAX_CAPTURE_SIDE = 1600

/**
 * Copy the centre square of the current video frame (exactly what the square
 * preview shows with object-fit: cover) into a new canvas. When `mirror` is
 * set, the pixels are flipped so the saved photo matches the preview.
 */
export function captureFrame(video: HTMLVideoElement, mirror: boolean, maxSide = MAX_CAPTURE_SIDE): HTMLCanvasElement {
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) throw new Error('Video not ready')
  const side = Math.min(vw, vh)
  const out = Math.min(side, maxSide)
  const sx = (vw - side) / 2
  const sy = (vh - side) / 2

  const canvas = document.createElement('canvas')
  canvas.width = out
  canvas.height = out
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context unavailable')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  if (mirror) {
    ctx.translate(out, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(video, sx, sy, side, side, 0, 0, out, out)
  return canvas
}
