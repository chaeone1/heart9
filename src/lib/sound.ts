/** Tiny synthesized sounds (no audio files to download). */
let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!AC) return null
      ctx = new AC()
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** Call from a user gesture so iOS allows audio later in the countdown. */
export function unlockAudio() {
  const a = audio()
  if (!a) return
  const buf = a.createBuffer(1, 1, 22050)
  const src = a.createBufferSource()
  src.buffer = buf
  src.connect(a.destination)
  src.start(0)
}

export function beep(freq = 880, duration = 0.08, volume = 0.12) {
  const a = audio()
  if (!a) return
  const t = a.currentTime
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = 'sine'
  osc.frequency.value = freq
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
  osc.connect(gain).connect(a.destination)
  osc.start(t)
  osc.stop(t + duration + 0.02)
}

export function shutterSound() {
  const a = audio()
  if (!a) return
  const t = a.currentTime
  const len = Math.floor(a.sampleRate * 0.12)
  const buf = a.createBuffer(1, len, a.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    const env = i < len * 0.08 ? i / (len * 0.08) : Math.pow(1 - i / len, 3)
    data[i] = (Math.random() * 2 - 1) * env
  }
  const src = a.createBufferSource()
  src.buffer = buf
  const filter = a.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 2400
  const gain = a.createGain()
  gain.gain.value = 0.35
  src.connect(filter).connect(gain).connect(a.destination)
  src.start(t)
}
