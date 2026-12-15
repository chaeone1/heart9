import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CameraError,
  classifyError,
  listVideoInputs,
  openCamera,
  stopStream,
  trackFacing,
  type CameraErrorKind,
  type Facing,
} from '../lib/camera'

export type CameraStatus = 'idle' | 'starting' | 'ready' | 'error'

interface Options {
  active: boolean
  facing: Facing
  onFacingChange: (f: Facing) => void
}

/**
 * Owns the MediaStream lifecycle:
 *  - starts/stops with `active` and with page visibility (frees the camera in background)
 *  - stops the old stream before opening a new one (iOS allows one camera at a time)
 *  - switching: facingMode on phones, deviceId cycling on computers
 */
export function useCamera({ active, facing, onFacingChange }: Options) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [status, setStatus] = useState<CameraStatus>('idle')
  const [error, setError] = useState<CameraErrorKind | null>(null)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined)
  /** Facing actually reported by the track (undefined on most webcams). */
  const [reportedFacing, setReportedFacing] = useState<Facing | undefined>(undefined)
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState === 'visible')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const onVis = () => setVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    if (!active || !visible) {
      stopStream(streamRef.current)
      streamRef.current = null
      if (videoRef.current) videoRef.current.srcObject = null
      setStatus('idle')
      return
    }
    let cancelled = false
    const start = async () => {
      setStatus('starting')
      setError(null)
      stopStream(streamRef.current)
      streamRef.current = null
      try {
        const stream = await openCamera({ facing, deviceId })
        if (cancelled) {
          stopStream(stream)
          return
        }
        streamRef.current = stream
        const video = videoRef.current
        if (!video) throw new CameraError('unknown', 'no video element')
        video.srcObject = stream
        video.muted = true
        video.setAttribute('playsinline', 'true')
        await new Promise<void>((resolve) => {
          if (video.readyState >= 1) return resolve()
          video.onloadedmetadata = () => resolve()
        })
        try {
          await video.play()
        } catch {
          /* autoplay with muted+playsinline normally succeeds; ignore */
        }
        if (cancelled) return
        setReportedFacing(trackFacing(stream))
        setStatus('ready')
        // Labels/device list are only complete after permission is granted.
        listVideoInputs().then((d) => !cancelled && setDevices(d))
      } catch (err) {
        if (cancelled) return
        const e = classifyError(err)
        setError(e.kind)
        setStatus('error')
      }
    }
    void start()
    return () => {
      cancelled = true
    }
  }, [active, visible, facing, deviceId, attempt])

  // Always release the camera when the component unmounts.
  useEffect(
    () => () => {
      stopStream(streamRef.current)
      streamRef.current = null
    },
    [],
  )

  const canSwitch = devices.length > 1

  const switchCamera = useCallback(() => {
    if (reportedFacing) {
      // Phones / tablets: front <-> back
      setDeviceId(undefined)
      onFacingChange(facing === 'user' ? 'environment' : 'user')
      return
    }
    if (devices.length > 1) {
      const currentId = streamRef.current?.getVideoTracks()[0]?.getSettings().deviceId ?? deviceId
      const idx = devices.findIndex((d) => d.deviceId === currentId)
      const next = devices[(idx + 1) % devices.length]
      setDeviceId(next.deviceId)
    }
  }, [reportedFacing, devices, deviceId, facing, onFacingChange])

  const retry = useCallback(() => setAttempt((a) => a + 1), [])

  /** Mirroring default follows the real facing when known; webcams behave like front cameras. */
  const effectiveFacing: Facing = reportedFacing ?? (deviceId ? 'user' : facing)

  return { videoRef, status, error, canSwitch, switchCamera, retry, effectiveFacing }
}
