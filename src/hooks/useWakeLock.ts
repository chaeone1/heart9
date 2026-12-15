import { useEffect } from 'react'

type WakeLockSentinelLike = { release: () => Promise<void> }

/** Keep the screen on while shooting (Chrome, Safari 16.4+). Silently ignored elsewhere. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock
    if (!wl) return
    let sentinel: WakeLockSentinelLike | null = null
    let disposed = false
    const acquire = async () => {
      try {
        const s = await wl.request('screen')
        if (disposed) void s.release()
        else sentinel = s
      } catch {
        /* denied or unsupported */
      }
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVis)
      void sentinel?.release().catch(() => {})
    }
  }, [enabled])
}
