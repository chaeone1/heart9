import { useEffect, useRef, useState } from 'react'
import { HeartBoard } from '../components/GuideOverlay'
import { IconCamera, IconGlobe, IconHeart, IconImage } from '../components/Icons'
import { Button, useToast } from '../components/ui'
import { useI18n } from '../i18n'
import { isStandalone } from '../lib/device'
import { blobToCanvas, isImageFile } from '../lib/image'
import { countShots } from '../lib/persist'
import { makeShot } from '../lib/shot'
import { useStore } from '../state/store'

export function Home() {
  const { t, lang, setLang } = useI18n()
  const { dispatch, restoreSaved, discardSaved } = useStore()
  const [savedCount, setSavedCount] = useState(0)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  useEffect(() => {
    let alive = true
    countShots().then((n) => alive && setSavedCount(n))
    return () => {
      alive = false
    }
  }, [])

  const start = async () => {
    setBusy(true)
    await discardSaved()
    dispatch({ type: 'setCurrent', index: 0 })
    dispatch({ type: 'go', screen: 'camera' })
  }

  const resume = async () => {
    setBusy(true)
    const n = await restoreSaved()
    setBusy(false)
    if (n === 0) {
      setSavedCount(0)
      return
    }
    // Restored shots are in the store via restoreSaved; pick the next empty cell for the camera.
    setSavedCount(0)
    dispatch({ type: 'go', screen: n >= 9 ? 'studio' : 'camera' })
  }

  const onFiles = async (files: FileList | null) => {
    const list = Array.from(files ?? []).filter(isImageFile).slice(0, 9)
    if (!list.length) return
    setBusy(true)
    await discardSaved()
    let failed = 0
    let placed = 0
    for (const f of list) {
      try {
        const canvas = await blobToCanvas(f)
        dispatch({ type: 'setShot', index: placed, shot: makeShot(canvas, 'upload') })
        placed += 1
      } catch {
        failed += 1
      }
    }
    setBusy(false)
    if (failed) toast.show(t('uploadFailed'))
    if (placed) {
      dispatch({ type: 'select', index: 0 })
      dispatch({ type: 'go', screen: 'studio' })
    }
  }

  return (
    <main className="safe-top safe-bottom mx-auto flex min-h-full max-w-5xl flex-col px-5">
      <header className="flex items-center justify-between py-3">
        <div className="flex items-center gap-2 text-lg font-extrabold tracking-tight">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pink text-rose">
            <IconHeart size={20} fill="currentColor" />
          </span>
          Heart9
        </div>
        <button
          type="button"
          onClick={() => setLang(lang === 'ko' ? 'en' : 'ko')}
          className="flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-sm font-semibold"
        >
          <IconGlobe size={16} />
          {t('language')}
        </button>
      </header>

      <section className="flex flex-1 flex-col items-center gap-8 py-4 md:flex-row md:gap-14 md:py-10">
        <div className="w-full max-w-[340px] md:max-w-[440px] md:flex-1">
          <div className="animate-fade-up rounded-[28px] bg-white p-3 shadow-lift">
            <HeartBoard className="block h-auto w-full" />
          </div>
        </div>

        <div className="flex w-full max-w-md flex-col gap-5 md:flex-1">
          <div>
            <p className="text-sm font-semibold text-rose">{t('appTagline')}</p>
            <h1 className="mt-2 text-[26px] leading-snug font-extrabold whitespace-pre-line md:text-[32px]">{t('homeLead')}</h1>
          </div>

          {savedCount > 0 && (
            <div className="animate-fade-up rounded-2xl border border-pink-mid/50 bg-blush p-4">
              <p className="font-bold">{t('resumeTitle')}</p>
              <p className="mt-1 text-sm text-ink-soft">{t('resumeBody', { n: savedCount })}</p>
              <div className="mt-3 flex gap-2">
                <Button variant="primary" className="flex-1 py-2.5" onClick={resume} disabled={busy}>
                  {t('resume')}
                </Button>
                <Button
                  variant="white"
                  className="py-2.5"
                  onClick={async () => {
                    await discardSaved()
                    setSavedCount(0)
                  }}
                  disabled={busy}
                >
                  {t('discard')}
                </Button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <Button variant="primary" className="py-4 text-lg" onClick={start} disabled={busy} data-testid="start">
              <IconCamera />
              {t('startShooting')}
            </Button>
            <Button variant="white" onClick={() => fileRef.current?.click()} disabled={busy}>
              <IconImage />
              {t('fromGallery')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void onFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </div>

          <div className="rounded-2xl bg-white/70 p-4 border border-line">
            <p className="mb-3 text-sm font-bold">{t('howTitle')}</p>
            <ol className="space-y-2.5 text-sm">
              {[t('how1'), t('how2'), t('how3')].map((s, i) => (
                <li key={i} className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-pink text-xs font-bold text-rose">
                    {i + 1}
                  </span>
                  <span className="pt-0.5">{s}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-1 text-xs text-ink-soft">
            <p>🔒 {t('privacy')}</p>
            {!isStandalone() && <p>📱 {t('installHint')}</p>}
          </div>
        </div>
      </section>
      {toast.node}
    </main>
  )
}
