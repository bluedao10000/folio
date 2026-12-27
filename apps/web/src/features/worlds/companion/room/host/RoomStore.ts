import { createStarterRoomSnapshot } from '../content/apothecary'
import { deriveRoomGlimpseSummary, parseRoomSnapshot } from '../core/store-engine'
import {
  cloneSnapshot,
  type RoomCommitAck,
  type RoomCommitPayload,
  type RoomGlimpseSummary,
  type RoomSnapshot,
} from '../types'

const DB_NAME = 'folio-companion-room-v1'
const STORE_NAME = 'rooms'
const DB_VERSION = 1

type StoredRecord = {
  scopeKey: string
  snapshot: RoomSnapshot
  updatedAt: number
}

const memoryFallback = new Map<string, RoomSnapshot>()
const glimpseListeners = new Map<string, Set<(summary: RoomGlimpseSummary) => void>>()

export function roomScopeKey(readerScope: string, assetKey: string): string {
  const cleanScope = readerScope.trim() || 'guest:local'
  return `${cleanScope}::${assetKey}`
}

function openRoomDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexedDB unavailable'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'scopeKey' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'))
  })
}

async function idbGet(scopeKey: string): Promise<StoredRecord | undefined> {
  const db = await openRoomDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const store = tx.objectStore(STORE_NAME)
    const req = store.get(scopeKey)
    req.onsuccess = () => resolve(req.result as StoredRecord | undefined)
    req.onerror = () => reject(req.error ?? new Error('indexedDB get failed'))
    tx.oncomplete = () => db.close()
    tx.onabort = () => db.close()
  })
}

async function idbPut(record: StoredRecord): Promise<void> {
  const db = await openRoomDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.put(record)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('indexedDB put failed'))
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error ?? new Error('indexedDB put aborted'))
    }
  })
}

async function idbDelete(scopeKey: string): Promise<void> {
  const db = await openRoomDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    const store = tx.objectStore(STORE_NAME)
    store.delete(scopeKey)
    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(tx.error ?? new Error('indexedDB delete failed'))
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error ?? new Error('indexedDB delete aborted'))
    }
  })
}

function notifyGlimpse(scopeKey: string, snapshot: RoomSnapshot): void {
  const listeners = glimpseListeners.get(scopeKey)
  if (!listeners || listeners.size === 0) return
  const summary = deriveRoomGlimpseSummary(snapshot)
  for (const cb of listeners) cb(summary)
}

export function subscribeRoomGlimpse(
  readerScope: string,
  assetKey: string,
  listener: (summary: RoomGlimpseSummary) => void,
): () => void {
  const key = roomScopeKey(readerScope, assetKey)
  let set = glimpseListeners.get(key)
  if (!set) {
    set = new Set()
    glimpseListeners.set(key, set)
  }
  set.add(listener)
  return () => {
    set?.delete(listener)
    if (set && set.size === 0) glimpseListeners.delete(key)
  }
}

export async function loadRoomSnapshot(
  readerScope: string,
  assetKey: string,
  options?: { forceStorageFail?: boolean },
): Promise<{ snapshot: RoomSnapshot; memoryOnly: boolean; corruptedRecovered: boolean }> {
  const key = roomScopeKey(readerScope, assetKey)
  if (options?.forceStorageFail) {
    const mem = memoryFallback.get(key) ?? createStarterRoomSnapshot(assetKey)
    memoryFallback.set(key, cloneSnapshot(mem))
    return { snapshot: cloneSnapshot(mem), memoryOnly: true, corruptedRecovered: false }
  }
  try {
    const record = await idbGet(key)
    if (record?.snapshot) {
      const parsed = parseRoomSnapshot(record.snapshot, assetKey)
      if (parsed) {
        memoryFallback.set(key, cloneSnapshot(parsed))
        return { snapshot: parsed, memoryOnly: false, corruptedRecovered: false }
      }
      // Preserve corrupted record under a backup key instead of silently overwriting it
      await idbPut({
        scopeKey: `${key}::corrupt-backup-${Date.now()}`,
        snapshot: record.snapshot,
        updatedAt: Date.now(),
      }).catch(() => {})
      const fresh = createStarterRoomSnapshot(assetKey)
      await idbPut({ scopeKey: key, snapshot: fresh, updatedAt: fresh.updatedAt })
      memoryFallback.set(key, cloneSnapshot(fresh))
      notifyGlimpse(key, fresh)
      return { snapshot: fresh, memoryOnly: false, corruptedRecovered: true }
    }
    const fresh = createStarterRoomSnapshot(assetKey)
    await idbPut({ scopeKey: key, snapshot: fresh, updatedAt: fresh.updatedAt })
    memoryFallback.set(key, cloneSnapshot(fresh))
    return { snapshot: fresh, memoryOnly: false, corruptedRecovered: false }
  } catch {
    const mem = memoryFallback.get(key) ?? createStarterRoomSnapshot(assetKey)
    memoryFallback.set(key, cloneSnapshot(mem))
    return { snapshot: cloneSnapshot(mem), memoryOnly: true, corruptedRecovered: false }
  }
}

export async function commitRoomSnapshot(
  readerScope: string,
  assetKey: string,
  payload: RoomCommitPayload,
  options?: { forceStorageFail?: boolean },
): Promise<RoomCommitAck> {
  const key = roomScopeKey(readerScope, assetKey)
  const parsedNext = parseRoomSnapshot(payload.snapshot, assetKey)
  if (!parsedNext) {
    return { ok: false, conflict: false, error: 'invalid_snapshot' }
  }

  if (options?.forceStorageFail) {
    memoryFallback.set(key, cloneSnapshot(parsedNext))
    notifyGlimpse(key, parsedNext)
    return { ok: false, conflict: false, error: 'storage_unavailable', memoryOnly: true }
  }

  try {
    const existingRecord = await idbGet(key)
    const existing = existingRecord?.snapshot ? parseRoomSnapshot(existingRecord.snapshot, assetKey) : null
    if (existing) {
      if (existing.lastOpId && existing.lastOpId === payload.opId) {
        return { ok: true, revision: existing.revision, opId: payload.opId }
      }
      if (existing.revision > payload.baseRevision) {
        return { ok: false, conflict: true, snapshot: existing }
      }
    }
    await idbPut({ scopeKey: key, snapshot: parsedNext, updatedAt: parsedNext.updatedAt })
    memoryFallback.set(key, cloneSnapshot(parsedNext))
    notifyGlimpse(key, parsedNext)
    return { ok: true, revision: parsedNext.revision, opId: payload.opId }
  } catch {
    memoryFallback.set(key, cloneSnapshot(parsedNext))
    notifyGlimpse(key, parsedNext)
    return { ok: false, conflict: false, error: 'storage_unavailable', memoryOnly: true }
  }
}

export async function resetRoomSnapshot(readerScope: string, assetKey: string): Promise<RoomSnapshot> {
  const key = roomScopeKey(readerScope, assetKey)
  const fresh = createStarterRoomSnapshot(assetKey)
  try {
    await idbDelete(key)
    await idbPut({ scopeKey: key, snapshot: fresh, updatedAt: fresh.updatedAt })
  } catch {
    /* Memory fallback still updated */
  }
  memoryFallback.set(key, cloneSnapshot(fresh))
  notifyGlimpse(key, fresh)
  return fresh
}

export async function readRoomGlimpse(readerScope: string, assetKey: string): Promise<RoomGlimpseSummary | null> {
  const key = roomScopeKey(readerScope, assetKey)
  try {
    const record = await idbGet(key)
    if (!record?.snapshot) {
      const mem = memoryFallback.get(key)
      return mem ? deriveRoomGlimpseSummary(mem) : null
    }
    const parsed = parseRoomSnapshot(record.snapshot, assetKey)
    return parsed ? deriveRoomGlimpseSummary(parsed) : null
  } catch {
    const mem = memoryFallback.get(key)
    return mem ? deriveRoomGlimpseSummary(mem) : null
  }
}
