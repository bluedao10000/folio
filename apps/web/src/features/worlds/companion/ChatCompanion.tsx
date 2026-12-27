import { useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { CharacterCard } from '@anime/shared/knowledge'
import {
  getCompanionTestOverrides,
  isCompanionAllowed,
  isLoopbackHost,
  isManifestDrivenAllowlist,
  isPlaygroundEligibleForAsset,
  readCompanionFeatureConfig,
  readCompanionHidden,
  writeCompanionHidden,
} from './config'
import type { CompanionConversationTracker } from './controller'
import { resolveCompanionIdentity } from './identity'
import { fetchCompanionManifest, getCachedCompanionManifest } from './manifest'
import {
  clearEffectsCanvas,
  computeEffectsSignature,
  renderPlaygroundEffects,
} from './playground-effects'
import {
  frameTopLeftFromFoot,
  measurePlaygroundLayout,
  type PlaygroundLayoutSnapshot,
} from './playground-layout'
import { PlaygroundDirector, type PlaygroundFrameSnapshot } from './playground-director'
import {
  hasCompanionPack,
  hasTestOverridePack,
  loadAndDecodeCompanionPack,
  type DecodedCompanionAssets,
} from './registry'
import {
  clampCompanionX,
  computeFrameCssSize,
  createInitialCompanionState,
  dispatchCompanionIntent,
  getTagRange,
  stepCompanionState,
  type BoundsPx,
  type CompanionRuntimeState,
} from './scheduler'
import { decideCompanionIntent } from './turn-adapter'
import type {
  CompanionRemoteManifestV1,
  CompanionRuntimeMetrics,
  ExplorationCompanionSignal,
  PerformanceIntent,
} from './types'
import './chat-companion.css'

declare global {
  interface Window {
    __FOLIO_COMPANION_METRICS__?: CompanionRuntimeMetrics
  }
}

const activeClockTokens = new Set<symbol>()
const activeRafTokens = new Set<symbol>()

function getMetrics(): CompanionRuntimeMetrics | null {
  if (!isLoopbackHost()) return null
  if (!window.__FOLIO_COMPANION_METRICS__) {
    window.__FOLIO_COMPANION_METRICS__ = {
      activeClocks: 0,
      activeRafs: 0,
      renderedFrames: 0,
      actorRedraws: 0,
      effectRedraws: 0,
      packLoads: 0,
      decodedPacks: [],
      lastEventKey: null,
      lastIntent: null,
      lastAction: null,
      lastReason: null,
      eventHistory: [],
    }
  }
  return window.__FOLIO_COMPANION_METRICS__
}

function syncActiveClockMetric() {
  const m = getMetrics()
  if (m) {
    m.activeClocks = activeClockTokens.size
    m.activeRafs = activeRafTokens.size
  }
}

function recordMetricEvent(entry: {
  key: string
  intent: PerformanceIntent
  action: string
  reason: string
  characterKey: string
  conversationId: string
}) {
  const m = getMetrics()
  if (!m) return
  m.lastEventKey = entry.key
  m.lastIntent = entry.intent
  m.lastAction = entry.action
  m.lastReason = entry.reason
  m.eventHistory.push({
    key: entry.key,
    intent: entry.intent,
    action: entry.action,
    characterKey: entry.characterKey,
    conversationId: entry.conversationId,
  })
  if (m.eventHistory.length > 50) m.eventHistory.shift()
}

export interface PlaygroundHostConfig {
  hostKind: 'exploration-person' | 'roleplay'
  rootRef: RefObject<HTMLElement | null>
  bodyRef?: RefObject<HTMLElement | null>
  dockRef?: RefObject<HTMLElement | null>
  inputBoxRef?: RefObject<HTMLElement | null>
  editingActive: boolean
  hasDraft: boolean
  modalOrMenuOpen?: boolean
  sessionRestored?: boolean
  signal?: ExplorationCompanionSignal | null
}

export interface ChatCompanionProps {
  work: string
  sceneCharacter: string | undefined
  cast: Pick<CharacterCard, 'slug' | 'name'>[] | undefined
  visible: boolean
  readingHistory: boolean
  keyboardOpen: boolean
  conversationId: string
  skipEntrance: boolean
  tracker: CompanionConversationTracker
  eventTick: number
  onStageActiveChange?: (active: boolean) => void
  onTap?: () => void
  playground?: PlaygroundHostConfig
}

function computeDisplayHeight(stageWidth: number, pkgMin: number, pkgTarget: number, pkgMax: number): number {
  if (stageWidth > 0 && stageWidth < 340) return Math.max(pkgMin, Math.min(pkgTarget, 74))
  if (stageWidth > 0 && stageWidth < 400) return Math.max(pkgMin, Math.min(pkgMax, pkgTarget))
  if (stageWidth >= 680) return Math.min(pkgMax, Math.max(pkgTarget, 90))
  return Math.max(pkgMin, Math.min(pkgMax, pkgTarget))
}

function computeBounds(stageWidth: number, frameWidthPx: number, displayHeightPx: number): BoundsPx {
  const bodyWidthPx = Math.max(36, Math.round(displayHeightPx * 0.62))
  const pad = Math.max(4, Math.round((frameWidthPx - bodyWidthPx) * 0.25))
  const maxX = Math.max(pad, Math.round(stageWidth - frameWidthPx - pad))
  const minX = Math.min(pad, maxX)
  return { minX, maxX, bodyWidthPx }
}

interface LoadedSlot {
  assetKey: string
  conversationId: string
  assets: DecodedCompanionAssets
}

export function ChatCompanion({
  work,
  sceneCharacter,
  cast,
  visible,
  readingHistory,
  keyboardOpen,
  conversationId,
  skipEntrance,
  tracker,
  eventTick,
  onStageActiveChange,
  onTap,
  playground,
}: ChatCompanionProps) {
  const [hydrated, setHydrated] = useState(false)
  const [hiddenByUser, setHiddenByUser] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [docHidden, setDocHidden] = useState(false)
  const [stageWidth, setStageWidth] = useState(0)
  const [viewportCompact, setViewportCompact] = useState(false)
  const [cardInView, setCardInView] = useState(true)
  const [loaded, setLoaded] = useState<LoadedSlot | null>(null)
  const [loadFailedKey, setLoadFailedKey] = useState<string | null>(null)
  const [remoteManifest, setRemoteManifest] = useState<{ url: string; data: CompanionRemoteManifestV1 | null } | null>(null)

  const stageRef = useRef<HTMLDivElement | null>(null)
  const actorRef = useRef<HTMLDivElement | null>(null)
  const actorClipRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const effectsCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const hitboxRef = useRef<HTMLDivElement | null>(null)
  const showBtnRef = useRef<HTMLButtonElement | null>(null)
  const focusShowOnHideRef = useRef(false)

  const runtimeRef = useRef<CompanionRuntimeState | null>(null)
  const directorRef = useRef<PlaygroundDirector | null>(null)
  const layoutRef = useRef<PlaygroundLayoutSnapshot | null>(null)
  const layoutVersionRef = useRef(0)
  const layoutDirtyRef = useRef(true)
  const lastActorDrawKeyRef = useRef('')
  const lastEffectsSigRef = useRef('')
  const lastPlaygroundSnapRef = useRef<PlaygroundFrameSnapshot | null>(null)
  const scrollingRef = useRef(false)
  const scrollIdleTimerRef = useRef<number | null>(null)
  const wakeNowRef = useRef<(() => void) | null>(null)

  const loadGenRef = useRef(0)
  const clockTokenRef = useRef<symbol | null>(null)
  const rafTokenRef = useRef<symbol | null>(null)
  const dragRef = useRef<{
    pointerId: number
    startClientX: number
    startClientY: number
    startActorX: number
    dragging: boolean
    prevPhase: CompanionRuntimeState['phase']
  } | null>(null)

  const readingHistoryRef = useRef(readingHistory)
  readingHistoryRef.current = readingHistory
  const playgroundRef = useRef(playground)
  playgroundRef.current = playground

  useEffect(() => {
    setHydrated(true)
    setHiddenByUser(readCompanionHidden())
    setDocHidden(typeof document !== 'undefined' ? document.hidden : false)

    const mq = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null
    if (mq) {
      setReducedMotion(mq.matches)
      const onMotionChange = () => setReducedMotion(mq.matches)
      mq.addEventListener?.('change', onMotionChange)
      const onVis = () => setDocHidden(document.hidden)
      document.addEventListener('visibilitychange', onVis)
      return () => {
        mq.removeEventListener?.('change', onMotionChange)
        document.removeEventListener('visibilitychange', onVis)
      }
    }
    const onVis = () => setDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Restore focus to "显示小人" button when user hides companion via keyboard/click (Section 5.6)
  useEffect(() => {
    if (hiddenByUser && focusShowOnHideRef.current) {
      focusShowOnHideRef.current = false
      requestAnimationFrame(() => showBtnRef.current?.focus())
    }
  }, [hiddenByUser])

  // Monitor visualViewport height to auto-collapse on soft keyboard or landscape cramped viewports.
  useEffect(() => {
    if (!hydrated || typeof window === 'undefined') return
    const checkViewport = () => {
      const vv = window.visualViewport
      const vh = vv && vv.scale === 1 ? vv.height : window.innerHeight
      const kb = Boolean(vv && vv.scale === 1 && vv.height < window.innerHeight * 0.76)
      setViewportCompact(kb || vh < 460)
      layoutDirtyRef.current = true
    }
    checkViewport()
    window.addEventListener('resize', checkViewport)
    window.visualViewport?.addEventListener('resize', checkViewport)
    return () => {
      window.removeEventListener('resize', checkViewport)
      window.visualViewport?.removeEventListener('resize', checkViewport)
    }
  }, [hydrated])

  // Synchronous feature + identity check so switching A -> B never renders A on the same frame.
  const featureConfig = hydrated
    ? readCompanionFeatureConfig()
    : {
        enabled: false,
        allowlist: [],
        manifestUrl: null,
        source: 'default-off' as const,
        playgroundEnabled: false,
        playgroundSeed: null,
        playgroundScene: null,
        playgroundDebug: false,
      }
  const identity = hydrated && featureConfig.enabled
    ? resolveCompanionIdentity({ workSlug: work, sceneCharacter, cast })
    : null
  const assetKey = identity?.assetKey ?? ''
  const allowedByConfig = Boolean(hydrated && featureConfig.enabled && identity && isCompanionAllowed(assetKey, featureConfig))
  const hasOverridePack = Boolean(assetKey && hasTestOverridePack(assetKey))

  // Lazily fetch the Ops CDN companion manifest ONLY when feature is enabled, visible, and not hidden.
  const manifestUrl = featureConfig.manifestUrl
  const cachedManifest = manifestUrl ? getCachedCompanionManifest(manifestUrl) : null
  const activeManifest = cachedManifest !== undefined
    ? cachedManifest
    : (remoteManifest && remoteManifest.url === manifestUrl ? remoteManifest.data : undefined)

  useEffect(() => {
    if (!allowedByConfig || !visible || hiddenByUser || !manifestUrl || hasOverridePack) return
    if (getCachedCompanionManifest(manifestUrl) !== undefined) return
    const controller = new AbortController()
    void fetchCompanionManifest(manifestUrl, controller.signal).then(data => {
      if (controller.signal.aborted) return
      setRemoteManifest({ url: manifestUrl, data })
    })
    return () => controller.abort()
  }, [allowedByConfig, visible, hiddenByUser, manifestUrl, hasOverridePack])

  const remoteEntry = activeManifest?.enabled ? activeManifest.packs[assetKey] : undefined
  const blockedByRemoteKillSwitch = Boolean(!hasOverridePack && activeManifest && !activeManifest.enabled)
  const fallbackBuiltInAllowed = Boolean(
    !blockedByRemoteKillSwitch &&
    !isManifestDrivenAllowlist(featureConfig) &&
    hasCompanionPack(assetKey),
  )
  const eligible = Boolean(
    allowedByConfig &&
    (hasOverridePack || Boolean(remoteEntry) || fallbackBuiltInAllowed),
  )

  // Synchronously drop stale assets if character or conversation changed!
  const activeAssets =
    eligible && loaded && loaded.assetKey === assetKey && loaded.conversationId === conversationId
      ? loaded.assets
      : null
  const activeFailed = loadFailedKey === `${assetKey}|${conversationId}`
  const collapsed = keyboardOpen || viewportCompact || (stageWidth > 0 && stageWidth < 230)
  const showFullStage = Boolean(eligible && visible && !hiddenByUser && activeAssets && !collapsed)
  const showCompactAvatar = Boolean(eligible && visible && !hiddenByUser && activeAssets && collapsed)

  const playgroundActive = Boolean(
    showFullStage &&
    playground &&
    playground.rootRef.current &&
    isPlaygroundEligibleForAsset(assetKey, featureConfig) &&
    !activeAssets?.atlasFailed,
  )

  // Reflect playground active flag on host root for clean stacking context coordination
  useEffect(() => {
    const rootEl = playground?.rootRef.current
    if (!rootEl) return
    if (playgroundActive) {
      rootEl.dataset.companionPlayground = '1'
      return () => {
        delete rootEl.dataset.companionPlayground
      }
    }
    delete rootEl.dataset.companionPlayground
  }, [playgroundActive, playground])

  // Observe whether the playground host card is actually inside the viewport (offscreen -> zero clocks!)
  useEffect(() => {
    const rootEl = playground?.rootRef.current
    if (!playgroundActive || !rootEl || typeof IntersectionObserver === 'undefined') {
      setCardInView(true)
      return
    }
    const io = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry) return
        setCardInView(entry.isIntersecting && entry.intersectionRatio > 0.02)
      },
      { threshold: [0, 0.02, 0.1] },
    )
    io.observe(rootEl)
    return () => io.disconnect()
  }, [playgroundActive, playground])

  useEffect(() => {
    onStageActiveChange?.(showFullStage)
    return () => onStageActiveChange?.(false)
  }, [showFullStage, onStageActiveChange])

  // Clear pending transient events immediately whenever hidden by mode/user/tab
  useEffect(() => {
    if (!hydrated) return
    if (!visible || hiddenByUser || docHidden) {
      tracker.clearPending()
    }
  }, [hydrated, visible, hiddenByUser, docHidden, tracker])

  // Measure companion stage width without causing layout thrashing.
  useEffect(() => {
    const el = stageRef.current
    if (!el || !eligible || !visible || hiddenByUser) return
    const updateWidth = () => {
      const rect = el.getBoundingClientRect()
      if (rect.width > 0) setStageWidth(Math.round(rect.width))
      layoutDirtyRef.current = true
    }
    updateWidth()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(updateWidth)
    observer.observe(el)
    return () => observer.disconnect()
  }, [eligible, visible, hiddenByUser, activeAssets])

  // Lazy load & decode character pack ONLY when visible, eligible, and not hidden by user.
  useEffect(() => {
    const gen = ++loadGenRef.current
    runtimeRef.current = null
    directorRef.current = null
    layoutRef.current = null
    lastActorDrawKeyRef.current = ''
    lastEffectsSigRef.current = ''
    dragRef.current = null
    const canvas = canvasRef.current
    if (canvas) {
      const ctx = canvas.getContext('2d')
      ctx?.clearRect(0, 0, canvas.width, canvas.height)
    }
    clearEffectsCanvas(effectsCanvasRef.current)

    if (!eligible || !visible || hiddenByUser || !assetKey || !conversationId) {
      setLoaded(null)
      setLoadFailedKey(null)
      return
    }

    const controller = new AbortController()
    const metrics = getMetrics()
    if (metrics) metrics.packLoads += 1

    void loadAndDecodeCompanionPack(
      assetKey,
      controller.signal,
      remoteEntry ? { entry: remoteEntry, manifestBaseUrl: manifestUrl } : undefined,
    )
      .then(assets => {
        if (controller.signal.aborted || loadGenRef.current !== gen) return
        const m = getMetrics()
        if (m) m.decodedPacks.push(`${assetKey}@${assets.pack.config.assetVersion}`)
        setLoadFailedKey(null)
        setLoaded({ assetKey, conversationId, assets })
      })
      .catch(err => {
        if (controller.signal.aborted || loadGenRef.current !== gen) return
        if (err instanceof DOMException && err.name === 'AbortError') return
        setLoaded(null)
        setLoadFailedKey(`${assetKey}|${conversationId}`)
      })

    return () => {
      controller.abort()
    }
  }, [eligible, visible, hiddenByUser, assetKey, conversationId, remoteEntry?.packSha256, manifestUrl])

  // Draw helper for legacy (non-playground) stage mode
  function drawLegacyFrame(state: CompanionRuntimeState, assets: DecodedCompanionAssets, displayHeightPx: number) {
    try {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const { config: pkg, atlas } = assets.pack
      const { widthPx, heightPx } = computeFrameCssSize(pkg.display, displayHeightPx)
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3))
      const drawKey = `${state.globalFrameIndex}|${state.facing}|${widthPx}x${heightPx}|${dpr}|${assets.atlasFailed ? 1 : 0}|${assets.pack.assetKey}`

      if (lastActorDrawKeyRef.current !== drawKey) {
        const pxW = Math.round(widthPx * dpr)
        const pxH = Math.round(heightPx * dpr)
        if (canvas.width !== pxW || canvas.height !== pxH) {
          canvas.width = pxW
          canvas.height = pxH
        }
        if (canvas.style.width !== `${widthPx}px`) canvas.style.width = `${widthPx}px`
        if (canvas.style.height !== `${heightPx}px`) canvas.style.height = `${heightPx}px`

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, widthPx, heightPx)
        ctx.imageSmoothingEnabled = true
        ctx.imageSmoothingQuality = 'high'

        if (assets.atlasFailed || !assets.atlasImage) {
          const fb = assets.fallbackImage
          if (fb && fb.complete && fb.naturalWidth > 0) {
            ctx.save()
            if (state.facing !== pkg.baseFacing) {
              ctx.translate(widthPx, 0)
              ctx.scale(-1, 1)
            }
            ctx.drawImage(fb, 0, 0, widthPx, heightPx)
            ctx.restore()
          }
        } else {
          const frameEntry = atlas.frames[state.globalFrameIndex] ?? atlas.frames[0]
          if (frameEntry) {
            const { x, y, w, h } = frameEntry.frame
            const offset = pkg.actions[state.action]?.anchorOffsets?.[state.frameIndex] ?? [0, 0]
            const scaleToCss = heightPx / pkg.display.frameHeightPx
            const dx = offset[0] * scaleToCss
            const dy = offset[1] * scaleToCss
            ctx.save()
            if (state.facing !== pkg.baseFacing) {
              ctx.translate(widthPx, 0)
              ctx.scale(-1, 1)
            }
            ctx.drawImage(assets.atlasImage, x, y, w, h, dx, dy, widthPx, heightPx)
            ctx.restore()
          }
        }
        lastActorDrawKeyRef.current = drawKey
        const m = getMetrics()
        if (m) m.actorRedraws += 1
      }

      const actorEl = actorRef.current
      if (actorEl) {
        actorEl.style.transform = `translate3d(${Math.round(state.x)}px, 0, 0)`
      }
      const stageEl = stageRef.current
      if (stageEl) {
        stageEl.dataset.character = state.characterKey
        stageEl.dataset.conversation = state.conversationId
        stageEl.dataset.action = state.action
        stageEl.dataset.phase = state.phase
        stageEl.dataset.x = String(Math.round(state.x))
        stageEl.dataset.fallback = assets.atlasFailed ? '1' : '0'
      }
      const m = getMetrics()
      if (m) m.renderedFrames += 1
    } catch {
      /* Never let a canvas rendering exception break the chat composer. */
    }
  }

  // Draw helper for playground portal mode (two independent canvases, dirty-checked!)
  function commitPlaygroundFrame(
    snap: PlaygroundFrameSnapshot,
    layout: PlaygroundLayoutSnapshot,
    assets: DecodedCompanionAssets,
    debug: boolean,
  ) {
    try {
      const { config: pkg, atlas } = assets.pack
      const widthPx = layout.frameWidthPx
      const heightPx = layout.frameHeightPx
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3))

      // 1. Character Canvas: redraw ONLY when frame, facing, size, DPR, or resource changes!
      const canvas = canvasRef.current
      if (canvas) {
        const actorKey = `${snap.globalFrame}|${snap.facing}|${widthPx}x${heightPx}|${dpr}|${assets.pack.assetKey}`
        if (lastActorDrawKeyRef.current !== actorKey) {
          const ctx = canvas.getContext('2d')
          if (ctx) {
            const pxW = Math.round(widthPx * dpr)
            const pxH = Math.round(heightPx * dpr)
            if (canvas.width !== pxW || canvas.height !== pxH) {
              canvas.width = pxW
              canvas.height = pxH
            }
            if (canvas.style.width !== `${widthPx}px`) canvas.style.width = `${widthPx}px`
            if (canvas.style.height !== `${heightPx}px`) canvas.style.height = `${heightPx}px`
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
            ctx.clearRect(0, 0, widthPx, heightPx)
            ctx.imageSmoothingEnabled = true
            ctx.imageSmoothingQuality = 'high'

            const frameEntry = atlas.frames[snap.globalFrame] ?? atlas.frames[0]
            if (frameEntry && assets.atlasImage) {
              const { x, y, w, h } = frameEntry.frame
              const offset = pkg.actions[snap.action]?.anchorOffsets?.[snap.localFrame] ?? [0, 0]
              const scaleToCss = heightPx / pkg.display.frameHeightPx
              const dx = offset[0] * scaleToCss
              const dy = offset[1] * scaleToCss
              ctx.save()
              if (snap.facing !== pkg.baseFacing) {
                ctx.translate(widthPx, 0)
                ctx.scale(-1, 1)
              }
              ctx.drawImage(assets.atlasImage, x, y, w, h, dx, dy, widthPx, heightPx)
              ctx.restore()
            }
            lastActorDrawKeyRef.current = actorKey
            const m = getMetrics()
            if (m) m.actorRedraws += 1
          }
        }
      }

      // 2. Character clip wrapper + 2D translate3d transform (zero redraw when only moving!)
      const clipEl = actorClipRef.current
      const actorEl = actorRef.current
      const topLeft = frameTopLeftFromFoot(snap.footX, snap.footY, layout)
      if (clipEl && actorEl) {
        if (snap.hiddenBehindEdge) {
          clipEl.style.visibility = 'hidden'
        } else {
          clipEl.style.visibility = 'visible'
          const clip = snap.clipRect ?? layout.visibleRect
          clipEl.style.left = `${Math.round(clip.x)}px`
          clipEl.style.top = `${Math.round(clip.y)}px`
          clipEl.style.width = `${Math.max(0, Math.round(clip.w))}px`
          clipEl.style.height = `${Math.max(0, Math.round(clip.h))}px`
          const relX = topLeft.x - clip.x
          const relY = topLeft.y - clip.y
          actorEl.style.width = `${widthPx}px`
          actorEl.style.height = `${heightPx}px`
          actorEl.style.transform = `translate3d(${Math.round(relX)}px, ${Math.round(relY)}px, 0)`
        }
      }

      // 3. Effects Canvas: redraw ONLY when props, trails, shadow, layout, or debug actually change!
      const effectsCanvas = effectsCanvasRef.current
      const effectsInput = {
        layout,
        props: snap.props,
        trails: snap.trails,
        actorShadow: snap.actorShadow,
        debug,
        activeAnchorId: snap.anchorId,
        hitbox: snap.hitbox,
      }
      const effectsSig = computeEffectsSignature(effectsInput)
      if (effectsCanvas && lastEffectsSigRef.current !== effectsSig) {
        renderPlaygroundEffects(effectsCanvas, effectsInput, window.devicePixelRatio || 1)
        lastEffectsSigRef.current = effectsSig
        const m = getMetrics()
        if (m) m.effectRedraws += 1
      }

      // 4. Local Hitbox (safe zone only, hidden when moving/scrolling/editing)
      const hitEl = hitboxRef.current
      if (hitEl) {
        if (snap.hitbox) {
          hitEl.style.display = 'block'
          hitEl.style.left = `${snap.hitbox.x}px`
          hitEl.style.top = `${snap.hitbox.y}px`
          hitEl.style.width = `${snap.hitbox.w}px`
          hitEl.style.height = `${snap.hitbox.h}px`
          hitEl.style.cursor = snap.anchorZone === 'stage' ? 'grab' : 'pointer'
        } else {
          hitEl.style.display = 'none'
        }
      }

      // 5. Preserve stage data-* attributes for diagnostics & tests (only update when changed)
      const stageEl = stageRef.current
      if (stageEl) {
        const nextAction = snap.action
        const nextPhase = snap.sceneId ?? snap.stage
        const nextX = String(Math.round(snap.footX))
        const nextY = String(Math.round(snap.footY))
        if (stageEl.dataset.character !== assetKey) stageEl.dataset.character = assetKey
        if (stageEl.dataset.conversation !== conversationId) stageEl.dataset.conversation = conversationId
        if (stageEl.dataset.action !== nextAction) stageEl.dataset.action = nextAction
        if (stageEl.dataset.phase !== nextPhase) stageEl.dataset.phase = nextPhase
        if (stageEl.dataset.x !== nextX) stageEl.dataset.x = nextX
        if (stageEl.dataset.y !== nextY) stageEl.dataset.y = nextY
        if (stageEl.dataset.anchor !== snap.anchorId) stageEl.dataset.anchor = snap.anchorId
        if (stageEl.dataset.zone !== snap.anchorZone) stageEl.dataset.zone = snap.anchorZone
        if (stageEl.dataset.playgroundStage !== snap.stage) stageEl.dataset.playgroundStage = snap.stage
        if (stageEl.dataset.fallback !== '0') stageEl.dataset.fallback = '0'
      }

      // 6. Loopback metrics (anonymous telemetry only; never logs user text or ids)
      const m = getMetrics()
      if (m) {
        m.renderedFrames += 1
        m.playground = {
          active: true,
          stage: snap.stage,
          sceneId: snap.sceneId,
          anchorId: snap.anchorId,
          anchorZone: snap.anchorZone,
          footX: Math.round(snap.footX),
          footY: Math.round(snap.footY),
          facing: snap.facing,
          action: snap.action,
          clipped: Boolean(snap.clipRect && snap.anchorZone === 'bubble'),
          propCount: snap.props.length,
          propSignature: snap.props.map(p => `${p.kind}:${p.variant}`).join(','),
          seed: directorRef.current?.seed ?? 0,
          layoutVersion: layout.layoutVersion,
          completedScenes: snap.completedScenes,
          degradeReasons: snap.degradeReasons,
          runCycles: snap.runCycles,
          brakeCount: snap.brakeCount,
          jumpCount: snap.jumpCount,
          capabilities: {
            hasWalk: snap.capabilities.hasWalk,
            hasRun: snap.capabilities.hasRun,
            hasBrake: snap.capabilities.hasBrake,
            hasJump: snap.capabilities.hasJump,
            hasPeek: snap.capabilities.hasPeek,
            hasInspect: snap.capabilities.hasInspect,
          },
        }
      }
      lastPlaygroundSnapRef.current = snap
    } catch {
      /* Never let a canvas rendering exception break the chat composer. */
    }
  }

  // =========================================================================
  // PLAYGROUND MODE EFFECT (Single unified clock + layout observers + scroll yield)
  // =========================================================================
  useEffect(() => {
    if (!playgroundActive || !activeAssets || !playground) return

    const pkg = activeAssets.pack.config
    const atlas = activeAssets.pack.atlas
    const overrides = getCompanionTestOverrides()
    const disabledActions = overrides?.disabledActions ? new Set(overrides.disabledActions) : undefined
    const speedScale = overrides?.speedScale ?? 1
    const configuredSeed = featureConfig.playgroundSeed ?? (Date.now() & 0x7fffffff)
    const configuredScene = featureConfig.playgroundScene
    const debugMode = featureConfig.playgroundDebug

    // Create/preserve director per conversationId
    if (!directorRef.current || directorRef.current.getConversationId() !== conversationId) {
      directorRef.current = new PlaygroundDirector({
        conversationId,
        seed: configuredSeed,
        sessionRestored: Boolean(playground.sessionRestored || skipEntrance),
        forcedScene: configuredScene,
        nowMs: performance.now(),
      })
      tracker.markEntered(conversationId)
    }

    const measureNow = (): PlaygroundLayoutSnapshot | null => {
      const rootEl = playgroundRef.current?.rootRef.current
      const stageEl = stageRef.current
      if (!rootEl || !stageEl) return null
      const prev = layoutRef.current
      const candidateVersion = prev ? prev.layoutVersion + 1 : 1
      const measured = measurePlaygroundLayout({
        rootEl,
        stageEl,
        bodyEl: playgroundRef.current?.bodyRef?.current ?? null,
        inputBoxEl: playgroundRef.current?.inputBoxRef?.current ?? null,
        display: pkg.display,
        layoutVersion: candidateVersion,
      })
      if (measured && prev) {
        const sameGeometry =
          Math.abs(measured.rootWidth - prev.rootWidth) <= 2 &&
          Math.abs(measured.rootHeight - prev.rootHeight) <= 2 &&
          Math.abs(measured.stageRect.x - prev.stageRect.x) <= 2 &&
          Math.abs(measured.stageRect.y - prev.stageRect.y) <= 2 &&
          Math.abs(measured.stageRect.w - prev.stageRect.w) <= 2 &&
          measured.anchors.length === prev.anchors.length &&
          measured.anchors.every((a, i) => {
            const p = prev.anchors[i]
            return (
              p &&
              a.id === p.id &&
              Math.abs(a.minX - p.minX) <= 3 &&
              Math.abs(a.maxX - p.maxX) <= 3 &&
              Math.abs(a.floorY - p.floorY) <= 3
            )
          })
        if (sameGeometry) {
          measured.layoutVersion = prev.layoutVersion
        } else {
          layoutVersionRef.current = candidateVersion
        }
      } else if (measured) {
        layoutVersionRef.current = candidateVersion
      }
      layoutRef.current = measured
      layoutDirtyRef.current = false
      return measured
    }

    const staticPaused = docHidden || reducedMotion || !cardInView
    if (staticPaused) {
      if (clockTokenRef.current) {
        activeClockTokens.delete(clockTokenRef.current)
        clockTokenRef.current = null
      }
      if (rafTokenRef.current) {
        activeRafTokens.delete(rafTokenRef.current)
        rafTokenRef.current = null
      }
      syncActiveClockMetric()
      const layout = measureNow()
      if (layout && directorRef.current) {
        const snap = directorRef.current.step({
          nowMs: performance.now(),
          layout,
          pkg,
          atlas,
          visible: visible && cardInView,
          docHidden,
          reducedMotion,
          editingActive: Boolean(playgroundRef.current?.editingActive),
          scrolling: scrollingRef.current,
          readingHistory: readingHistoryRef.current,
          hasDraft: Boolean(playgroundRef.current?.hasDraft),
          modalOrMenuOpen: Boolean(playgroundRef.current?.modalOrMenuOpen),
          quietMode: false,
          signal: playgroundRef.current?.signal ?? null,
          disabledActions,
          forcedScene: configuredScene,
        })
        commitPlaygroundFrame(snap, layout, activeAssets, debugMode)
      }
      return
    }

    const clockToken = Symbol('playground-clock')
    clockTokenRef.current = clockToken
    activeClockTokens.add(clockToken)
    syncActiveClockMetric()

    let disposed = false
    let rafId = 0
    let wakeTimerId: number | null = null
    let virtualNow = performance.now()
    let lastRealNow = virtualNow

    const clearScheduled = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId)
        rafId = 0
      }
      if (rafTokenRef.current) {
        activeRafTokens.delete(rafTokenRef.current)
        rafTokenRef.current = null
        syncActiveClockMetric()
      }
      if (wakeTimerId !== null) {
        window.clearTimeout(wakeTimerId)
        wakeTimerId = null
      }
    }

    const runStep = (realTs: number, fromScheduledWake = false) => {
      if (disposed) return
      const realDt = Math.max(0, realTs - lastRealNow)
      lastRealNow = realTs
      // Scale virtual clock cleanly for loopback speedScale tests while preserving abnormal-stall detection (>250ms real) during active RAF
      virtualNow += (!fromScheduledWake && realDt > 250) ? realDt : realDt * speedScale

      const layout = layoutDirtyRef.current || !layoutRef.current ? measureNow() : layoutRef.current
      if (!layout || !directorRef.current) return

      const pg = playgroundRef.current
      const snap = directorRef.current.step({
        nowMs: virtualNow,
        layout,
        pkg,
        atlas,
        visible: visible && cardInView,
        docHidden,
        reducedMotion,
        editingActive: Boolean(pg?.editingActive),
        scrolling: scrollingRef.current,
        readingHistory: readingHistoryRef.current,
        hasDraft: Boolean(pg?.hasDraft),
        modalOrMenuOpen: Boolean(pg?.modalOrMenuOpen),
        quietMode: false,
        signal: pg?.signal ?? null,
        disabledActions,
        forcedScene: configuredScene,
      })

      commitPlaygroundFrame(snap, layout, activeAssets, debugMode)

      if (snap.needsContinuousRaf) {
        if (!rafTokenRef.current) {
          const rt = Symbol('playground-raf')
          rafTokenRef.current = rt
          activeRafTokens.add(rt)
          syncActiveClockMetric()
        }
        rafId = window.requestAnimationFrame(onRaf)
      } else {
        if (rafTokenRef.current) {
          activeRafTokens.delete(rafTokenRef.current)
          rafTokenRef.current = null
          syncActiveClockMetric()
        }
        if (snap.nextWakeMs !== null) {
          const scaledDelay = Math.max(25, Math.round(snap.nextWakeMs / Math.max(1, speedScale)))
          wakeTimerId = window.setTimeout(() => {
            wakeTimerId = null
            if (!disposed) runStep(performance.now(), true)
          }, scaledDelay)
        }
      }
    }

    const onRaf = (ts: number) => {
      rafId = 0
      runStep(ts)
    }

    const wakeNow = () => {
      if (disposed) return
      clearScheduled()
      lastRealNow = performance.now()
      runStep(lastRealNow)
    }
    wakeNowRef.current = wakeNow

    // Geometry invalidation listeners (single batched re-measure + immediate scroll yield)
    const onScroll = () => {
      scrollingRef.current = true
      layoutDirtyRef.current = true
      wakeNow()
      if (scrollIdleTimerRef.current !== null) {
        window.clearTimeout(scrollIdleTimerRef.current)
      }
      scrollIdleTimerRef.current = window.setTimeout(() => {
        scrollIdleTimerRef.current = null
        scrollingRef.current = false
        layoutDirtyRef.current = true
        wakeNow()
      }, 180)
    }

    const onLayoutChange = () => {
      layoutDirtyRef.current = true
      wakeNow()
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onLayoutChange, { passive: true })
    window.visualViewport?.addEventListener('scroll', onScroll, { passive: true })
    window.visualViewport?.addEventListener('resize', onLayoutChange, { passive: true })
    const bodyEl = playground.bodyRef?.current ?? null
    bodyEl?.addEventListener('scroll', onScroll, { passive: true })

    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onLayoutChange)
      if (playground.rootRef.current) ro.observe(playground.rootRef.current)
      if (stageRef.current) ro.observe(stageRef.current)
      if (bodyEl) ro.observe(bodyEl)
      if (playground.inputBoxRef?.current) ro.observe(playground.inputBoxRef.current)
    }

    let mo: MutationObserver | null = null
    if (bodyEl && typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(onLayoutChange)
      mo.observe(bodyEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'class'] })
    }

    if (typeof document !== 'undefined' && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) onLayoutChange()
      })
    }

    // Initial layout & frame commit
    layoutDirtyRef.current = true
    runStep(performance.now())

    return () => {
      disposed = true
      wakeNowRef.current = null
      clearScheduled()
      if (scrollIdleTimerRef.current !== null) {
        window.clearTimeout(scrollIdleTimerRef.current)
        scrollIdleTimerRef.current = null
      }
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onLayoutChange)
      window.visualViewport?.removeEventListener('scroll', onScroll)
      window.visualViewport?.removeEventListener('resize', onLayoutChange)
      bodyEl?.removeEventListener('scroll', onScroll)
      ro?.disconnect()
      mo?.disconnect()
      activeClockTokens.delete(clockToken)
      if (clockTokenRef.current === clockToken) clockTokenRef.current = null
      syncActiveClockMetric()
    }
  }, [
    playgroundActive,
    activeAssets,
    conversationId,
    assetKey,
    visible,
    cardInView,
    reducedMotion,
    docHidden,
    skipEntrance,
    tracker,
    featureConfig.playgroundSeed,
    featureConfig.playgroundScene,
    featureConfig.playgroundDebug,
  ])

  // Immediately wake playground whenever host editing/modal/signal/readingHistory changes (zero delay!)
  useEffect(() => {
    if (!playgroundActive) return
    layoutDirtyRef.current = true
    wakeNowRef.current?.()
  }, [
    playgroundActive,
    playground?.editingActive,
    playground?.hasDraft,
    playground?.modalOrMenuOpen,
    playground?.signal?.kind,
    playground?.signal?.seq,
    readingHistory,
  ])

  // =========================================================================
  // LEGACY (NON-PLAYGROUND) STAGE MODE EFFECT (100% preserved for roleplay & fallback!)
  // =========================================================================
  useEffect(() => {
    if (playgroundActive) return

    if (!showFullStage || !activeAssets) {
      if (clockTokenRef.current) {
        activeClockTokens.delete(clockTokenRef.current)
        clockTokenRef.current = null
      }
      if (rafTokenRef.current) {
        activeRafTokens.delete(rafTokenRef.current)
        rafTokenRef.current = null
      }
      syncActiveClockMetric()
      return
    }

    const pkg = activeAssets.pack.config
    const atlas = activeAssets.atlasFailed ? null : activeAssets.pack.atlas
    const measuredWidth = stageWidth || stageRef.current?.getBoundingClientRect().width || 340
    const displayHeightPx = computeDisplayHeight(
      measuredWidth,
      pkg.display.minHeightPx,
      pkg.display.targetHeightPx,
      pkg.display.maxHeightPx,
    )
    const { widthPx } = computeFrameCssSize(pkg.display, displayHeightPx)
    const bounds = computeBounds(measuredWidth, widthPx, displayHeightPx)
    const overrides = getCompanionTestOverrides()
    const disabledActions = overrides?.disabledActions ? new Set(overrides.disabledActions) : undefined

    let state = runtimeRef.current
    if (!state || state.conversationId !== conversationId || state.characterKey !== assetKey) {
      const effectiveSkip = skipEntrance || tracker.hasEntered(conversationId) || activeAssets.atlasFailed
      state = createInitialCompanionState({
        conversationId,
        characterKey: assetKey,
        pkg,
        atlas,
        bounds,
        skipEntrance: effectiveSkip,
        reducedMotion,
        disabledActions,
      })
      runtimeRef.current = state
      tracker.markEntered(conversationId)
    } else {
      state = {
        ...state,
        x: clampCompanionX(state.x, bounds),
        reducedMotion,
        userReadingHistory: readingHistoryRef.current,
      }
      if (reducedMotion && state.phase !== 'idle') {
        const defaultRange = getTagRange(atlas, pkg.defaultAction, pkg.defaultAction)
        state = {
          ...state,
          phase: 'idle',
          action: pkg.defaultAction,
          frameIndex: 0,
          globalFrameIndex: defaultRange.from,
          frameElapsedMs: 0,
          targetX: null,
        }
      }
      runtimeRef.current = state
    }

    drawLegacyFrame(state, activeAssets, displayHeightPx)

    // Static modes (docHidden, reducedMotion, atlasFailed): draw once and run ZERO RAF timers!
    if (docHidden || reducedMotion || activeAssets.atlasFailed) {
      if (clockTokenRef.current) {
        activeClockTokens.delete(clockTokenRef.current)
        clockTokenRef.current = null
      }
      if (rafTokenRef.current) {
        activeRafTokens.delete(rafTokenRef.current)
        rafTokenRef.current = null
      }
      syncActiveClockMetric()
      return
    }

    const token = Symbol('companion-raf')
    clockTokenRef.current = token
    rafTokenRef.current = token
    activeClockTokens.add(token)
    activeRafTokens.add(token)
    syncActiveClockMetric()

    let rafId = 0
    let lastTs: number | null = null
    let disposed = false

    const tick = (ts: number) => {
      if (disposed) return
      if (lastTs === null) {
        lastTs = ts
      } else {
        const dt = ts - lastTs
        lastTs = ts
        const current = runtimeRef.current
        if (current) {
          const liveWidth = stageRef.current?.getBoundingClientRect().width || measuredWidth
          const liveHeight = computeDisplayHeight(
            liveWidth,
            pkg.display.minHeightPx,
            pkg.display.targetHeightPx,
            pkg.display.maxHeightPx,
          )
          const { widthPx: liveFrameW } = computeFrameCssSize(pkg.display, liveHeight)
          const liveBounds = computeBounds(liveWidth, liveFrameW, liveHeight)
          const withHistory =
            current.userReadingHistory === readingHistoryRef.current
              ? current
              : { ...current, userReadingHistory: readingHistoryRef.current }
          const next = stepCompanionState({
            state: withHistory,
            dtMs: dt,
            pkg,
            atlas,
            bounds: liveBounds,
            speedScale: overrides?.speedScale ?? 1,
          })
          runtimeRef.current = next
          drawLegacyFrame(next, activeAssets, liveHeight)
        }
      }
      rafId = window.requestAnimationFrame(tick)
    }

    rafId = window.requestAnimationFrame(tick)

    return () => {
      disposed = true
      if (rafId) window.cancelAnimationFrame(rafId)
      activeClockTokens.delete(token)
      activeRafTokens.delete(token)
      if (clockTokenRef.current === token) clockTokenRef.current = null
      if (rafTokenRef.current === token) rafTokenRef.current = null
      syncActiveClockMetric()
    }
  }, [playgroundActive, showFullStage, activeAssets, conversationId, assetKey, skipEntrance, reducedMotion, docHidden, stageWidth, tracker])

  // Consume at most ONE verified pending turn event when visible & pack is ready (roleplay path).
  useEffect(() => {
    if (playgroundActive) return
    if (!showFullStage || !activeAssets || docHidden) return
    const current = runtimeRef.current
    if (!current || current.conversationId !== conversationId || current.characterKey !== assetKey) return

    const candidate = tracker.consumePendingCandidate(conversationId)
    if (!candidate) return

    const pkg = activeAssets.pack.config
    const atlas = activeAssets.atlasFailed ? null : activeAssets.pack.atlas
    const overrides = getCompanionTestOverrides()
    const disabledActions = overrides?.disabledActions ? new Set(overrides.disabledActions) : undefined

    const decision = decideCompanionIntent({
      turn: candidate.turn,
      userText: candidate.userText,
      priorTurns: candidate.priorTurns,
      pkg,
      atlas,
      disabledActions,
    })

    let effectiveIntent: PerformanceIntent = decision.intent
    let effectiveReason = decision.reason
    if (readingHistoryRef.current && (effectiveIntent === 'curious_step' || effectiveIntent === 'playful_tumble')) {
      effectiveIntent = 'quiet_companion'
      effectiveReason = '正在上滑阅读历史消息，暂停主动表演'
    }

    const liveWidth = stageRef.current?.getBoundingClientRect().width || stageWidth || 340
    const liveHeight = computeDisplayHeight(
      liveWidth,
      pkg.display.minHeightPx,
      pkg.display.targetHeightPx,
      pkg.display.maxHeightPx,
    )
    const { widthPx } = computeFrameCssSize(pkg.display, liveHeight)
    const bounds = computeBounds(liveWidth, widthPx, liveHeight)

    const next = dispatchCompanionIntent({
      state: current,
      pkg,
      atlas,
      bounds,
      intent: effectiveIntent,
      eventKey: candidate.dedupKey,
      seenEventKeys: tracker.getSeenEventKeys(),
      triggerReason: effectiveReason,
      disabledActions,
    })
    runtimeRef.current = next
    drawLegacyFrame(next, activeAssets, liveHeight)
    recordMetricEvent({
      key: candidate.dedupKey,
      intent: effectiveIntent,
      action: next.action,
      reason: next.triggerReason,
      characterKey: assetKey,
      conversationId,
    })
  }, [playgroundActive, eventTick, showFullStage, activeAssets, docHidden, conversationId, assetKey, stageWidth, tracker])

  if (!eligible || !visible || activeFailed) return null

  if (hiddenByUser) {
    return (
      <div className="chat-companion-hidden-bar" data-companion-hidden="1">
        <button
          ref={showBtnRef}
          type="button"
          className="chat-companion-toggle"
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            writeCompanionHidden(false)
            setHiddenByUser(false)
          }}
        >
          显示小人
        </button>
      </div>
    )
  }

  if (!activeAssets) return null

  const pkg = activeAssets.pack.config

  // Keyboard / narrow / landscape collapse -> compact static fallback avatar, zero RAF clock, never steals focus.
  if (showCompactAvatar) {
    const compactSize = pkg.display.narrowCompactAvatarPx || 38
    return (
      <div
        className="chat-companion-compact"
        data-companion-compact="1"
        data-character={assetKey}
        data-conversation={conversationId}
      >
        <img
          src={activeAssets.pack.fallbackUrl}
          alt=""
          aria-hidden="true"
          width={compactSize}
          height={compactSize}
          draggable={false}
        />
        <button
          type="button"
          className="chat-companion-toggle"
          aria-label="隐藏小人"
          onMouseDown={e => e.preventDefault()}
          onClick={() => {
            focusShowOnHideRef.current = true
            writeCompanionHidden(true)
            setHiddenByUser(true)
          }}
        >
          隐藏
        </button>
      </div>
    )
  }

  const displayHeightPx = computeDisplayHeight(
    stageWidth || 340,
    pkg.display.minHeightPx,
    pkg.display.targetHeightPx,
    pkg.display.maxHeightPx,
  )
  const { widthPx, heightPx } = computeFrameCssSize(pkg.display, displayHeightPx)
  const footPadCss = Math.round((pkg.display.footPadPx / pkg.display.frameHeightPx) * heightPx)
  const stageHeightPx = Math.max(displayHeightPx + 4, heightPx - footPadCss)

  function triggerPlaygroundTease(side?: 'left' | 'right') {
    if (!playgroundActive || !activeAssets || !directorRef.current) return
    const layout = layoutRef.current
    if (!layout) return
    const overrides = getCompanionTestOverrides()
    const disabledActions = overrides?.disabledActions ? new Set(overrides.disabledActions) : undefined
    const pg = playgroundRef.current
    const triggered = directorRef.current.triggerTap(
      {
        nowMs: performance.now(),
        layout,
        pkg: activeAssets.pack.config,
        atlas: activeAssets.pack.atlas,
        visible: visible && cardInView,
        docHidden,
        reducedMotion,
        editingActive: Boolean(pg?.editingActive),
        scrolling: scrollingRef.current,
        readingHistory: readingHistoryRef.current,
        hasDraft: Boolean(pg?.hasDraft),
        modalOrMenuOpen: Boolean(pg?.modalOrMenuOpen),
        quietMode: false,
        signal: pg?.signal ?? null,
        disabledActions,
      },
      side,
    )
    if (triggered) {
      wakeNowRef.current?.()
      if (reducedMotion) {
        // Static facing nudge redraw without starting any animation clock
        const snap = directorRef.current.step({
          nowMs: performance.now(),
          layout,
          pkg: activeAssets.pack.config,
          atlas: activeAssets.pack.atlas,
          visible: visible && cardInView,
          docHidden,
          reducedMotion: true,
          editingActive: false,
          scrolling: false,
          readingHistory: false,
          hasDraft: false,
          modalOrMenuOpen: false,
          quietMode: false,
          disabledActions,
        })
        commitPlaygroundFrame(snap, layout, activeAssets, featureConfig.playgroundDebug)
      }
    }
  }

  function handlePlaygroundHitboxDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!playgroundActive || !activeAssets || !directorRef.current || !layoutRef.current) return
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.stopPropagation()
    const snap = lastPlaygroundSnapRef.current
    const startX = snap?.footX ?? (layoutRef.current.stageAnchor ? (layoutRef.current.stageAnchor.minX + layoutRef.current.stageAnchor.maxX) * 0.5 : 100)
    dragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startActorX: startX,
      dragging: false,
      prevPhase: 'idle',
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* Synthetic pointer events may not have active capture. */
    }
  }

  function handlePlaygroundHitboxMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !playgroundActive || !directorRef.current || !layoutRef.current) return
    const dx = event.clientX - drag.startClientX
    const dy = event.clientY - drag.startClientY

    if (!drag.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        dragRef.current = null
        return
      }
      if (Math.abs(dx) <= 6) return
      // Only allow horizontal drag on Stage A (Section 5.6: never free-drag cross-region)
      if (!directorRef.current.beginStageDrag(drag.startActorX, layoutRef.current)) {
        dragRef.current = null
        return
      }
      drag.dragging = true
    }

    const nextFacing = dx > 2 ? 'right' : dx < -2 ? 'left' : (lastPlaygroundSnapRef.current?.facing ?? 'right')
    directorRef.current.updateStageDrag(drag.startActorX + dx, nextFacing, layoutRef.current)
    wakeNowRef.current?.()
  }

  function handlePlaygroundHitboxEnd(event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      /* Ignore release errors. */
    }
    if (!playgroundActive || !directorRef.current || !layoutRef.current) return

    if (drag.dragging || cancelled) {
      directorRef.current.endStageDrag(performance.now(), layoutRef.current)
      wakeNowRef.current?.()
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    const side: 'left' | 'right' = event.clientX >= rect.left + rect.width * 0.5 ? 'right' : 'left'
    triggerPlaygroundTease(side)
  }

  // Legacy stage pointer handlers (used only when playgroundActive === false)
  function handleLegacyPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!activeAssets || !runtimeRef.current) return
    if (event.button !== 0 && event.pointerType === 'mouse') return
    event.stopPropagation()
    const current = runtimeRef.current
    dragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startActorX: current.x,
      dragging: false,
      prevPhase: current.phase,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      /* Synthetic pointer events may not have active capture. */
    }
  }

  function handleLegacyPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId || !activeAssets || !runtimeRef.current) return
    const dx = event.clientX - drag.startClientX
    const dy = event.clientY - drag.startClientY

    if (!drag.dragging) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        dragRef.current = null
        return
      }
      if (Math.abs(dx) <= 6) return
      drag.dragging = true
      runtimeRef.current = { ...runtimeRef.current, phase: 'dragging', targetX: null }
    }

    const liveWidth = stageRef.current?.getBoundingClientRect().width || stageWidth || 340
    const bounds = computeBounds(liveWidth, widthPx, displayHeightPx)
    const nextX = clampCompanionX(drag.startActorX + dx, bounds)
    const nextFacing = dx > 2 ? 'right' : dx < -2 ? 'left' : runtimeRef.current.facing
    runtimeRef.current = { ...runtimeRef.current, x: nextX, facing: nextFacing }
    drawLegacyFrame(runtimeRef.current, activeAssets, displayHeightPx)
  }

  function handleLegacyPointerEnd(event: React.PointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId)
      }
    } catch {
      /* Ignore release errors. */
    }
    const current = runtimeRef.current
    if (!current || !activeAssets) return

    if (drag.dragging || cancelled) {
      const atlas = activeAssets.atlasFailed ? null : activeAssets.pack.atlas
      const range = getTagRange(atlas, pkg.defaultAction, pkg.defaultAction)
      runtimeRef.current = {
        ...current,
        phase: 'idle',
        action: pkg.defaultAction,
        frameIndex: 0,
        globalFrameIndex: range.from,
        frameElapsedMs: 0,
        targetX: null,
      }
      drawLegacyFrame(runtimeRef.current, activeAssets, displayHeightPx)
      return
    }

    if (!current.quietMode) {
      if (!reducedMotion && !activeAssets.atlasFailed) {
        const liveWidth = stageRef.current?.getBoundingClientRect().width || stageWidth || 340
        const bounds = computeBounds(liveWidth, widthPx, displayHeightPx)
        const overrides = getCompanionTestOverrides()
        const disabledActions = overrides?.disabledActions ? new Set(overrides.disabledActions) : undefined
        const next = dispatchCompanionIntent({
          state: current,
          pkg,
          atlas: activeAssets.pack.atlas,
          bounds,
          intent: 'tap_react',
          eventKey: null,
          seenEventKeys: tracker.getSeenEventKeys(),
          triggerReason: '轻点小人互动',
          disabledActions,
        })
        runtimeRef.current = next
        drawLegacyFrame(next, activeAssets, displayHeightPx)
      }
      onTap?.()
    }
  }

  const playgroundPortal = playgroundActive && playground?.rootRef.current
    ? createPortal(
        <div
          className="chat-companion-playground-layer"
          data-companion-playground-layer="1"
          data-character={assetKey}
          aria-hidden="true"
        >
          <canvas
            ref={effectsCanvasRef}
            className="chat-companion-effects-canvas"
            aria-hidden="true"
          />
          <div ref={actorClipRef} className="chat-companion-actor-clip">
            <div
              ref={actorRef}
              className="chat-companion-actor chat-companion-actor--playground"
              style={{ width: `${widthPx}px`, height: `${heightPx}px` }}
            >
              <canvas
                ref={canvasRef}
                className="chat-companion-canvas"
                width={widthPx}
                height={heightPx}
                aria-hidden="true"
              />
            </div>
          </div>
          <div
            ref={hitboxRef}
            className="chat-companion-hitbox"
            data-companion-hitbox="1"
            onPointerDown={handlePlaygroundHitboxDown}
            onPointerMove={handlePlaygroundHitboxMove}
            onPointerUp={e => handlePlaygroundHitboxEnd(e, false)}
            onPointerCancel={e => handlePlaygroundHitboxEnd(e, true)}
          />
        </div>,
        playground.rootRef.current,
      )
    : null

  return (
    <>
      <div
        ref={stageRef}
        className="chat-companion-stage"
        style={{ height: `${stageHeightPx}px` }}
        data-companion-stage="1"
        data-playground={playgroundActive ? '1' : undefined}
        data-character={assetKey}
        data-conversation={conversationId}
        data-fallback={activeAssets.atlasFailed ? '1' : '0'}
      >
        {!playgroundActive && (
          <div
            ref={actorRef}
            className="chat-companion-actor"
            style={{ width: `${widthPx}px`, height: `${heightPx}px`, bottom: `${-footPadCss}px` }}
            onPointerDown={handleLegacyPointerDown}
            onPointerMove={handleLegacyPointerMove}
            onPointerUp={e => handleLegacyPointerEnd(e, false)}
            onPointerCancel={e => handleLegacyPointerEnd(e, true)}
          >
            <canvas
              ref={canvasRef}
              className="chat-companion-canvas"
              width={widthPx}
              height={heightPx}
              aria-hidden="true"
            />
          </div>
        )}
        <div className="chat-companion-controls">
          {playgroundActive && (
            <button
              type="button"
              className="chat-companion-toggle chat-companion-tease-btn"
              aria-label={`逗${pkg.displayName}`}
              title={`逗${pkg.displayName}`}
              onMouseDown={e => e.preventDefault()}
              onClick={() => triggerPlaygroundTease()}
            >
              逗{pkg.displayName}
            </button>
          )}
          <button
            type="button"
            className="chat-companion-toggle chat-companion-hide-btn"
            aria-label="隐藏小人"
            title="隐藏小人"
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              focusShowOnHideRef.current = true
              writeCompanionHidden(true)
              setHiddenByUser(true)
            }}
          >
            隐藏
          </button>
        </div>
      </div>
      {playgroundPortal}
    </>
  )
}
