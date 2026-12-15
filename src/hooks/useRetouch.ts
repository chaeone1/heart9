import { useEffect, useMemo, useRef, useState } from 'react'
import { beautyKey, isNoBeauty, needsFaces, type Beauty } from '../lib/beauty'
import { detectFaces, loadFaceLandmarker } from '../lib/faceDetect'
import { retouchSource } from '../lib/retouch'
import type { Shot, Shots } from '../lib/shot'
import type { FaceModelState } from './useFaceModel'


interface Entry {
  key: string
  canvas: HTMLCanvasElement
  faceApplied: boolean
}

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0))

/** Shared by the camera and studio screens so a photo is retouched only once per setting. */
const cache = new Map<string, Entry>()

/**
 * Applies beauty settings to every shot in the background (one shot at a time,
 * yielding in between so the UI stays responsive) and returns "render shots":
 * the same shots with their source swapped for the retouched pixels.
 * Crops are untouched, so pan/zoom keep working on the originals.
 */
export function useRetouch(shots: Shots, beauty: Beauty) {
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [model, setModel] = useState<FaceModelState>('idle')
  const shotsRef = useRef(shots)
  shotsRef.current = shots

  const key = beautyKey(beauty)
  const off = isNoBeauty(beauty)
  // Only re-run when photos are added/replaced, not on every crop change.
  const idsKey = shots.map((s) => s?.id ?? '-').join(',')

  useEffect(() => {
    if (off) {
      setBusy(false)
      return
    }
    let cancelled = false
    setBusy(true)
    const timer = window.setTimeout(async () => {
      const wantFaces = needsFaces(beauty)
      if (wantFaces) {
        setModel((m) => (m === 'ready' ? m : 'loading'))
        try {
          await loadFaceLandmarker()
          if (!cancelled) setModel('ready')
        } catch {
          if (!cancelled) setModel('error')
        }
      }
      for (const shot of shotsRef.current) {
        if (cancelled) return
        if (!shot) continue
        const hit = cache.get(shot.id)
        if (hit && hit.key === key) continue
        let faces: Awaited<ReturnType<typeof detectFaces>> = []
        if (wantFaces) {
          try {
            faces = await detectFaces(shot.id, shot.source)
          } catch {
            faces = []
          }
        }
        if (cancelled) return
        const { canvas, faceApplied } = retouchSource(shot, beauty, faces)
        cache.set(shot.id, { key, canvas, faceApplied: !wantFaces || faceApplied })
        setVersion((v) => v + 1)
        await nextFrame()
      }
      // forget shots that are gone
      const live = new Set(shotsRef.current.filter(Boolean).map((s) => s!.id))
      for (const id of cache.keys()) if (!live.has(id)) cache.delete(id)
      if (!cancelled) setBusy(false)
    }, 220)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, idsKey, off])

  const renderShots = useMemo<Shots>(() => {
    if (off) return shots
    return shots.map((s): Shot | null => {
      if (!s) return s
      const e = cache.get(s.id)
      // Show the latest retouched pixels we have (even for older settings) to avoid flicker.
      return e ? { ...s, id: `${s.id}~${e.key}`, source: e.canvas } : s
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots, off, version])

  const noFaceCount = useMemo(() => {
    if (off || !needsFaces(beauty)) return 0
    return shots.filter((s) => {
      const e = s && cache.get(s.id)
      return e && e.key === key && !e.faceApplied
    }).length
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shots, key, off, version])

  return { renderShots, busy: !off && busy, model, noFaceCount }
}
