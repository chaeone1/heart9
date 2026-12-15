export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

export function isAndroid(): boolean {
  return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
}

export function isMobile(): boolean {
  return isIOS() || isAndroid() || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  return (
    matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

export function vibrate(ms: number) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* not supported */
  }
}
