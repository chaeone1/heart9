import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react'
import type { Facing } from '../lib/camera'
import { NO_BEAUTY, type Beauty } from '../lib/beauty'
import type { CollageStyle } from '../lib/compose'
import type { Crop } from '../lib/crop'
import type { ExportFormat } from '../lib/exporter'
import { blobToCanvas } from '../lib/image'
import { clearShots, deleteShot, loadJSON, loadShots, putShot, saveJSON, updateCrop } from '../lib/persist'
import { emptyShots, type Shot, type Shots } from '../lib/shot'

export type Screen = 'home' | 'camera' | 'studio'
export type TimerSec = 0 | 3 | 5 | 10
export type ShootMode = 'manual' | 'auto'
export type ExportSize = 1800 | 2700 | 3600

export interface Settings {
  timer: TimerSec
  mode: ShootMode
  mirror: Record<Facing, boolean>
  guide: boolean
  guideOpacity: number
  sound: boolean
  facing: Facing
}

export interface Style extends CollageStyle {
  format: ExportFormat
  size: ExportSize
  beauty: Beauty
}

export interface State {
  screen: Screen
  shots: Shots
  /** Cell the camera is shooting into. */
  current: number
  /** Cell selected in the studio. */
  selected: number | null
  /** When set, the camera returns to this screen after one capture (retake). */
  returnTo: Screen | null
  settings: Settings
  style: Style
}

const DEFAULT_SETTINGS: Settings = {
  timer: 3,
  mode: 'manual',
  mirror: { user: true, environment: false },
  guide: true,
  guideOpacity: 0.85,
  sound: true,
  facing: 'user',
}

const DEFAULT_STYLE: Style = {
  filter: 'original',
  gap: 'thin',
  frameColor: '#FFFFFF',
  watermark: true,
  format: 'png',
  size: 3600,
  beauty: NO_BEAUTY,
}

const SETTINGS_KEY = 'heart9.settings'
const STYLE_KEY = 'heart9.style'

export type Action =
  | { type: 'go'; screen: Screen; returnTo?: Screen | null }
  | { type: 'setShot'; index: number; shot: Shot | null }
  | { type: 'setShots'; shots: Shots }
  | { type: 'setCrop'; index: number; crop: Crop }
  | { type: 'setCurrent'; index: number }
  | { type: 'select'; index: number | null }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'style'; patch: Partial<Style> }
  | { type: 'reset' }

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'go':
      return { ...state, screen: action.screen, returnTo: action.returnTo ?? null }
    case 'setShot': {
      const shots = state.shots.slice()
      shots[action.index] = action.shot
      return { ...state, shots }
    }
    case 'setShots':
      return { ...state, shots: action.shots }
    case 'setCrop': {
      const shot = state.shots[action.index]
      if (!shot) return state
      const shots = state.shots.slice()
      shots[action.index] = { ...shot, crop: action.crop }
      return { ...state, shots }
    }
    case 'setCurrent':
      return { ...state, current: action.index }
    case 'select':
      return { ...state, selected: action.index }
    case 'settings':
      return { ...state, settings: { ...state.settings, ...action.patch } }
    case 'style':
      return { ...state, style: { ...state.style, ...action.patch } }
    case 'reset':
      return { ...state, shots: emptyShots(), current: 0, selected: null, returnTo: null }
  }
}

function init(): State {
  const settings = loadJSON(SETTINGS_KEY, DEFAULT_SETTINGS)
  settings.mirror = { ...DEFAULT_SETTINGS.mirror, ...settings.mirror }
  return {
    screen: 'home',
    shots: emptyShots(),
    current: 0,
    selected: null,
    returnTo: null,
    settings,
    style: (() => {
      const s = loadJSON(STYLE_KEY, DEFAULT_STYLE)
      return { ...s, beauty: { ...NO_BEAUTY, ...s.beauty } }
    })(),
  }
}

interface StoreValue {
  state: State
  dispatch: React.Dispatch<Action>
  /** Latest state, readable from async code (camera sequences). */
  stateRef: React.RefObject<State>
  restoreSaved: () => Promise<number>
  discardSaved: () => Promise<void>
}

const StoreContext = createContext<StoreValue | null>(null)

const cropKey = (c: Crop) => `${c.zoom.toFixed(4)}|${c.cx.toFixed(4)}|${c.cy.toFixed(4)}`

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, init)
  const stateRef = useRef(state)
  stateRef.current = state

  // --- small preferences -> localStorage
  useEffect(() => saveJSON(SETTINGS_KEY, state.settings), [state.settings])
  useEffect(() => saveJSON(STYLE_KEY, state.style), [state.style])

  // --- photos -> IndexedDB (diffed per cell, so only changes are written)
  const persisted = useRef<({ id: string; crop: string } | null)[]>(Array(9).fill(null))
  const cropTimers = useRef<number[]>([])

  useEffect(() => {
    state.shots.forEach((shot, i) => {
      const prev = persisted.current[i]
      if (!shot) {
        if (prev) {
          persisted.current[i] = null
          void deleteShot(i).catch(() => {})
        }
        return
      }
      const ck = cropKey(shot.crop)
      if (!prev || prev.id !== shot.id) {
        persisted.current[i] = { id: shot.id, crop: ck }
        shot.source.toBlob(
          (blob) => {
            // Skip if the cell changed while encoding.
            if (!blob || stateRef.current.shots[i]?.id !== shot.id) return
            const latest = stateRef.current.shots[i]!
            void putShot({ index: i, id: shot.id, blob, origin: shot.origin, crop: latest.crop }).catch(() => {})
          },
          'image/jpeg',
          0.95,
        )
      } else if (prev.crop !== ck) {
        prev.crop = ck
        window.clearTimeout(cropTimers.current[i])
        cropTimers.current[i] = window.setTimeout(() => {
          const s = stateRef.current.shots[i]
          if (s) void updateCrop(i, s.id, s.crop).catch(() => {})
        }, 400)
      }
    })
  }, [state.shots])

  const restoreSaved = useCallback(async () => {
    const recs = await loadShots()
    const shots = emptyShots()
    await Promise.all(
      recs.map(async (r) => {
        if (r.index < 0 || r.index > 8) return
        try {
          const source = await blobToCanvas(r.blob)
          shots[r.index] = { id: r.id, source, width: source.width, height: source.height, origin: r.origin, crop: r.crop }
          persisted.current[r.index] = { id: r.id, crop: cropKey(r.crop) }
        } catch {
          /* skip broken entry */
        }
      }),
    )
    dispatch({ type: 'setShots', shots })
    return shots.filter(Boolean).length
  }, [])

  const discardSaved = useCallback(async () => {
    persisted.current = Array(9).fill(null)
    dispatch({ type: 'reset' })
    await clearShots().catch(() => {})
  }, [])

  const value = useMemo(
    () => ({ state, dispatch, stateRef, restoreSaved, discardSaved }),
    [state, restoreSaved, discardSaved],
  )
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const v = useContext(StoreContext)
  if (!v) throw new Error('useStore outside provider')
  return v
}

export const filledFlags = (shots: Shots) => shots.map((s) => s !== null)
export const filledCount = (shots: Shots) => shots.filter(Boolean).length
