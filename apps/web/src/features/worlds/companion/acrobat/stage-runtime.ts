import { getCompanionTestOverrides, isLoopbackHost, isManifestDrivenAllowlist, readCompanionFeatureConfig } from '../config'
import { fetchCompanionManifest } from '../manifest'
import { hasCompanionPack, hasTestOverridePack, loadAndDecodeCompanionPack, type DecodedCompanionAssets } from '../registry'
import { getAtlasAvailableTags, resolveIntentAction } from '../scheduler'
import { decideCompanionIntent } from '../turn-adapter'
import { getAcrobatTheme } from './themes'
import type { CompanionRuntimeMetrics, CompanionTurnCandidate, PerformanceIntent } from '../types'

declare global {
  interface Window {
    __FOLIO_COMPANION_METRICS__?: CompanionRuntimeMetrics
  }
}

// Loopback diagnostics contain neither user text nor account/session/request IDs.
export function stageMetrics(): CompanionRuntimeMetrics | undefined {
  if (!isLoopbackHost()) return
  return window.__FOLIO_COMPANION_METRICS__ ??= {
    activeClocks: 0, activeRafs: 0, renderedFrames: 0, actorRedraws: 0, effectRedraws: 0,
    packLoads: 0, decodedPacks: [], lastEventKey: null, lastIntent: null, lastAction: null,
    lastReason: null, eventHistory: [],
  } satisfies CompanionRuntimeMetrics
}

export async function loadStageAssets(assetKey: string, signal: AbortSignal): Promise<DecodedCompanionAssets | null> {
  const config = readCompanionFeatureConfig()
  const { manifestUrl } = config
  const override = hasTestOverridePack(assetKey)
  const manifest = !override && manifestUrl ? await fetchCompanionManifest(manifestUrl, signal) : null
  signal.throwIfAborted()
  // Never let a locally bundled pack bypass a CDN shutdown or a manifest-only allowlist.
  if (manifest && !manifest.enabled) return null
  const entry = manifest?.packs[assetKey]
  if (!entry && !override && (isManifestDrivenAllowlist(config) || !hasCompanionPack(assetKey))) return null

  const metrics = stageMetrics()
  if (metrics) metrics.packLoads++
  const decoded = await loadAndDecodeCompanionPack(assetKey, signal, entry ? { entry, manifestBaseUrl: manifestUrl } : undefined)
  signal.throwIfAborted()
  metrics?.decodedPacks.push(assetKey + '@' + decoded.pack.config.assetVersion)
  return decoded
}

export function stageReaction(candidate: CompanionTurnCandidate, assets: DecodedCompanionAssets, conversationId: string, quiet: boolean) {
  const { config: pkg, atlas, assetKey } = assets.pack
  const disabledActions = new Set(getCompanionTestOverrides()?.disabledActions)
  const decision = decideCompanionIntent({ ...candidate, pkg, atlas, disabledActions })
  const intent: PerformanceIntent = quiet ? 'quiet_companion' :
    decision.intent === 'playful_tumble' && getAcrobatTheme(assetKey)?.kind !== 'apothecary' ? 'idle_rest' : decision.intent
  const { action, note, usedFallback } = resolveIntentAction(pkg, intent, getAtlasAvailableTags(atlas), disabledActions)
  const metrics = stageMetrics()
  if (metrics) {
    const key = conversationId + '-' + candidate.createdAt
    metrics.lastEventKey = key
    metrics.lastIntent = intent
    metrics.lastAction = action
    metrics.lastReason = usedFallback ? note : decision.reason
    metrics.eventHistory.push({ key, intent, action, characterKey: assetKey, conversationId })
    if (metrics.eventHistory.length > 50) metrics.eventHistory.shift()
  }
  return usedFallback && intent !== 'quiet_companion' ? 'idle_rest' : intent
}
