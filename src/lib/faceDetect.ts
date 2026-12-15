/**
 * On-device face landmark detection (MediaPipe Face Landmarker, Apache-2.0).
 * The ~8 MB runtime + model are served by this app and only downloaded the
 * first time a face-based adjustment is used. Images are never uploaded.
 */
import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import type { FaceLandmarks } from './beauty'

const BASE = import.meta.env.BASE_URL
let landmarker: Promise<FaceLandmarker> | null = null

export function loadFaceLandmarker(): Promise<FaceLandmarker> {
  if (landmarker) return landmarker
  landmarker = (async () => {
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
    const fileset = await FilesetResolver.forVisionTasks(`${BASE}mediapipe/wasm`)
    return FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${BASE}mediapipe/face_landmarker.task`, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numFaces: 3,
      minFaceDetectionConfidence: 0.4,
      minFacePresenceConfidence: 0.4,
    })
  })()
  landmarker.catch(() => {
    landmarker = null
  })
  return landmarker
}

/** Results per shot id; a shot's pixels never change, so this stays valid. */
const cache = new Map<string, FaceLandmarks[]>()

/** Detection works best around 1024px; big images are scaled down first. */
const DETECT_SIDE = 1024

export async function detectFaces(id: string, source: HTMLCanvasElement): Promise<FaceLandmarks[]> {
  const hit = cache.get(id)
  if (hit) return hit
  const fl = await loadFaceLandmarker()
  const scale = Math.min(1, DETECT_SIDE / Math.max(source.width, source.height))
  let input: HTMLCanvasElement = source
  if (scale < 1) {
    input = document.createElement('canvas')
    input.width = Math.round(source.width * scale)
    input.height = Math.round(source.height * scale)
    input.getContext('2d')!.drawImage(source, 0, 0, input.width, input.height)
  }
  const res = fl.detect(input)
  if (input !== source) {
    input.width = 0
    input.height = 0
  }
  const faces = (res.faceLandmarks ?? []).map((lms) => lms.map((p) => ({ x: p.x * source.width, y: p.y * source.height })))
  cache.set(id, faces)
  return faces
}
