/** Longest side kept for uploaded photos (they can be panned, so keep some headroom). */
export const MAX_UPLOAD_SIDE = 2048

export class ImageDecodeError extends Error {}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new ImageDecodeError('decode failed'))
    img.src = url
  })
}

/**
 * Decode an image blob into a canvas (≤ maxSide). Uses <img>, which applies
 * EXIF orientation in all current browsers, so phone photos come out upright.
 */
export async function blobToCanvas(blob: Blob, maxSide = MAX_UPLOAD_SIDE): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(blob)
  try {
    const img = await loadImage(url)
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) throw new ImageDecodeError('empty image')
    const scale = Math.min(1, maxSide / Math.max(w, h))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ImageDecodeError('no context')
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|avif|bmp)$/i.test(file.name)
}
