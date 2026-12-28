import { isCompanionAllowed, isLoopbackHost, readCompanionFeatureConfig } from '../config'
import { getAcrobatTheme } from './themes'

/**
 * Lightweight synchronous eligibility check so host chat routes can decide whether
 * to lazy-load the full `ChatAcrobatStage` bundle without paying bundle cost on non-eligible characters.
 * Uses `isCompanionAllowed` so production allowlist rules like `"manifest"`, `"*"`, or `"work/*"` match cleanly.
 */
export function isAcrobatStageEnabled(assetKey: string): boolean {
  if (typeof window === 'undefined') return false
  const theme = getAcrobatTheme(assetKey)
  if (!theme || !theme.productionReady) return false
  const cfg = readCompanionFeatureConfig()
  if (!isCompanionAllowed(assetKey, cfg)) return false
  if (cfg.source === 'test-override' || cfg.playgroundScene !== null) return false
  if (isLoopbackHost()) {
    try {
      const params = new URLSearchParams(window.location.search)
      const q = params.get('acrobat')
      if (q === '0' || q === 'false') return false
      if (params.has('companionScene') || params.get('companionPlayground') === '0') return false
    } catch {}
  }
  return true
}
