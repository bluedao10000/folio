import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { COMPANION_HIDDEN_STORAGE_KEY, getCompanionTestOverrides, isLoopbackHost, readCompanionFeatureConfig, readCompanionHidden, writeCompanionHidden } from '../config'
import type { CompanionConversationTracker } from '../controller'
import type { DecodedCompanionAssets } from '../registry'
import { AcrobatCanvasRenderer } from './AcrobatCanvas'
import { ChatAcrobatEngine } from './acrobat-engine'
import { propImages } from './character-reactions'
import { isAcrobatStageEnabled } from './eligibility'
import { loadAcrobatPropAtlas } from './prop-atlas'
import { bindStageInput } from './stage-interaction'
import { loadStageAssets, stageMetrics, stageReaction } from './stage-runtime'
import { getStageTheme } from './themes'
import type { AcrobatDebugSnapshot } from './types'
import './chat-acrobat.css'

export { isAcrobatStageEnabled } from './eligibility'

export type ChatAcrobatStageProps = {
  assetKey: string
  characterName: string
  composerRef?: React.RefObject<HTMLElement | null>
  headerRef?: React.RefObject<HTMLElement | null>
  quietTyping?: boolean
  quietConversation?: boolean
  hasConversation?: boolean
  readingHistory?: boolean
  keyboardOpen?: boolean
  sentTick?: number
  replyTick?: number
  replyMood?: string
  tracker?: CompanionConversationTracker
  conversationId?: string
  skipEntrance?: boolean
  visible?: boolean
  onTap?: () => void
  onStageActiveChange?: (active: boolean) => void
}

declare global {
  interface Window {
    __FOLIO_ACROBAT_DEBUG__?: {
      getSnapshot: () => AcrobatDebugSnapshot
      step: (seconds: number) => void
      tossSeed: () => void
      flipTray: () => void
      tease: (direct?: boolean) => void
      callToLedge: (ledgeIndex: number, ratio?: number) => void
      spinWindmill: () => void
      toggleLamp: () => void
      nudgeDoll: () => void
    }
  }
}

type PersistedAcrobatPrefs = {
  showToys?: boolean
  traySoft?: boolean
  flowers?: number
}

function prefsStorageKey(themeId: string): string {
  return `folio.acrobat.prefs.${themeId}`
}

function readPersistedPrefs(themeId: string): PersistedAcrobatPrefs {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(prefsStorageKey(themeId))
    if (!raw) return {}
    const parsed = JSON.parse(raw) as PersistedAcrobatPrefs
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function writePersistedPrefs(themeId: string, patch: PersistedAcrobatPrefs): void {
  if (typeof window === 'undefined') return
  try {
    const prev = readPersistedPrefs(themeId)
    window.localStorage.setItem(prefsStorageKey(themeId), JSON.stringify({ ...prev, ...patch }))
  } catch {}
}

export function ChatAcrobatStage(props: ChatAcrobatStageProps) {
  if (props.visible === false || !isAcrobatStageEnabled(props.assetKey)) return null
  // A new identity must never paint the previous actor, even during a late CDN decode.
  return <RoomStage key={props.assetKey + '|' + (props.conversationId ?? '')} {...props} />
}

function RoomStage({
  assetKey, characterName, composerRef, headerRef, tracker, conversationId = '', onTap, onStageActiveChange,
  quietTyping = false, readingHistory = false, quietConversation = false, keyboardOpen = false, hasConversation = false,
  sentTick = 0, replyTick = 0, replyMood, skipEntrance = false,
}: ChatAcrobatStageProps) {
  const theme = useMemo(() => getStageTheme(assetKey, characterName), [assetKey, characterName])
  const config = useMemo(readCompanionFeatureConfig, [])
  const [hidden, setHidden] = useState(readCompanionHidden)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const [assets, setAssets] = useState<DecodedCompanionAssets | null>(null)
  const [shortScreen, setShortScreen] = useState(false)
  const [reduce, setReduce] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [quietTurn, setQuietTurn] = useState(false)
  const [wide, setWide] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [soundOn, setSoundOn] = useState(false)
  const [traySoft, setTraySoft] = useState(() => readPersistedPrefs(theme.id).traySoft ?? true)
  const [flowerCount, setFlowerCount] = useState(() => Math.max(0, readPersistedPrefs(theme.id).flowers ?? 0))
  const [showToys, setShowToys] = useState(() => theme.kind !== 'basic' && (readPersistedPrefs(theme.id).showToys ?? true))
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const propRef = useRef<HTMLImageElement | null>(null)
  const moreRef = useRef<HTMLButtonElement | null>(null)
  const restoreFocus = useRef(false)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const speechRef = useRef<HTMLSpanElement | null>(null)
  const engineRef = useRef<ChatAcrobatEngine | null>(null)
  // Unknown until the first observation. Keep a just-delivered first reply
  // eligible while the room mounts, but don't start the clock until visible.
  const inView = useRef<boolean | null>(null)
  const observedTicks = useRef({ sentTick, replyTick })
  const audioRef = useRef<AudioContext | null>(null)
  const quiet = quietConversation || quietTurn
  const compact = keyboardOpen || shortScreen
  const active = Boolean(host && assets && !hidden && !compact)
  const still = reduce || !config.playgroundEnabled || Boolean(assets?.atlasFailed)
  const latest = useRef({ soundOn, onTap, hasConversation, quiet, readingHistory, quietTyping, skipEntrance })
  latest.current = { soundOn, onTap, hasConversation, quiet, readingHistory, quietTyping, skipEntrance }

  // The WorkChat composer can be portalled outside the scene. The scene header is
  // authoritative. Refuse to render if there's no local room in this page.
  useLayoutEffect(() => {
    const page = headerRef?.current?.closest('[data-acrobat-page]') ?? composerRef?.current?.closest('[data-acrobat-page]')
    if (!page) return
    const sync = () => {
      const room = page.closest('[hidden]') ? null : page.querySelector<HTMLElement>('[data-acrobat-room]')
      if (!room) tracker?.clearPending()
      setHost(room)
    }
    sync()
    const observer = new MutationObserver(sync)
    for (let node: Element | null = page; node; node = node.parentElement) {
      observer.observe(node, { attributes: true, attributeFilter: ['hidden'] })
    }
    return () => observer.disconnect()
  }, [composerRef, headerRef, tracker])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === COMPANION_HIDDEN_STORAGE_KEY || event.key === null) setHidden(readCompanionHidden())
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onReduce = () => setReduce(media.matches)
    const onResize = () => {
      const vv = window.visualViewport
      const height = vv?.scale === 1 ? vv.height : window.innerHeight
      setShortScreen(height < 460 || height < window.innerHeight * 0.76)
    }
    onResize()
    window.addEventListener('storage', onStorage)
    media.addEventListener('change', onReduce)
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('storage', onStorage)
      media.removeEventListener('change', onReduce)
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
      void audioRef.current?.close().catch(() => {})
      audioRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!host || hidden) {
      setAssets(null)
      return
    }
    const controller = new AbortController()
    void loadStageAssets(assetKey, controller.signal).then(
      result => { if (!controller.signal.aborted) setAssets(result) },
      () => { if (!controller.signal.aborted) setAssets(null) },
    )
    return () => controller.abort()
  }, [host, hidden, assetKey])

  const state = compact ? 'compact' : hidden ? 'hidden' : !assets ? undefined : wide ? 'wide' : 'room'
  useLayoutEffect(() => {
    const page = host?.closest<HTMLElement>('[data-acrobat-page]')
    if (!page || !state) return
    page.dataset.acrobatState = state
    return () => { delete page.dataset.acrobatState }
  }, [host, state])
  useEffect(() => {
    onStageActiveChange?.(active)
    return () => onStageActiveChange?.(false)
  }, [active, onStageActiveChange])

  useEffect(() => {
    if (!expanded) return
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !toolbarRef.current?.contains(event.target)) setExpanded(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      setExpanded(false)
      moreRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', dismiss, true)
    document.addEventListener('focusin', dismiss)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', dismiss, true)
      document.removeEventListener('focusin', dismiss)
      document.removeEventListener('keydown', escape, true)
    }
  }, [expanded])

  useEffect(() => {
    if (!active || quiet || readingHistory) setExpanded(false)
    if (restoreFocus.current && (active || hidden)) {
      restoreFocus.current = false
      toolbarRef.current?.querySelector('button')?.focus({ preventScroll: true })
    }
  }, [hidden, active, quiet, readingHistory])

  useLayoutEffect(() => {
    if (!active || !host || !assets) return
    const canvas = canvasRef.current
    const img = assets.atlasImage ?? assets.fallbackImage
    if (!canvas || !img || !canvas.getContext('2d')) return
    const measure = () => ({ width: host.clientWidth, height: host.clientHeight, room: true })

    const playTone = (hz: number, dur: number, toHz: number, vol = 0.045) => {
      if (!latest.current.soundOn || latest.current.quiet || !audioRef.current || audioRef.current.state !== 'running') return
      try {
        const ctx = audioRef.current
        const now = ctx.currentTime
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(hz, now)
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, toHz), now + dur)
        gain.gain.setValueAtTime(vol, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(now)
        osc.stop(now + dur + 0.01)
      } catch {}
    }

    const persisted = readPersistedPrefs(theme.id)
    const engine = new ChatAcrobatEngine({
      viewport: measure(),
      seed: config.playgroundSeed ?? (isLoopbackHost() ? 20261227 : Date.now()),
      reducedMotion: still,
      showToys: theme.kind !== 'basic' && (persisted.showToys ?? true),
      theme,
      callbacks: {
        onSound: playTone,
        onStateChange: () => {
          setTraySoft(engine.tray.soft)
          setFlowerCount(engine.flowers)
          writePersistedPrefs(theme.id, { traySoft: engine.tray.soft, flowers: engine.flowers })
        },
      },
    })
    if (persisted.traySoft === false) engine.tray.soft = false
    if (typeof persisted.flowers === 'number' && persisted.flowers > 0) engine.flowers = persisted.flowers
    if (latest.current.skipEntrance || latest.current.hasConversation || tracker?.hasEntered(conversationId)) {
      engine.actor.text = ''
      engine.actor.until = 0
    }
    engine.setConversationQuiet(latest.current.quiet)
    engine.setQuietTyping(latest.current.readingHistory || latest.current.quietTyping)
    tracker?.markEntered(conversationId)
    engineRef.current = engine
    let alive = true
    const renderer = new AcrobatCanvasRenderer(canvas)
    renderer.setPalette(theme.palette, theme.id)
    const toolbar = toolbarRef.current
    const measureToolbar = () => renderer.setToolbarInset(toolbar && toolbar.clientWidth
      ? host.getBoundingClientRect().right - toolbar.getBoundingClientRect().left + 6 : 0)
    renderer.resize(engine.W, engine.H)
    measureToolbar()
    const { atlas, config: pkg } = assets.pack
    const fw = assets.atlasFailed ? img.naturalWidth : pkg.display.frameWidthPx ?? 256
    const fh = assets.atlasFailed ? img.naturalHeight : pkg.display.frameHeightPx
    renderer.setSpriteSheet({
      image: img,
      frameWidth: fw,
      frameHeight: fh,
      columns: Math.max(1, Math.floor(img.naturalWidth / fw)),
      frameCount: assets.atlasFailed ? 1 : atlas.frames.length,
      baseFacing: pkg.baseFacing,
      fallbackOnly: assets.atlasFailed,
    }, atlas, pkg, getCompanionTestOverrides()?.disabledActions)
    engine.setRollAvailable(renderer.hasRoll)
    engine.setWalkAvailable(renderer.hasWalk)
    if (theme.reaction) renderer.setReaction(theme.reaction, () => propRef.current)
    const metrics = stageMetrics()
    const paint = () => {
      renderer.render(engine)
      // The canvas is decorative to screen readers. Only announce a local
      // interaction when its visible text changes, never the chat transcript.
      const status = speechRef.current
      if (status) {
        const text = engine.T < engine.actor.until ? engine.actor.text : ''
        if (status.textContent !== text) status.textContent = text
      }
      if (metrics) {
        metrics.renderedFrames++
        metrics.actorRedraws++
      }
    }
    paint()
    if (theme.kind !== 'basic') loadAcrobatPropAtlas(theme, atlas => {
      if (!alive) return
      renderer.setPropAtlas(atlas)
      canvas.dataset.acrobatProps = 'ready'
      paint()
    })

    const onResize = () => {
      const next = measure()
      if (next.width < 2 || next.height < 2) return
      engine.resize(next)
      renderer.resize(engine.W, engine.H)
      measureToolbar()
      paint()
    }
    const observer = new ResizeObserver(onResize)
    observer.observe(host)
    if (toolbar) observer.observe(toolbar)
    const removeInput = still ? undefined : bindStageInput(host, canvas, engine, () => latest.current.onTap?.())
    let scrollTimer = 0
    const onScroll = () => {
      toolbar?.setAttribute('data-scrolling', 'true')
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(() => toolbar?.removeAttribute('data-scrolling'), 850)
    }
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })

    if (isLoopbackHost()) {
      window.__FOLIO_ACROBAT_DEBUG__ = {
        getSnapshot: () => engine.getDebugSnapshot(),
        step: seconds => {
          const steps = Math.max(1, Math.ceil(seconds / 0.02))
          const dt = seconds / steps
          for (let i = 0; i < steps; i++) engine.step(dt)
          paint()
        },
        tossSeed: () => engine.tossSeed(),
        flipTray: () => engine.flipTray(),
        tease: direct => engine.tease(direct),
        callToLedge: (ledgeIndex, ratio = 0.5) => {
          const l = engine.ledges[ledgeIndex] ?? engine.ledges[0]
          engine.callToPoint(l.a + (l.b - l.a) * ratio, l.id)
        },
        spinWindmill: () => engine.spinWindmill(-1),
        toggleLamp: () => engine.toggleLamp(),
        nudgeDoll: () => engine.nudgeDoll(),
      }
    }

    let raf: number | undefined
    let lastMs = 0
    inView.current = typeof IntersectionObserver === 'undefined' ? true : null
    const tick = (now: number) => {
      if (!alive) return
      const dt = lastMs ? Math.min(0.055, Math.max(0.001, (now - lastMs) / 1000)) : 1 / 60
      lastMs = now
      const { readingHistory, hasConversation, quietTyping } = latest.current
      renderer.setAmbientOpacity(readingHistory ? 0.44 : quietTyping ? 0.65 : hasConversation ? 0.88 : 1)
      engine.step(dt)
      paint()
      raf = requestAnimationFrame(tick)
    }
    const syncClock = () => {
      const shouldRun = alive && !still && !document.hidden && inView.current === true
      if (shouldRun === (raf !== undefined)) return
      if (shouldRun) {
        raf = requestAnimationFrame(tick)
      } else {
        if (raf !== undefined) cancelAnimationFrame(raf)
        raf = undefined
        lastMs = 0
      }
      if (metrics) {
        metrics.activeClocks += shouldRun ? 1 : -1
        metrics.activeRafs += shouldRun ? 1 : -1
      }
    }
    const visibility = () => {
      if (document.hidden) tracker?.clearPending()
      // Clear both the interaction and the last painted bubble. Otherwise
      // scrolling back can reveal the old pose before the first resumed frame.
      const suspended = document.hidden || inView.current === false
      engine.setConversationQuiet(suspended || latest.current.quiet)
      if (suspended) paint()
      syncClock()
    }
    const intersection = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
      if (!alive) return
      for (const entry of entries) {
        inView.current = entry.isIntersecting
        visibility()
      }
    })
    intersection?.observe(host)
    document.addEventListener('visibilitychange', visibility)
    syncClock()

    return () => {
      alive = false
      syncClock()
      observer.disconnect()
      intersection?.disconnect()
      removeInput?.()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('scroll', onScroll, true)
      window.clearTimeout(scrollTimer)
      toolbar?.removeAttribute('data-scrolling')
      if (isLoopbackHost()) delete window.__FOLIO_ACROBAT_DEBUG__
      engineRef.current = null
    }
  }, [host, active, assets, still, config, theme, tracker, conversationId])

  useLayoutEffect(() => {
    engineRef.current?.setQuietTyping(quietTyping || readingHistory)
    if (quietTyping || readingHistory) setExpanded(false)
  }, [quietTyping, readingHistory])

  useLayoutEffect(() => {
    const previous = observedTicks.current
    observedTicks.current = { sentTick, replyTick }
    if (sentTick > previous.sentTick) {
      setQuietTurn(false)
      // A slow atlas decode can outlive a whole turn. Do not play its
      // unresolved reaction over a subsequent request.
      if (replyTick === previous.replyTick) tracker?.clearPending()
    }
    // A first guest turn may re-key SceneChat. Preserve its verified candidate
    // while the local host attaches, but never replay a turn on tab restore.
    if (hidden || compact || document.hidden || headerRef?.current?.closest('[hidden]')) {
      tracker?.clearPending()
      return
    }
    const engine = engineRef.current
    if (!engine || !assets) return
    // Consume verified turns while offscreen so quiet intent survives the
    // return, without queuing a greeting or response on the stopped clock.
    const offscreen = inView.current === false
    const canReact = !offscreen && !readingHistory
    if (sentTick > previous.sentTick) {
      engine.setConversationQuiet(offscreen || quietConversation)
      if (canReact && !quietConversation) engine.onChatMessageSent()
    }
    // Only consume an exact, current, undelivered speak/reroll event. A stale
    // retry or tab restore must not celebrate the latest historical answer.
    const candidate = tracker?.consumePendingCandidate(conversationId)
    if (candidate && tracker) {
      tracker.markEventSeen(candidate.dedupKey)
      // Reading older messages only suppresses this reaction. It must not
      // persist as a request for silence after returning to the latest reply.
      const intent = stageReaction(candidate, assets, conversationId, quietConversation)
      const silent = intent === 'quiet_companion'
      setQuietTurn(silent)
      engine.setConversationQuiet(offscreen || silent)
      if (canReact && !silent) engine.onChatReplyArrived(candidate.turn.mood, intent)
    } else if (!tracker && replyTick > previous.replyTick && !quietConversation && canReact) {
      engine.onChatReplyArrived(replyMood)
    } else if (sentTick <= previous.sentTick) {
      engine.setConversationQuiet(offscreen || quietConversation || quietTurn)
    }
  }, [host, headerRef, assets, hidden, compact, tracker, conversationId, sentTick, replyTick, replyMood, readingHistory, quietConversation, quietTurn])

  if (!host || !state || compact) return null

  const toggleSound = () => {
    const next = !soundOn
    if (next) {
      const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctor && !audioRef.current) {
        try {
          audioRef.current = new Ctor()
        } catch {}
      }
      void audioRef.current?.resume().catch(() => {})
    }
    setSoundOn(next)
  }

  const toggleHidden = () => {
    setExpanded(false)
    restoreFocus.current = true
    setHidden(!hidden)
    writeCompanionHidden(!hidden)
  }

  const toggleToys = (value: boolean) => {
    setShowToys(value)
    engineRef.current?.setShowToys(value)
    writePersistedPrefs(theme.id, { showToys: value })
  }
  const primary = () => {
    setExpanded(false)
    if (theme.kind === 'imperial') {
      if (!showToys) toggleToys(true)
      engineRef.current?.nudgeDoll()
    } else if (theme.kind === 'apothecary') engineRef.current?.tossSeed()
    else engineRef.current?.tease(false)
  }
  const greet = () => {
    setExpanded(false)
    moreRef.current?.focus({ preventScroll: true })
    engineRef.current?.tease(true)
    onTap?.()
  }
  const playful = !still && !quiet
  return createPortal(
    <>
      {active && playful && theme.reaction && <span ref={speechRef} className="folio-acrobat-speech"
        role="status" aria-live="polite" aria-atomic="true"/>}
      {active && assets && <canvas
        ref={canvasRef}
        className="folio-acrobat-canvas"
        data-acrobat-stage="active"
        data-acrobat-theme={theme.id}
        data-setting={theme.reaction?.setting}
        data-acrobat-sprite={assets.atlasFailed ? 'fallback' : 'ready'}
        data-companion-stage="1"
        data-character={assetKey}
        data-conversation={conversationId}
        data-fallback={assets.atlasFailed ? '1' : '0'}
        data-motion={still ? 'still' : quiet ? 'quiet' : quietTyping || readingHistory ? 'reading' : 'active'}
        aria-hidden="true"
      />}
      <div
        className="folio-acrobat-bar"
        ref={toolbarRef}
        data-expanded={expanded}
        data-reading={readingHistory || quietTyping}
        role="group"
        aria-label={characterName + '互动栏'}
        data-acrobat-hidden={hidden ? '1' : '0'}
      >
        {hidden ? (
          <button type="button" className="folio-acrobat-pill" data-companion-hidden="1" onClick={toggleHidden}>唤出{characterName}</button>
        ) : (
          <>
            {playful && <button type="button" className="folio-acrobat-pill" onClick={primary}>
              {theme.reaction && <img ref={propRef} className="folio-acrobat-icon" alt="" draggable={false}
                width="26" height="26" src={propImages[theme.reaction.prop]}
                onError={event => { event.currentTarget.hidden = true }}/>}
              {theme.reaction?.label ?? (theme.kind === 'imperial' ? '拨玉佩' : theme.kind === 'apothecary' ? '抛药籽' : '打招呼')}
            </button>}
            <button type="button" className="folio-acrobat-pill" onClick={() => { setExpanded(false); setWide(v => !v) }}
              aria-label={wide ? '回到小景' : '展开舞台'} aria-expanded={wide}>
              <span className="folio-acrobat-size">{wide ? '回到小景' : '展开舞台'}</span>
              <svg aria-hidden="true" className="folio-acrobat-scale" width="15" height="15" viewBox="0 0 18 18"
                stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none">
                <path d={wide ? 'M2 7h5V2M11 16v-5h5' : 'M2 7V2h5M11 16h5v-5'}/>
              </svg>
            </button>
            <button ref={moreRef} type="button" className="folio-acrobat-pill folio-acrobat-more"
              aria-label="更多互动" aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>⋯</button>
            <div className="folio-acrobat-extra">
              {playful && theme.reaction && <button type="button" className="folio-acrobat-pill"
                aria-label={'和' + characterName + '打招呼'} onClick={greet}>打招呼</button>}
              {playful && theme.kind !== 'basic' && <>
                <button type="button" className="folio-acrobat-pill" onClick={() => engineRef.current?.tease(false)}>逗{characterName}</button>
                {theme.kind === 'apothecary' && <button type="button" className="folio-acrobat-pill"
                  onClick={() => engineRef.current?.flipTray()} aria-pressed={!traySoft}>
                  {traySoft ? '软垫' : '硬弹'}
                </button>}
                <button type="button" className="folio-acrobat-pill" aria-pressed={showToys} onClick={() => toggleToys(!showToys)}>
                  {theme.toysLabel}
                </button>
                {flowerCount > 0 && theme.kind === 'apothecary' &&
                  <span className="folio-acrobat-flower-badge" aria-label={'已开 ' + flowerCount + ' 朵花'}>✿ {flowerCount}</span>}
              </>}
              {playful && <button type="button" className="folio-acrobat-pill" aria-pressed={soundOn} onClick={toggleSound}
                aria-label={soundOn ? '静音' : '开启声音'}>{soundOn ? '声音已开' : '静音'}</button>}
              <button type="button" className="folio-acrobat-pill" onClick={toggleHidden} aria-label={'隐藏' + characterName}>收起</button>
            </div>
          </>
        )}
      </div>
    </>,
    host,
  )
}

export default ChatAcrobatStage
