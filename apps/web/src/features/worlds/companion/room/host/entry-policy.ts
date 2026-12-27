import { isLoopbackHost, readCompanionFeatureConfig } from '../../config'
import { isRoomSupportedAssetKey } from '../types'

export function buildRoomReaderScope(accountId?: string, guestId?: string): string {
  if (accountId) return `acct:${accountId}`
  if (guestId) return `guest:${guestId}`
  return 'guest:local'
}

export function isRoomEntryEnabled(assetKey: string | null | undefined): boolean {
  if (!isRoomSupportedAssetKey(assetKey)) return false
  if (typeof window !== 'undefined' && isLoopbackHost()) {
    try {
      const q = new URLSearchParams(window.location.search).get('room')
      if (q === '0' || q === 'false') return false
      if (q === '1' || q === 'true') return true
    } catch {
      /* Ignore */
    }
  }
  const cfg = readCompanionFeatureConfig()
  return cfg.enabled && cfg.allowlist.includes(assetKey!)
}

export function shouldAutoOpenRoomOnLoopback(): boolean {
  if (typeof window === 'undefined' || !isLoopbackHost()) return false
  try {
    const q = new URLSearchParams(window.location.search).get('room')
    return q === '1' || q === 'true'
  } catch {
    return false
  }
}
