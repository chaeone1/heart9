import { useCallback, useMemo, useRef, useState } from 'react'
import { CollagePreview } from '../components/CollagePreview'
import {
  IconBack,
  IconCamera,
  IconCheck,
  IconDownload,
  IconImage,
  IconReset,
  IconShare,
  IconTrash,
} from '../components/Icons'
import { ShotCanvas } from '../components/ShotCanvas'
import { Button, Modal, Segmented, Toggle, useToast } from '../components/ui'
import { useExport } from '../hooks/useExport'
import { useRetouch } from '../hooks/useRetouch'
import { useI18n } from '../i18n'
import { NO_BEAUTY, type Beauty } from '../lib/beauty'
import type { GapKind } from '../lib/compose'
import { DEFAULT_CROP, MAX_ZOOM, MIN_ZOOM, zoomCrop } from '../lib/crop'
import { isIOS } from '../lib/device'
import { canShareFile, downloadBlob, preferShareForSaving, shareFile, type ExportFormat } from '../lib/exporter'
import { FILTER_IDS } from '../lib/filters'
import { firstEmptyIndex } from '../lib/heartGuide'
import { blobToCanvas, isImageFile } from '../lib/image'
import { makeShot } from '../lib/shot'
import { filledCount, filledFlags, useStore, type ExportSize } from '../state/store'

type Tab = 'filter' | 'beauty' | 'frame' | 'save'

const TAB_LABEL = { filter: 'tabFilter', beauty: 'tabBeauty', frame: 'tabFrame', save: 'tabSave' } as const

const FRAME_COLORS = ['#FFFFFF', '#FBF6EE', '#F7D6DC', '#EFA7B5', '#2B2326']

const formatBytes = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.round(n / 1024)}KB`)

export function Studio() {
  const { t } = useI18n()
  const { state, dispatch, stateRef, discardSaved } = useStore()
  const { shots, style, selected } = state
  const [tab, setTab] = useState<Tab>('filter')
  const [confirmReset, setConfirmReset] = useState(false)
  const [viewer, setViewer] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const toast = useToast()

  const count = filledCount(shots)
  const selShot = selected !== null ? shots[selected] : null
  const retouch = useRetouch(shots, style.beauty)
  const view = retouch.renderShots
  const exp = useExport(view, style, tab === 'save' && !retouch.busy)
  const result = exp.result
  const busy = exp.busy || retouch.busy
  const shareable = result ? canShareFile(result.file) : false

  const getShot = useCallback((i: number) => stateRef.current.shots[i], [stateRef])
  const onCrop = useCallback((i: number, crop: typeof DEFAULT_CROP) => dispatch({ type: 'setCrop', index: i, crop }), [dispatch])
  const onSelect = useCallback((i: number) => dispatch({ type: 'select', index: i }), [dispatch])

  const setStyle = (patch: Partial<typeof style>) => dispatch({ type: 'style', patch })

  const retake = (i: number) => {
    dispatch({ type: 'setCurrent', index: i })
    dispatch({ type: 'go', screen: 'camera', returnTo: 'studio' })
  }

  const backToCamera = () => {
    const i = firstEmptyIndex(filledFlags(shots))
    dispatch({ type: 'setCurrent', index: i >= 0 ? i : 0 })
    dispatch({ type: 'go', screen: 'camera' })
  }

  const onReplace = async (file: File | undefined) => {
    if (!file || selected === null || !isImageFile(file)) return
    try {
      const canvas = await blobToCanvas(file)
      dispatch({ type: 'setShot', index: selected, shot: makeShot(canvas, 'upload') })
    } catch {
      toast.show(t('uploadFailed'))
    }
  }

  const save = async () => {
    if (!result) return
    if (preferShareForSaving()) {
      if (shareable) {
        const r = await shareFile(result.file, 'Heart9')
        if (r === 'shared') toast.show(t('savedIOS'))
        else if (r === 'failed') setViewer(true)
      } else {
        setViewer(true)
      }
      return
    }
    downloadBlob(result.blob, result.file.name)
    toast.show(t('saved'))
  }

  const share = async () => {
    if (!result) return
    const r = await shareFile(result.file, 'Heart9')
    if (r === 'failed') {
      toast.show(t('shareFailed'))
      setViewer(true)
    }
  }

  const sample = useMemo(
    () => (selected !== null ? view[selected] : null) ?? view[4] ?? view.find(Boolean) ?? null,
    [selected, view],
  )

  const setBeauty = (patch: Partial<Beauty>) => setStyle({ beauty: { ...style.beauty, ...patch } })

  // ----------------------------------------------------------- panels
  const cellTools =
    selected === null ? (
      <p className="rounded-2xl bg-white/70 px-4 py-3 text-center text-sm text-ink-soft border border-line">{t('tapToSelect')}</p>
    ) : selShot ? (
      <div className="animate-fade-up space-y-3 rounded-2xl bg-white p-4 border border-line" data-testid="cell-tools">
        <div>
          <p className="text-sm font-bold">{t('shotN', { n: selected + 1 })}</p>
          <p className="mt-0.5 text-xs text-ink-soft">{t('dragHint')}</p>
        </div>
        <label className="flex items-center gap-3">
          <span className="w-10 shrink-0 text-xs font-semibold text-ink-soft">{t('zoom')}</span>
          <input
            type="range"
            className="range flex-1"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={selShot.crop.zoom}
            aria-label={t('zoom')}
            onChange={(e) =>
              onCrop(selected, zoomCrop(selShot.width, selShot.height, selShot.crop, Number(e.target.value)))
            }
          />
          <span className="w-10 text-right text-xs tabular-nums text-ink-soft">{selShot.crop.zoom.toFixed(1)}×</span>
        </label>
        <div className="grid grid-cols-4 gap-2">
          <ToolButton icon={<IconReset size={19} />} label={t('resetCrop')} onClick={() => onCrop(selected, DEFAULT_CROP)} />
          <ToolButton icon={<IconCamera size={19} />} label={t('reshoot')} onClick={() => retake(selected)} />
          <ToolButton icon={<IconImage size={19} />} label={t('replace')} onClick={() => fileRef.current?.click()} />
          <ToolButton
            icon={<IconTrash size={19} />}
            label={t('clear')}
            onClick={() => dispatch({ type: 'setShot', index: selected, shot: null })}
          />
        </div>
      </div>
    ) : (
      <div className="animate-fade-up flex gap-2 rounded-2xl bg-white p-3 border border-line">
        <Button variant="primary" className="flex-1 py-2.5" onClick={() => retake(selected)}>
          <IconCamera size={19} />
          {t('shutter')} #{selected + 1}
        </Button>
        <Button variant="white" className="flex-1 py-2.5" onClick={() => fileRef.current?.click()}>
          <IconImage size={19} />
          {t('upload')}
        </Button>
      </div>
    )

  const filterPanel = (
    <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label={t('tabFilter')}>
      {FILTER_IDS.map((f) => {
        const on = style.filter === f
        return (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setStyle({ filter: f })}
            className="group flex flex-col items-center gap-1.5"
          >
            <span
              className={`relative block aspect-square w-full overflow-hidden rounded-2xl transition duration-200 ${
                on ? 'ring-[3px] ring-rose ring-offset-2 ring-offset-cream' : 'ring-1 ring-line'
              }`}
            >
              {sample ? <ShotCanvas shot={sample} filter={f} /> : <span className="block h-full w-full bg-blush" />}
              {on && (
                <span className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-full bg-rose text-white">
                  <IconCheck size={14} strokeWidth={2.6} />
                </span>
              )}
            </span>
            <span className={`text-xs font-semibold ${on ? 'text-rose' : 'text-ink-soft'}`}>{t(`filter_${f}`)}</span>
          </button>
        )
      })}
    </div>
  )

  const beautyPanel = (
    <div className="space-y-3">
      <div className="rounded-2xl bg-white p-4 border border-line">
        <BeautySlider
          label={t('beautySmooth')}
          hint={t('beautySmoothHint')}
          value={style.beauty.smooth}
          onChange={(smooth) => setBeauty({ smooth })}
          testId="beauty-smooth"
        />
      </div>
      <div className="space-y-4 rounded-2xl bg-white p-4 border border-line">
        <p className="text-xs font-semibold text-ink-soft">{t('beautyFaceHint')}</p>
        <BeautySlider label={t('beautySlim')} value={style.beauty.slim} onChange={(slim) => setBeauty({ slim })} testId="beauty-slim" />
        <BeautySlider label={t('beautyEyes')} value={style.beauty.eyes} onChange={(eyes) => setBeauty({ eyes })} testId="beauty-eyes" />
        {retouch.model === 'loading' && <p className="text-xs font-medium text-rose" data-testid="face-loading">{t('faceLoading')}</p>}
        {retouch.model === 'error' && <p className="text-xs font-medium text-rose">{t('faceError')}</p>}
        {retouch.model !== 'loading' && retouch.noFaceCount > 0 && !retouch.busy && (
          <p className="text-xs text-ink-soft" data-testid="face-missing">{t('faceMissing', { n: retouch.noFaceCount })}</p>
        )}
      </div>
      <div className="flex items-center justify-between px-1">
        <p className="text-[11px] text-ink-soft">🔒 {t('beautyPrivacy')}</p>
        <button
          type="button"
          onClick={() => setStyle({ beauty: NO_BEAUTY })}
          className="rounded-full px-3 py-1.5 text-xs font-semibold text-ink-soft hover:bg-ink/5"
        >
          {t('beautyReset')}
        </button>
      </div>
    </div>
  )

  const framePanel = (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-bold text-ink-soft">{t('gap')}</p>
        <Segmented<GapKind>
          name={t('gap')}
          value={style.gap}
          onChange={(gap) => setStyle({ gap })}
          options={(['none', 'thin', 'thick'] as const).map((g) => ({ value: g, label: t(`gap_${g}`) }))}
        />
      </div>
      <div>
        <p className="mb-2 text-xs font-bold text-ink-soft">{t('frameColor')}</p>
        <div className="flex gap-3" role="radiogroup" aria-label={t('frameColor')}>
          {FRAME_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={style.frameColor === c}
              aria-label={c}
              onClick={() => setStyle({ frameColor: c })}
              className={`h-10 w-10 rounded-full border border-line transition duration-200 ${
                style.frameColor === c ? 'ring-[3px] ring-rose ring-offset-2 ring-offset-cream' : ''
              }`}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>
      <Toggle label={`${t('watermark')} · ${t('watermarkOn')}`} checked={style.watermark} onChange={(watermark) => setStyle({ watermark })} />
    </div>
  )

  const savePanel = (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-bold text-ink-soft">{t('format')}</p>
        <Segmented<ExportFormat>
          name={t('format')}
          value={style.format}
          onChange={(format) => setStyle({ format })}
          options={[
            { value: 'png', label: 'PNG', sub: t('formatPngHint') },
            { value: 'jpeg', label: 'JPG', sub: t('formatJpgHint') },
          ]}
        />
      </div>
      <div>
        <p className="mb-2 text-xs font-bold text-ink-soft">{t('size')}</p>
        <Segmented<ExportSize>
          name={t('size')}
          value={style.size}
          onChange={(size) => setStyle({ size })}
          options={[
            { value: 3600, label: t('sizeL'), sub: '3600px' },
            { value: 2700, label: t('sizeM'), sub: '2700px' },
            { value: 1800, label: t('sizeS'), sub: '1800px' },
          ]}
        />
      </div>
      <Toggle label={`${t('watermark')} · ${t('watermarkOn')}`} checked={style.watermark} onChange={(watermark) => setStyle({ watermark })} />
      {count < 9 && <p className="rounded-xl bg-blush px-3 py-2 text-xs font-medium text-rose">{t('emptyWarning', { n: 9 - count })}</p>}
      <div className="flex gap-2">
        <Button variant="primary" className="flex-1 py-3.5" onClick={() => void save()} disabled={!result || busy} data-testid="save">
          <IconDownload />
          {busy ? t('preparing') : t('save')}
        </Button>
        {shareable && (
          <Button variant="white" className="py-3.5" onClick={() => void share()} disabled={!result || busy} data-testid="share">
            <IconShare />
            {t('share')}
          </Button>
        )}
      </div>
      {result && !busy && (
        <button
          type="button"
          onClick={() => setViewer(true)}
          className="block w-full text-center text-xs text-ink-soft underline-offset-2 hover:underline"
          data-testid="file-info"
        >
          {t('fileInfo', { w: result.width, h: result.height, size: formatBytes(result.blob.size) })}
          {isIOS() && ` · ${t('longPressSave')}`}
        </button>
      )}
    </div>
  )

  const tabs = (
    <div>
      <div className="mb-4 flex gap-1 rounded-2xl bg-cream-deep/70 p-1" role="tablist">
        {(['filter', 'beauty', 'frame', 'save'] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            data-testid={`tab-${k}`}
            onClick={() => setTab(k)}
            className={`flex-1 rounded-xl py-2.5 text-sm font-bold transition duration-200 ${
              tab === k ? 'bg-white text-rose shadow-soft' : 'text-ink-soft'
            }`}
          >
            {t(TAB_LABEL[k])}
          </button>
        ))}
      </div>
      <div key={tab} className="animate-fade-up">
        {tab === 'filter' ? filterPanel : tab === 'beauty' ? beautyPanel : tab === 'frame' ? framePanel : savePanel}
      </div>
    </div>
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <header className="safe-top flex items-center justify-between border-b border-line/70 px-3 pb-2">
        <button type="button" onClick={backToCamera} aria-label={t('back')} className="flex items-center gap-1 rounded-full px-2 py-2 text-sm font-semibold hover:bg-ink/5">
          <IconBack size={20} />
          <IconCamera size={20} />
        </button>
        <h1 className="text-[15px] font-extrabold">
          {t('studio')} <span className="font-semibold text-ink-soft">· {t('progress', { n: count })}</span>
        </h1>
        <button
          type="button"
          onClick={() => setConfirmReset(true)}
          className="rounded-full px-3 py-2 text-sm font-semibold text-ink-soft hover:bg-ink/5"
        >
          {t('startOver')}
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto lg:flex lg:overflow-hidden">
        <div className="flex items-center justify-center p-4 lg:min-h-0 lg:flex-1 lg:p-8" style={{ containerType: 'inline-size' }}>
          <div className="relative w-full max-w-[min(100%,560px)] lg:max-w-[min(100%,calc(100dvh-140px))]">
            {retouch.busy && (
              <div className="pointer-events-none absolute inset-x-0 -top-1 z-20 flex justify-center">
                <span className="animate-fade-up rounded-full bg-white/95 px-3 py-1 text-xs font-bold text-rose shadow-soft" data-testid="retouching">
                  {t('retouching')}
                </span>
              </div>
            )}
            <CollagePreview
              shots={view}
              style={style}
              selected={selected}
              onSelect={onSelect}
              onCrop={onCrop}
              getShot={getShot}
              labelFor={(i) => t('shotN', { n: i + 1 })}
              emptyLabel={t('emptyCell')}
            />
          </div>
        </div>
        <aside className="safe-bottom space-y-4 px-4 pb-6 lg:w-[420px] lg:shrink-0 lg:overflow-y-auto lg:border-l lg:border-line lg:bg-white/60 lg:p-6">
          {cellTools}
          {tabs}
        </aside>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void onReplace(e.target.files?.[0])
          e.target.value = ''
        }}
      />

      <Modal open={confirmReset} onClose={() => setConfirmReset(false)} title={t('startOver')} closeLabel={t('close')}>
        <p className="mb-5 text-sm">{t('confirmReset')}</p>
        <div className="flex gap-2">
          <Button variant="white" className="flex-1" onClick={() => setConfirmReset(false)}>
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            data-testid="confirm-reset"
            onClick={async () => {
              setConfirmReset(false)
              await discardSaved()
              dispatch({ type: 'go', screen: 'home' })
            }}
          >
            {t('confirm')}
          </Button>
        </div>
      </Modal>

      <Modal open={viewer && !!result} onClose={() => setViewer(false)} title={t('tabSave')} closeLabel={t('close')}>
        {result && (
          <>
            <img src={result.url} alt="Heart9" className="mx-auto max-h-[62dvh] w-auto rounded-xl shadow-soft" />
            <p className="mt-3 text-center text-sm text-ink-soft">{t('longPressSave')}</p>
            {!isIOS() && (
              <Button variant="primary" className="mt-3 w-full" onClick={() => downloadBlob(result.blob, result.file.name)}>
                <IconDownload />
                {t('save')}
              </Button>
            )}
          </>
        )}
      </Modal>
      {toast.node}
    </div>
  )
}

function ToolButton({ icon, label, onClick }: { icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-1 rounded-xl bg-cream py-2.5 text-[11px] font-semibold text-ink transition active:scale-95 hover:bg-blush"
    >
      {icon}
      {label}
    </button>
  )
}

function BeautySlider({
  label,
  hint,
  value,
  onChange,
  testId,
}: {
  label: string
  hint?: string
  value: number
  onChange: (v: number) => void
  testId: string
}) {
  return (
    <label className="block">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-bold">{label}</span>
        <span className="text-xs tabular-nums text-ink-soft">{Math.round(value * 100)}</span>
      </div>
      {hint && <p className="text-[11px] text-ink-soft">{hint}</p>}
      <input
        type="range"
        className="range mt-1 w-full"
        min={0}
        max={1}
        step={0.01}
        value={value}
        aria-label={label}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}
