import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { blurFactor, needsFaces, smoothSkin, warpFaces, type Beauty, type FaceLandmarks } from './beauty'

const DETECT_SIDE = 256
const DETECT_EVERY = 3 // frames
const FORGET_AFTER = 6 // detections without a face

function canvas2d(w = 1, h = 1) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  return { c, ctx }
}

/**
 * Real-time version of the retouch pipeline for the camera preview.
 * Works on the centre square of the video at a reduced, self-adjusting
 * resolution and re-detects the face every few frames (landmarks are smoothed
 * in between so the effect doesn't jitter). Uses exactly the same smoothing
 * and warp functions as the saved photos, so the preview matches the result.
 */
export class LiveRetoucher {
  size = 540
  private work = canvas2d()
  private small = canvas2d()
  private blur = canvas2d()
  private det = canvas2d(DETECT_SIDE, DETECT_SIDE)
  private faces: FaceLandmarks[] = []
  private misses = 0
  private frame = 0
  private avgMs = 16

  render(video: HTMLVideoElement, mirror: boolean, beauty: Beauty, out: HTMLCanvasElement, landmarker: FaceLandmarker | null) {
    const t0 = performance.now()
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh) return
    const S = this.size
    const side = Math.min(vw, vh)
    const { c: work, ctx: wctx } = this.work
    if (work.width !== S) {
      work.width = S
      work.height = S
    }
    wctx.save()
    if (mirror) {
      wctx.translate(S, 0)
      wctx.scale(-1, 1)
    }
    wctx.drawImage(video, (vw - side) / 2, (vh - side) / 2, side, side, 0, 0, S, S)
    wctx.restore()

    const wantFaces = needsFaces(beauty) && !!landmarker
    if (wantFaces && this.frame % DETECT_EVERY === 0) this.detect(landmarker!, S)
    this.frame++

    const img = wctx.getImageData(0, 0, S, S)
    const faces = wantFaces ? this.faces : []
    if (faces.length) warpFaces(img.data, S, S, faces, beauty)
    if (beauty.smooth > 0) {
      wctx.putImageData(img, 0, 0)
      const f = blurFactor(S, S, faces.length ? faces : [])
      const sw = Math.max(1, Math.round(S / f))
      const { c: small, ctx: sctx } = this.small
      if (small.width !== sw) {
        small.width = sw
        small.height = sw
      }
      sctx.drawImage(work, 0, 0, sw, sw)
      const { c: blur, ctx: bctx } = this.blur
      if (blur.width !== S) {
        blur.width = S
        blur.height = S
      }
      bctx.drawImage(small, 0, 0, S, S)
      smoothSkin(img.data, bctx.getImageData(0, 0, S, S).data, beauty.smooth)
    }

    if (out.width !== S) {
      out.width = S
      out.height = S
    }
    out.getContext('2d')!.putImageData(img, 0, 0)
    this.adapt(performance.now() - t0)
  }

  private detect(landmarker: FaceLandmarker, S: number) {
    const { c: det, ctx: dctx } = this.det
    dctx.drawImage(this.work.c, 0, 0, DETECT_SIDE, DETECT_SIDE)
    let found: FaceLandmarks[] = []
    try {
      const res = landmarker.detect(det)
      found = (res.faceLandmarks ?? []).map((l) => l.map((p) => ({ x: p.x * S, y: p.y * S })))
    } catch {
      return
    }
    if (!found.length) {
      if (++this.misses >= FORGET_AFTER) this.faces = []
      return
    }
    this.misses = 0
    const prev = this.faces
    const sameScale = prev.length === found.length && prev[0]?.length === found[0].length
    // Light temporal smoothing against landmark jitter.
    this.faces = sameScale
      ? found.map((f, i) => f.map((p, j) => ({ x: prev[i][j].x + (p.x - prev[i][j].x) * 0.6, y: prev[i][j].y + (p.y - prev[i][j].y) * 0.6 })))
      : found
  }

  /** Keep the preview fluid on slower phones by trading resolution. */
  private adapt(ms: number) {
    this.avgMs = this.avgMs * 0.9 + ms * 0.1
    if (this.frame % 30 !== 0) return
    const prev = this.size
    if (this.avgMs > 32 && this.size > 320) this.size = Math.max(320, Math.round(this.size * 0.85))
    else if (this.avgMs < 14 && this.size < 720) this.size = Math.min(720, this.size + 40)
    if (this.size !== prev && this.faces.length) {
      const k = this.size / prev
      this.faces = this.faces.map((f) => f.map((p) => ({ x: p.x * k, y: p.y * k })))
    }
  }

  dispose() {
    for (const { c } of [this.work, this.small, this.blur, this.det]) {
      c.width = 0
      c.height = 0
    }
  }
}
