import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import ko, { type Dict } from './ko'
import en from './en'

export type Lang = 'ko' | 'en'
const DICTS: Record<Lang, Dict> = { ko, en }
const KEY = 'heart9.lang'

type StringKey = { [K in keyof Dict]: Dict[K] extends string ? K : never }[keyof Dict]

export type TFn = (key: StringKey, vars?: Record<string, string | number>) => string

interface I18nValue {
  lang: Lang
  setLang: (l: Lang) => void
  t: TFn
  dict: Dict
}

const I18nContext = createContext<I18nValue | null>(null)

function detect(): Lang {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'ko' || saved === 'en') return saved
  } catch {
    /* ignore */
  }
  const langs = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : []
  return langs.some((l) => l?.toLowerCase().startsWith('ko')) ? 'ko' : 'en'
}

export function format(s: string, vars?: Record<string, string | number>) {
  if (!vars) return s
  return s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`))
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detect)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((l: Lang) => {
    setLangState(l)
    try {
      localStorage.setItem(KEY, l)
    } catch {
      /* ignore */
    }
  }, [])

  const value = useMemo<I18nValue>(() => {
    const dict = DICTS[lang]
    const t: TFn = (key, vars) => format(dict[key] as string, vars)
    return { lang, setLang, t, dict }
  }, [lang, setLang])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nValue {
  const v = useContext(I18nContext)
  if (!v) throw new Error('useI18n outside provider')
  return v
}
