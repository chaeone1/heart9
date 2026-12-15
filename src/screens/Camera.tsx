import { useCallback, useEffect, useRef, useState } from 'react'
import { BeautyControls } from '../components/BeautyControls'
import { GuideOverlay } from '../components/GuideOverlay'
import { LiveBeautyCanvas } from '../components/LiveBeautyCanvas'
import {
  IconBack,
  IconBurst,
  IconFlip,
  IconGuide,
  IconImage,
  IconMirror,
  IconMute,
  IconSingle,
  IconSound,
  IconSparkle,
  IconStop,
  IconTimer,
} from '../components/Icons'
import { MiniGrid } from '../components/MiniGrid'
import { Button, Chip, IconButton, useToast } from '../components/ui'
import { useCamera } from '../hooks/useCamera'
import { useFaceModel } from '../hooks/useFaceModel'
import { useRetouch } from '../hooks/useRetouch'
import { useWakeLock } from '../hooks/useWakeLock'
import { useI18n } from '../i18n'
import { isNoBeauty, needsFaces, type Beauty } from '../lib/beauty'
import { captureFrame } from '../lib/capture'
import { isIOS, vibrate } from '../lib/device'
import { firstEmptyIndex, nextEmptyIndex } from '../lib/heartGuide'
import { blobToCanvas, isImageFile } from '../lib/image'
import { makeShot } from '../lib/shot'
import { beep, shutterSound, unlockAudio } from '../lib/sound'
import { filledCount, filledFlags, useStore, type TimerSec } from '../state/store'

const TIMERS: TimerSec[] = [0, 3, 5, 10]

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

interface Token {
  cancelled: boolean
}

export function Camera() {
  const { t, dict } = useI18n()
  const { state, dispatch, stateRef } = useStore()
  const { settings, shots, current, returnTo } = state
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const onFacingChange = useCallback(
    (facing: 'user' | 'environment') => dispatch({ type: 'settings', patch: { facing } }),
    [dispatch],
  )
  const cam = useCamera({ active: true, facing: settings.facing, onFacingChange })
  const mirror = settings.mirror[cam.effectiveFacing]
  const mirrorRef = useRef(mirror)
  mirrorRef.current = mirror

  useWakeLock(true)

  // Live retouch: the same setting is used for the preview, the photos and the studio.
  const beauty = state.style.beauty
  const beautyOn = !isNoBeauty(beauty)
  const [beautyOpen, setBeautyOpen] = useState(false)
  const face = useFaceModel(needsFaces(beauty))
  const retouch = useRetouch(shots, beauty)
  const setBeauty = (b: Beauty) => dispatch({ type: 'style', patch: { beauty: b } })

  const [countdown, setCountdown] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const [nextUp, setNextUp] = useState<number | null>(null)
  const [flashKey, setFlashKey] = useState(0)
  const tokenRef = useRef<Token | null>(null)

  const count = filledCount(shots)
  const allDone = count === 9

  // When arriving with the current cell already filled (e.g. after resuming), jump to the first empty one.
  useEffect(() => {
    const s = stateRef.current
    if (s.returnTo) return
    if (s.shots[s.current]) {
      const i = firstEmptyIndex(filledFlags(s.shots))
      if (i >= 0) dispatch({ type: 'setCurrent', index: i })
    }
  }, [dispatch, stateRef])

  const cancel = useCallback(() => {
    if (tokenRef.current) tokenRef.current.cancelled = true
    tokenRef.current = null
    setRunning(false)
    setCountdown(null)
    setNextUp(null)
  }, [])

  // Stop any sequence when leaving the screen or when the camera stops.
  useEffect(() => cancel, [cancel])
  useEffect(() => {
    if (cam.status !== 'ready') cancel()
  }, [cam.status, cancel])

  const capture = useCallback(
    (index: number): boolean => {
      const video = cam.videoRef.current
      if (!video) return false
      try {
        const canvas = captureFrame(video, mirrorRef.current)
        dispatch({ type: 'setShot', index, shot: makeShot(canvas, 'camera') })
      } catch {
        return false
      }
      setFlashKey((k) => k + 1)
      if (stateRef.current.settings.sound) shutterSound()
      vibrate(30)
      return true
    },
    [cam.videoRef, dispatch, stateRef],
  )

  const runCountdown = async (sec: number, token: Token) => {
    for (let s = sec; s > 0; s--) {
      if (token.cancelled) return false
      setCountdown(s)
      if (stateRef.current.settings.sound) beep(s === 1 ? 1175 : 880)
      await sleep(1000)
    }
    setCountdown(null)
    return !token.cancelled
  }

  const shoot = async () => {
    if (tokenRef.current) return cancel()
    if (cam.status !== 'ready') return
    if (stateRef.current.settings.sound) unlockAudio()

    const token: Token = { cancelled: false }
    tokenRef.current = token
    setRunning(true)
    try {
      const s0 = stateRef.current
      const auto = s0.settings.mode === 'auto' && !s0.returnTo
      let idx = s0.current
      for (;;) {
        const { timer } = stateRef.current.settings
        const sec = auto && timer === 0 ? 3 : timer
        if (sec > 0 && !(await runCountdown(sec, token))) return
        if (token.cancelled) return

        const flags = filledFlags(stateRef.current.shots)
        const wasFilled = flags[idx]
        if (!capture(idx)) return
        flags[idx] = true

        const back = stateRef.current.returnTo
        if (back) {
          await sleep(450)
          dispatch({ type: 'select', index: idx })
          dispatch({ type: 'go', screen: back })
          return
        }

        const next = nextEmptyIndex(flags, idx)
        if (next === -1) {
          if (!wasFilled) {
            // The set just became complete → go edit.
            await sleep(700)
            if (!token.cancelled) {
              dispatch({ type: 'select', index: null })
              dispatch({ type: 'go', screen: 'studio' })
            }
          }
          return
        }
        dispatch({ type: 'setCurrent', index: next })
        if (!auto) return

        setNextUp(next)
        await sleep(1100)
        setNextUp(null)
        if (token.cancelled) return
        idx = next
      }
    } finally {
      if (tokenRef.current === token) {
        tokenRef.current = null
        setRunning(false)
        setCountdown(null)
        setNextUp(null)
      }
    }
  }

  // Space / Enter shoots on keyboards.
  const shootRef = useRef(shoot)
  shootRef.current = shoot
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA') return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        void shootRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const onUpload = async (file: File | undefined) => {
    if (!file || !isImageFile(file)) return
    try {
      const canvas = await blobToCanvas(file)
      const idx = stateRef.current.current
      dispatch({ type: 'setShot', index: idx, shot: makeShot(canvas, 'upload') })
      const back = stateRef.current.returnTo
      if (back) {
        dispatch({ type: 'select', index: idx })
        dispatch({ type: 'go', screen: back })
        return
      }
      const flags = filledFlags(stateRef.current.shots)
      flags[idx] = true
      const next = nextEmptyIndex(flags, idx)
      if (next >= 0) dispatch({ type: 'setCurrent', index: next })
    } catch {
      toast.show(t('uploadFailed'))
    }
  }

  const goBack = () => {
    cancel()
    if (returnTo) dispatch({ type: 'go', screen: returnTo })
    else dispatch({ type: 'go', screen: 'home' })
  }
  const goEdit = () => {
    cancel()
    dispatch({ type: 'select', index: null })
    dispatch({ type: 'go', screen: 'studio' })
  }

  const setSetting = (patch: Partial<typeof settings>) => dispatch({ type: 'settings', patch })
  const cycleTimer = () => setSetting({ timer: TIMERS[(TIMERS.indexOf(settings.timer) + 1) % TIMERS.length] })

  const chips = (
    <>
      <Chip
        data-testid="timer"
        icon={<IconTimer size={17} />}
        label={settings.timer ? t('timerSec', { n: settings.timer }) : t('timerOff')}
        active={settings.timer > 0}
        onClick={cycleTimer}
        disabled={running}
      />
      {!returnTo && (
        <Chip
          data-testid="mode"
          icon={settings.mode === 'auto' ? <IconBurst size={17} /> : <IconSingle size={17} />}
          label={settings.mode === 'auto' ? t('modeAuto') : t('modeManual')}
          active={settings.mode === 'auto'}
          onClick={() => setSetting({ mode: settings.mode === 'auto' ? 'manual' : 'auto' })}
          disabled={running}
        />
      )}
      <Chip
        icon={<IconMirror size={17} />}
        label={t('mirror')}
        active={mirror}
        onClick={() => setSetting({ mirror: { ...settings.mirror, [cam.effectiveFacing]: !mirror } })}
      />
      <Chip icon={<IconGuide size={17} />} label={t('guide')} active={settings.guide} onClick={() => setSetting({ guide: !settings.guide })} />
      <Chip
        icon={settings.sound ? <IconSound size={17} /> : <IconMute size={17} />}
        label={t('sound')}
        active={settings.sound}
        onClick={() => setSetting({ sound: !settings.sound })}
      />
    </>
  )

  const tip = (
    <div className="animate-fade-up" key={current}>
      <p className="text-[15px] font-bold">
        <span className="mr-1.5 text-rose">{current + 1}.</span>
        {dict.guideTitles[current]}
      </p>
      <p className="mt-0.5 text-[13px] leading-relaxed text-ink-soft">{dict.guideTips[current]}</p>
    </div>
  )

  const shutter = (
    <button
      type="button"
      data-testid="shutter"
      aria-label={running ? t('stop') : t('shutter')}
      onClick={() => void shoot()}
      disabled={cam.status !== 'ready'}
      className="group relative flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-full bg-white shadow-lift transition active:scale-90 disabled:opacity-40"
    >
      <span className="absolute inset-[5px] rounded-full border-[3px] border-pink-mid" />
      <span
        className={`flex items-center justify-center rounded-full bg-rose text-white transition-all duration-200 ${
          running ? 'h-9 w-9 rounded-xl' : 'h-[54px] w-[54px]'
        }`}
      >
        {running && <IconStop size={20} />}
      </span>
    </button>
  )

  const gridLabel = (i: number) => t('shotN', { n: i + 1 })

  const sideButtons = (
    <>
      <IconButton label={t('upload')} onClick={() => fileRef.current?.click()} disabled={running} className="bg-white border border-line">
        <IconImage size={21} />
      </IconButton>
      <IconButton
        label={t('switchCamera')}
        onClick={cam.switchCamera}
        disabled={!cam.canSwitch || running}
        className="bg-white border border-line"
        data-testid="switch"
      >
        <IconFlip size={21} />
      </IconButton>
    </>
  )

  return (
    <div className="flex h-full flex-col overflow-hidden lg:flex-row">
      {/* ------------------------------------------------ camera column */}
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="safe-top flex items-center justify-between px-3 pb-1">
          <IconButton label={t('back')} onClick={goBack} className="hover:bg-ink/5">
            <IconBack />
          </IconButton>
          <div className="text-center">
            <div className="text-[15px] font-extrabold" data-testid="progress">
              {returnTo ? t('retaking', { n: current + 1 }) : t('progress', { n: count })}
            </div>
            <div className="mx-auto mt-1 flex w-28 gap-0.5">
              {shots.map((s, i) => (
                <span key={i} className={`h-1 flex-1 rounded-full ${s ? 'bg-rose' : i === current ? 'bg-pink-mid' : 'bg-line'}`} />
              ))}
            </div>
          </div>
          <Button variant={allDone ? 'primary' : 'ghost'} className="px-3 py-2 text-sm" onClick={goEdit} disabled={count === 0} data-testid="go-edit">
            {t('edit')}
          </Button>
        </header>

        {/* option chips (mobile / tablet portrait) */}
        <div className="flex gap-2 overflow-x-auto px-3 py-2 lg:hidden [scrollbar-width:none]">
          <Chip
            data-testid="beauty-chip"
            icon={<IconSparkle size={17} />}
            label={t('tabBeauty')}
            active={beautyOn || beautyOpen}
            aria-expanded={beautyOpen}
            onClick={() => setBeautyOpen((o) => !o)}
          />
          {chips}
        </div>

        {/* square viewport that fits the remaining space */}
        <div
          className="flex min-h-0 basis-0 items-center justify-center px-3 max-lg:max-h-[100vw] lg:px-8 lg:py-6"
          style={{ containerType: 'size', flexGrow: 10 }}
        >
          <div
            className="relative aspect-square w-full max-w-full overflow-hidden rounded-[26px] bg-ink shadow-lift"
            style={{ width: 'min(100cqw, 100cqh)' }}
            data-testid="viewport"
          >
            <video
              ref={cam.videoRef}
              playsInline
              muted
              autoPlay
              className="absolute inset-0 h-full w-full object-cover"
              style={{ transform: mirror ? 'scaleX(-1)' : undefined }}
            />

            {beautyOn && cam.status === 'ready' && (
              <LiveBeautyCanvas videoRef={cam.videoRef} mirror={mirror} beauty={beauty} landmarker={face.model} />
            )}

            {settings.guide && cam.status === 'ready' && (
              <GuideOverlay index={current} opacity={settings.guideOpacity} fingertipLabel={dict.guideTips[current]} />
            )}

            <div className="pointer-events-none absolute top-3 left-3 rounded-full bg-white/85 px-3 py-1 text-sm font-extrabold text-rose shadow-soft">
              {current + 1}
            </div>

            {countdown !== null && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center" data-testid="countdown">
                <span key={countdown} className="animate-pop text-[min(42cqw,190px)] leading-none font-black text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.35)]">
                  {countdown}
                </span>
              </div>
            )}

            {nextUp !== null && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                <span className="animate-fade-up rounded-full bg-white/90 px-4 py-2 text-sm font-bold text-rose shadow-soft">
                  {t('nextUp', { n: nextUp + 1 })}
                </span>
              </div>
            )}

            {flashKey > 0 && <div key={flashKey} className="animate-flash pointer-events-none absolute inset-0 bg-white" />}

            {cam.status === 'starting' && (
              <div className="absolute inset-0 flex items-center justify-center text-sm font-semibold text-white/80">{t('cameraStarting')}</div>
            )}

            {cam.status === 'error' && cam.error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-blush p-6 text-center" data-testid="camera-error">
                <p className="text-[15px] font-semibold leading-relaxed">{t(`camErr_${cam.error}`)}</p>
                {cam.error === 'denied' && isIOS() && <p className="text-xs text-ink-soft">{t('camErrIOSHint')}</p>}
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="primary" className="py-2.5" onClick={cam.retry}>
                    {t('retry')}
                  </Button>
                  <Button variant="white" className="py-2.5" onClick={() => fileRef.current?.click()}>
                    <IconImage size={18} />
                    {t('useGalleryInstead')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* tip (mobile) */}
        <div className="min-h-[64px] px-5 pt-3 lg:hidden">
          {beautyOpen ? (
            <BeautyControls className="animate-fade-up" beauty={beauty} onChange={setBeauty} model={face.state} />
          ) : allDone && !returnTo ? (
            <button type="button" onClick={goEdit} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-blush py-3 font-bold text-rose">
              <IconSparkle size={18} /> {t('allDone')}
            </button>
          ) : (
            tip
          )}
        </div>

        {/* leftover height goes here, keeping the controls in the thumb zone */}
        <div className="min-h-0 flex-1 lg:hidden" />

        {/* bottom controls in the thumb zone (mobile) */}
        <div className="safe-bottom grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 pt-2 lg:hidden">
          <div className="justify-self-start">
            <MiniGrid
              shots={retouch.renderShots}
              current={current}
              disabled={running}
              onSelect={(i) => dispatch({ type: 'setCurrent', index: i })}
              className="w-[74px]"
              labelFor={gridLabel}
            />
          </div>
          {shutter}
          <div className="flex gap-2 justify-self-end">{sideButtons}</div>
        </div>
      </div>

      {/* ------------------------------------------------ side panel (desktop / landscape tablets) */}
      <aside className="hidden w-[380px] shrink-0 flex-col border-l border-line bg-white/60 lg:flex">
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6 pb-3">
        <div>
          <p className="mb-2 text-xs font-bold tracking-wider text-ink-soft uppercase">{t('progress', { n: count })}</p>
          <MiniGrid
            shots={retouch.renderShots}
            current={current}
            disabled={running}
            onSelect={(i) => dispatch({ type: 'setCurrent', index: i })}
            showNumbers
            labelFor={gridLabel}
          />
          <p className="mt-2 text-xs text-ink-soft">{t('retakeHint')}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-line">{tip}</div>
        <div className="rounded-2xl bg-white p-4 border border-line">
          <p className="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <IconSparkle size={16} className="text-rose" />
            {t('tabBeauty')}
          </p>
          <BeautyControls beauty={beauty} onChange={setBeauty} model={face.state} />
        </div>
        <div className="flex flex-wrap gap-2">{chips}</div>
        </div>
        {/* shooting controls stay pinned to the bottom of the panel */}
        <div className="flex items-center justify-between gap-3 border-t border-line/70 px-6 py-4">
          {sideButtons}
          {shutter}
          <Button variant={allDone ? 'primary' : 'white'} onClick={goEdit} disabled={count === 0}>
            {t('goEdit')}
          </Button>
        </div>
      </aside>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void onUpload(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {toast.node}
    </div>
  )
}
