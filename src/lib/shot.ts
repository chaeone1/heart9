import { DEFAULT_CROP, type Crop } from './crop'

export type ShotOrigin = 'camera' | 'upload'

export interface Shot {
  id: string
  /** Full-resolution pixels, kept in memory (no re-encoding loss). */
  source: HTMLCanvasElement
  width: number
  height: number
  origin: ShotOrigin
  crop: Crop
}

let counter = 0
export function newId(): string {
  counter += 1
  return `${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 7)}`
}

export function makeShot(source: HTMLCanvasElement, origin: ShotOrigin, crop: Crop = DEFAULT_CROP): Shot {
  return { id: newId(), source, width: source.width, height: source.height, origin, crop: { ...crop } }
}

export type Shots = (Shot | null)[]

export const emptyShots = (): Shots => Array.from({ length: 9 }, () => null)
