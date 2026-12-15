import type { FaceLandmarker } from '@mediapipe/tasks-vision'
import { useEffect, useRef } from 'react'
import type { Beauty } from '../lib/beauty'
import { LiveRetoucher } from '../lib/liveRetouch'

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>
  mirror: boolean
  beauty: Beauty
  landmarker: FaceLandmarker | null
}

/**
 * Retouched live preview drawn over the <video>. The video stays underneath
 * (it is still the capture source); captured photos get the same retouch
 * from the full-resolution pipeline.
 */
export function LiveBeautyCanvas({ videoRef, mirror, beauty, landmarker }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const live = useRef({ mirror, beauty, landmarker })
  live.current = { mirror, beauty, landmarker }

  useEffect(() => {
    const r = new LiveRetoucher()
    let raf = 0
    const loop = () => {
      const v = videoRef.current
      const out = ref.current
      if (v && out && v.readyState >= 2 && v.videoWidth) {
        try {
          r.render(v, live.current.mirror, live.current.beauty, out, live.current.landmarker)
        } catch {
          /* skip a bad frame */
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      r.dispose()
    }
  }, [videoRef])

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 h-full w-full" data-testid="live-beauty" />
}
