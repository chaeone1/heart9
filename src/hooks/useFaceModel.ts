import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { useEffect, useState } from 'react'
import { loadFaceLandmarker } from '../lib/faceDetect'

export type FaceModelState = 'idle' | 'loading' | 'ready' | 'error'

/** Loads the on-device face model the first time it is needed. */
export function useFaceModel(wanted: boolean) {
  const [model, setModel] = useState<FaceLandmarker | null>(null)
  const [state, setState] = useState<FaceModelState>('idle')
  useEffect(() => {
    if (!wanted || model) return
    let alive = true
    setState('loading')
    loadFaceLandmarker().then(
      (m) => {
        if (!alive) return
        setModel(m)
        setState('ready')
      },
      () => alive && setState('error'),
    )
    return () => {
      alive = false
    }
  }, [wanted, model])
  return { model, state }
}
