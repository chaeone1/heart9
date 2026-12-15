import { useEffect, useRef, useState } from 'react'
import { composeCollage } from '../lib/compose'
import { canvasToBlob, exportFileName } from '../lib/exporter'
import type { Shots } from '../lib/shot'
import type { Style } from '../state/store'

export interface ExportResult {
  blob: Blob
  file: File
  url: string
  width: number
  height: number
}

/**
 * Renders the final image in the background whenever inputs change, so that
 * Save/Share can run synchronously inside the click (iOS Safari only allows
 * navigator.share() right after a user gesture).
 */
export function useExport(shots: Shots, style: Style, enabled: boolean) {
  const [result, setResult] = useState<ExportResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const urlRef = useRef<string | null>(null)

  useEffect(() => {
    if (!enabled || !shots.some(Boolean)) return
    let cancelled = false
    setBusy(true)
    setError(false)
    const id = window.setTimeout(async () => {
      try {
        const canvas = composeCollage(shots, style, style.size)
        const blob = await canvasToBlob(canvas, style.format)
        const { width, height } = canvas
        // Release the big backing store early (matters on iOS).
        canvas.width = 0
        canvas.height = 0
        if (cancelled) return
        const file = new File([blob], exportFileName(style.format), { type: blob.type, lastModified: Date.now() })
        if (urlRef.current) URL.revokeObjectURL(urlRef.current)
        const url = URL.createObjectURL(blob)
        urlRef.current = url
        setResult({ blob, file, url, width, height })
      } catch {
        if (!cancelled) setError(true)
      } finally {
        if (!cancelled) setBusy(false)
      }
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(id)
    }
  }, [shots, style, enabled])

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  return { result, busy, error }
}
