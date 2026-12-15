/**
 * On-device session backup (IndexedDB). Phones may reload a backgrounded tab;
 * this lets the user continue where they left off. Nothing leaves the device.
 */
import type { Crop } from './crop'
import type { ShotOrigin } from './shot'

const DB_NAME = 'heart9'
const STORE = 'shots'
const VERSION = 1

export interface StoredShot {
  index: number
  id: string
  blob: Blob
  origin: ShotOrigin
  crop: Crop
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'))
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'index' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(STORE, mode)
        const req = fn(t.objectStore(STORE))
        t.oncomplete = () => resolve(req ? (req.result as T) : undefined)
        t.onerror = () => reject(t.error)
        t.onabort = () => reject(t.error)
      }),
  )
}

export async function putShot(rec: StoredShot): Promise<void> {
  await tx('readwrite', (s) => s.put(rec))
}

export async function updateCrop(index: number, id: string, crop: Crop): Promise<void> {
  const rec = await tx<StoredShot>('readonly', (s) => s.get(index))
  if (!rec || rec.id !== id) return
  await putShot({ ...rec, crop })
}

export async function deleteShot(index: number): Promise<void> {
  await tx('readwrite', (s) => s.delete(index))
}

export async function loadShots(): Promise<StoredShot[]> {
  const all = await tx<StoredShot[]>('readonly', (s) => s.getAll())
  return (all ?? []).filter((r) => r && r.blob instanceof Blob)
}

export async function clearShots(): Promise<void> {
  await tx('readwrite', (s) => s.clear())
}

export async function countShots(): Promise<number> {
  try {
    return (await tx<number>('readonly', (s) => s.count())) ?? 0
  } catch {
    return 0
  }
}

// --- small settings in localStorage -------------------------------------------------

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return { ...fallback, ...JSON.parse(raw) }
  } catch {
    return fallback
  }
}

export function saveJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode / quota */
  }
}
