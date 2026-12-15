export type Facing = 'user' | 'environment'

export type CameraErrorKind =
  | 'insecure' // not https
  | 'unsupported' // no mediaDevices.getUserMedia
  | 'denied' // permission refused
  | 'notfound' // no camera
  | 'busy' // camera used by another app
  | 'unknown'

export class CameraError extends Error {
  kind: CameraErrorKind
  constructor(kind: CameraErrorKind, message?: string) {
    super(message ?? kind)
    this.kind = kind
  }
}

export function classifyError(err: unknown): CameraError {
  if (err instanceof CameraError) return err
  const name = (err as { name?: string } | null)?.name ?? ''
  const message = (err as { message?: string } | null)?.message
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return new CameraError('denied', message)
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return new CameraError('notfound', message)
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return new CameraError('busy', message)
    default:
      return new CameraError('unknown', message)
  }
}

export interface OpenOptions {
  facing: Facing
  deviceId?: string
}

/**
 * Open a camera stream. Asks for HD; falls back to the browser default when the
 * constraints cannot be satisfied (some webcams / older Android devices).
 */
export async function openCamera({ facing, deviceId }: OpenOptions): Promise<MediaStream> {
  if (typeof window !== 'undefined' && !window.isSecureContext) throw new CameraError('insecure')
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError('unsupported')

  const video: MediaTrackConstraints = {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: facing } }),
  }
  try {
    return await navigator.mediaDevices.getUserMedia({ video, audio: false })
  } catch (err) {
    const e = classifyError(err)
    if (e.kind === 'denied') throw e
    // Retry with the loosest possible request.
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId } : { facingMode: facing },
        audio: false,
      })
    } catch {
      try {
        return await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      } catch (err3) {
        throw classifyError(err3)
      }
    }
  }
}

export function stopStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((t) => t.stop())
}

export async function listVideoInputs(): Promise<MediaDeviceInfo[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices()
    return devices.filter((d) => d.kind === 'videoinput')
  } catch {
    return []
  }
}

/** facingMode reported by the active track, if the platform reports one (phones/tablets do). */
export function trackFacing(stream: MediaStream | null): Facing | undefined {
  const track = stream?.getVideoTracks()[0]
  const f = track?.getSettings?.().facingMode
  if (f === 'user' || f === 'environment') return f
  return undefined
}
