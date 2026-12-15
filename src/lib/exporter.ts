import { isIOS } from './device'

export type ExportFormat = 'png' | 'jpeg'

export const MIME: Record<ExportFormat, string> = { png: 'image/png', jpeg: 'image/jpeg' }
export const EXT: Record<ExportFormat, string> = { png: 'png', jpeg: 'jpg' }
export const JPEG_QUALITY = 0.95

function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',')
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream'
  const bin = atob(body)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export function canvasToBlob(canvas: HTMLCanvasElement, format: ExportFormat): Promise<Blob> {
  const type = MIME[format]
  const quality = format === 'jpeg' ? JPEG_QUALITY : undefined
  return new Promise((resolve, reject) => {
    const fallback = () => {
      try {
        resolve(dataUrlToBlob(canvas.toDataURL(type, quality)))
      } catch (e) {
        reject(e)
      }
    }
    if (!canvas.toBlob) return fallback()
    canvas.toBlob((blob) => (blob ? resolve(blob) : fallback()), type, quality)
  })
}

export function exportFileName(format: ExportFormat, date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  return `heart9-${stamp}.${EXT[format]}`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Give the browser time to start the download before releasing the URL.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })
  } catch {
    return false
  }
}

export type ShareResult = 'shared' | 'cancelled' | 'failed'

export async function shareFile(file: File, title: string): Promise<ShareResult> {
  try {
    await navigator.share({ files: [file], title })
    return 'shared'
  } catch (e) {
    return (e as { name?: string })?.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}

/**
 * On iOS a download link does not put the picture into Photos; the share
 * sheet ("Save Image") does. Everywhere else a normal download is better.
 */
export function preferShareForSaving(): boolean {
  return isIOS()
}
