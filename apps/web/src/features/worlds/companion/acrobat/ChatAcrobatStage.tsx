import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  COMPANION_HIDDEN_STORAGE_KEY,
  isLoopbackHost,
  readCompanionHidden,
  writeCompanionHidden,
} from '../config'
import { loadAndDecodeCompanionPack } from '../registry'
import { AcrobatCanvasRenderer } from './AcrobatCanvas'
import { ChatAcrobatEngine, type AcrobatViewportHints } from './acrobat-engine'
import { isAcrobatStageEnabled } from './eligibility'
import { loadAcrobatPropAtlas } from './prop-atlas'
import { getAcrobatTheme } from './themes'
import type { AcrobatDebugSnapshot } from './types'
import './chat-acrobat.css'

export { isAcrobatStageEnabled } from './eligibility'

export type ChatAcrobatStageProps = {
  assetKey: string
  characterName: string
  /** Composer dock ref used to align Ground Ledge 0 right along the composer rim. */
  composerRef?: React.RefObject<HTMLElement | null>
  /** Header ref used to align Top Perch Ledge 3 gracefully near the top of the chat. */
  headerRef?: React.RefObject<HTMLElement | null>
  /** True when user is typing in composer or has text selection active. */
  quietTyping?: boolean
  /** True once chat thread contains messages so side shelves/toys soften for comfortable reading. */
  hasConversation?: boolean
  /** True while reader scrolled up into chat history. */
  readingHistory?: boolean
  /** Incremented when user sends a chat turn. */
  sentTick?: number
  /** Latest reply mood to trigger celebratory reactions. */
  replyTick?: number
  replyMood?: string
  /** Inline toolbar portal target (optional). */
  controlsSlot?: React.ReactNode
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

function isInteractiveChatElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest(
      'textarea, input, select, button, a, summary, label, [contenteditable="true"], .folio-acrobat-bar',
    ),
  )
}

function hasActiveTextSelection(): boolean {
  if (typeof document === 'undefined') return false
  const sel = document.getSelection()
  return Boolean(sel && !sel.isCollapsed && sel.toString().trim().length > 0)
}

function readAcrobatSeed(): number {
  if (!isLoopbackHost()) return Math.floor(Date.now() % 1_000_000)
  try {
    const raw = new URLSearchParams(window.location.search).get('companionSeed')
    const n = raw ? Number(raw) : NaN
    if (Number.isFinite(n)) return Math.floor(n)
  } catch {}
  return 20261227
}

export function ChatAcrobatStage({
  assetKey,
  characterName,
  composerRef,
  headerRef,
  quietTyping = false,
  hasConversation = false,
  readingHistory = false,
  sentTick = 0,
  replyTick = 0,
  replyMood,
}: ChatAcrobatStageProps) {
  const theme = getAcrobatTheme(assetKey)
  const enabled = Boolean(theme) && isAcrobatStageEnabled(assetKey)
  const themeId = theme?.id ?? 'default'

  const [hidden, setHidden] = useState(() => readCompanionHidden())
  const [soundOn, setSoundOn] = useState(false)
  const [traySoft, setTraySoft] = useState(() => readPersistedPrefs(themeId).traySoft ?? true)
  const [flowerCount, setFlowerCount] = useState(() => Math.max(0, readPersistedPrefs(themeId).flowers ?? 0))
  const [showToys, setShowToys] = useState(() => readPersistedPrefs(themeId).showToys ?? true)
  const [host, setHost] = useState<HTMLElement | null>(null)
  const room = host?.hasAttribute('data-acrobat-room') ?? false
  const [expanded, setExpanded] = useState(false)
  const toolbarRef = useRef<HTMLDivElement | null>(null)
  const moreRef = useRef<HTMLButtonElement | null>(null)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<ChatAcrobatEngine | null>(null)
  const observedTicks = useRef({ sentTick, replyTick })
  const audioRef = useRef<AudioContext | null>(null)
  const soundOnRef = useRef(soundOn)
  soundOnRef.current = soundOn

  // Reading & interaction refs for smooth ambient fade in long multi-turn chats
  const hasConversationRef = useRef(hasConversation)
  hasConversationRef.current = hasConversation
  const readingHistoryRef = useRef(readingHistory)
  readingHistoryRef.current = readingHistory
  const lastScrollMsRef = useRef(0)
  const lastInteractMsRef = useRef(0)

  useEffect(() => {
    const owner = composerRef?.current ?? headerRef?.current
    const page = owner?.closest('[data-acrobat-page]')
    const syncHost = () => {
      if (owner?.closest('[hidden]')) {
        setHost(null)
        return
      }
      setHost(page ? page.querySelector<HTMLElement>('[data-acrobat-room]') : document.body)
    }
    syncHost()
    const observer = new MutationObserver(syncHost)
    if (page) observer.observe(page, { attributes: true, attributeFilter: ['hidden'] })
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === COMPANION_HIDDEN_STORAGE_KEY) setHidden(readCompanionHidden())
    }
    window.addEventListener('storage', onStorage)
    return () => {
      observer.disconnect()
      window.removeEventListener('storage', onStorage)
      void audioRef.current?.close().catch(() => {})
      audioRef.current = null
    }
  }, [composerRef, headerRef])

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
    if (hidden || !host) setExpanded(false)
  }, [hidden, host])

  // Measure live DOM ledges using visualViewport so Safari address bar & soft keyboards stay aligned!
  function measureViewport(): AcrobatViewportHints {
    if (host && room) return { width: host.clientWidth, height: host.clientHeight, room: true }
    const vv = window.visualViewport
    const w = vv ? Math.round(vv.width) : window.innerWidth
    const h = vv ? Math.round(vv.height) : window.innerHeight
    const compRect = composerRef?.current?.getBoundingClientRect()
    const headRect = headerRef?.current?.getBoundingClientRect()
    const composerTopY =
      compRect && compRect.height > 20 && compRect.top >= 180 && compRect.top <= h - 24
        ? compRect.top - 4
        : h * 0.84
    const headerTopY =
      headRect && headRect.top >= 54 && headRect.top <= Math.min(h * 0.45, composerTopY - 140)
        ? headRect.top
        : Math.max(68, h * 0.13)
    return { width: w, height: h, composerTopY, headerTopY }
  }

  useEffect(() => {
    if (!host || !enabled || hidden || !theme) return
    const canvas = canvasRef.current
    if (!canvas) return

    const reducedMotion =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
        : false

    const playTone = (hz: number, dur: number, toHz: number, vol = 0.045) => {
      if (!soundOnRef.current || !audioRef.current || audioRef.current.state !== 'running') return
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
      viewport: measureViewport(),
      seed: readAcrobatSeed(),
      reducedMotion,
      showToys: persisted.showToys ?? showToys,
      theme,
      callbacks: {
        onSound: playTone,
        onStateChange: () => {
          setTraySoft(engine.tray.soft)
          setFlowerCount(engine.flowers)
          writePersistedPrefs(theme.id, {
            traySoft: engine.tray.soft,
            flowers: engine.flowers,
          })
        },
      },
    })
    if (persisted.traySoft === false) engine.tray.soft = false
    if (typeof persisted.flowers === 'number' && persisted.flowers > 0) engine.flowers = persisted.flowers

    let alive = true
    const renderer = new AcrobatCanvasRenderer(canvas)
    renderer.setPalette(theme.palette, theme.id)
    renderer.resize(engine.W, engine.H)
    loadAcrobatPropAtlas(theme, atlas => {
      if (!alive) return
      renderer.setPropAtlas(atlas)
      canvas.dataset.acrobatProps = 'ready'
      renderer.render(engine)
    })
    engineRef.current = engine

    // Load Folio's approved character sprite pack lazily
    const abort = new AbortController()
    void loadAndDecodeCompanionPack(assetKey, abort.signal)
      .then(decoded => {
        if (!alive) return
        const img = decoded.atlasImage ?? decoded.fallbackImage
        if (!img) return
        const isFallback = !decoded.atlasImage
        const fw = decoded.pack.config.display.frameWidthPx ?? 256
        const fh = decoded.pack.config.display.frameHeightPx ?? 256
        renderer.setSpriteSheet({
          image: img,
          frameWidth: isFallback ? img.naturalWidth : fw,
          frameHeight: isFallback ? img.naturalHeight : fh,
          columns: isFallback ? 1 : Math.max(1, Math.floor(img.naturalWidth / fw)),
          frameCount: isFallback ? 1 : decoded.pack.atlas.frames.length,
          baseFacing: decoded.pack.config.baseFacing,
          fallbackOnly: isFallback,
        })
        canvas.dataset.acrobatSprite = isFallback ? 'fallback' : 'ready'
        renderer.render(engine)
      })
      .catch(() => {})

    // Pointer pass-through handler: ONLY intercepts hits on Maomao/toys outside interactive chat controls!
    let activePointerId: number | null = null
    let dragHist: Array<[number, number, number]> = []

    const point = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
    }

    const onPointerDown = (ev: PointerEvent) => {
      if (room && (!(ev.target instanceof Node) || !host.contains(ev.target))) return
      if (ev.button !== 0 && ev.pointerType === 'mouse') return
      if (activePointerId !== null) return
      if (isInteractiveChatElement(ev.target) || hasActiveTextSelection()) return
      const { x, y } = point(ev)
      const hit = engine.pointerDown(x, y)
      if (!hit) return
      lastInteractMsRef.current = performance.now()
      if (engine.grip && (hit.kind === 'seed' || hit.kind === 'tray')) {
        activePointerId = ev.pointerId
        dragHist = [[ev.clientX, ev.clientY, ev.timeStamp]]
        ev.preventDefault()
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (activePointerId === null || ev.pointerId !== activePointerId) return
      dragHist.push([ev.clientX, ev.clientY, ev.timeStamp])
      while (dragHist.length > 2 && ev.timeStamp - dragHist[0][2] > 90) dragHist.shift()
      const { x, y } = point(ev)
      engine.pointerMove(x, y)
      ev.preventDefault()
    }

    // Touch scroll guard for mobile Safari & WeChat WebView: only block vertical scroll while actively dragging seed/tray
    const onTouchMove = (ev: TouchEvent) => {
      if (activePointerId !== null) ev.preventDefault()
    }

    const finishDrag = (ev: PointerEvent, cancel: boolean) => {
      if (activePointerId === null || ev.pointerId !== activePointerId) return
      activePointerId = null
      let vx = 0
      let vy = 0
      if (!cancel && dragHist.length >= 2) {
        const first = dragHist[0]
        const last = dragHist[dragHist.length - 1]
        const dt = Math.max(24, ev.timeStamp - first[2])
        const scale = ev.timeStamp - last[2] > 75 ? 0 : 850 / dt
        vx = (last[0] - first[0]) * scale
        vy = (last[1] - first[1]) * scale
      }
      dragHist = []
      engine.pointerUp(vx, vy, cancel)
    }

    const onPointerUp = (ev: PointerEvent) => finishDrag(ev, false)
    const onPointerCancel = (ev: PointerEvent) => finishDrag(ev, true)

    const onResize = () => {
      const next = measureViewport()
      if (next.width < 2 || next.height < 2) return
      engine.resize(next)
      renderer.resize(engine.W, engine.H)
    }

    let scrollTimer = 0
    const toolbar = toolbarRef.current
    const onScroll = () => {
      lastScrollMsRef.current = performance.now()
      toolbar?.setAttribute('data-scrolling', 'true')
      window.clearTimeout(scrollTimer)
      scrollTimer = window.setTimeout(() => toolbar?.removeAttribute('data-scrolling'), 850)
      if (room) return
      const next = measureViewport()
      if (Math.abs(next.composerTopY! - engine.ledges[0].y) > 4) {
        engine.resize(next)
      }
    }

    const resizeTarget = room ? host : composerRef?.current
    const ro = typeof ResizeObserver !== 'undefined' && resizeTarget ? new ResizeObserver(onResize) : null
    if (ro && resizeTarget) ro.observe(resizeTarget)

    window.addEventListener('pointerdown', onPointerDown, { passive: false })
    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, { passive: true, capture: true })
    window.visualViewport?.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('scroll', onScroll)

    if (isLoopbackHost()) {
      window.__FOLIO_ACROBAT_DEBUG__ = {
        getSnapshot: () => engine.getDebugSnapshot(),
        step: seconds => {
          const steps = Math.max(1, Math.ceil(seconds / 0.02))
          const dt = seconds / steps
          for (let i = 0; i < steps; i++) engine.step(dt)
          renderer.render(engine)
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

    let rafId = 0
    let lastMs = 0
    const tick = (now: number) => {
      if (!alive) return
      if (!document.hidden) {
        const dt = lastMs ? Math.min(0.055, Math.max(0.001, (now - lastMs) / 1000)) : 1 / 60
        lastMs = now
        // Soften side shelves & toys gracefully while scrolling or reading multi-turn messages,
        // snapping back to crisp 1.0 whenever user interacts directly with toys or in fresh empty state!
        const scrollingNow = now - lastScrollMsRef.current < 1600
        const interactedRecently = now - lastInteractMsRef.current < 4500
        const targetAmbient = room || interactedRecently
          ? 1
          : scrollingNow || readingHistoryRef.current
            ? 0.44
            : hasConversationRef.current
              ? 0.66
              : 1
        renderer.setAmbientOpacity(targetAmbient)
        engine.step(dt)
        renderer.render(engine)
      } else {
        lastMs = 0
      }
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    return () => {
      alive = false
      abort.abort()
      cancelAnimationFrame(rafId)
      ro?.disconnect()
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll, true)
      window.clearTimeout(scrollTimer)
      toolbar?.removeAttribute('data-scrolling')
      window.visualViewport?.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('scroll', onScroll)
      if (isLoopbackHost() && window.__FOLIO_ACROBAT_DEBUG__) {
        delete window.__FOLIO_ACROBAT_DEBUG__
      }
      engineRef.current = null
    }
  }, [host, enabled, hidden, assetKey])

  // Sync typing yield & toys toggle dynamically
  useEffect(() => {
    engineRef.current?.setQuietTyping(quietTyping || readingHistory)
  }, [quietTyping, readingHistory, host, hidden, assetKey])

  useEffect(() => {
    engineRef.current?.setShowToys(showToys)
    if (theme) writePersistedPrefs(theme.id, { showToys })
  }, [showToys, theme])

  // Resume and tab switches can mount with nonzero counters. Only react to
  // fresh increments, after the portal and its local engine have mounted.
  useEffect(() => {
    const previous = observedTicks.current
    const engine = engineRef.current
    if (engine && sentTick > previous.sentTick) engine.onChatMessageSent()
    if (engine && replyTick > previous.replyTick) engine.onChatReplyArrived(replyMood)
    if (host || hidden) observedTicks.current = { sentTick, replyTick }
  }, [host, hidden, sentTick, replyTick, replyMood])

  if (!host || !enabled || !theme) return null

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
    const next = !hidden
    setExpanded(false)
    setHidden(next)
    writeCompanionHidden(next)
  }

  return createPortal(
    <>
      {!hidden && (
        <canvas
          ref={canvasRef}
          className="folio-acrobat-canvas"
          data-acrobat-stage="active"
          data-acrobat-theme={theme.id}
          aria-hidden="true"
        />
      )}
      <div
        className="folio-acrobat-bar"
        ref={toolbarRef}
        data-expanded={expanded}
        data-reading={readingHistory}
        role="toolbar"
        aria-label={`${characterName}互动栏`}
        data-acrobat-hidden={hidden ? '1' : '0'}
      >
        {hidden ? (
          <button type="button" className="folio-acrobat-pill" onClick={toggleHidden}>
            唤出{characterName}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="folio-acrobat-pill"
              onClick={() => {
                lastInteractMsRef.current = performance.now()
                engineRef.current?.tossSeed()
              }}
              title={theme.characterSlug === 'maomao' ? '抛起药籽，试试接在软垫上' : '抛起月华珠'}
            >
              {theme.characterSlug === 'maomao' ? '抛药籽' : '抛种子'}
            </button>
            <button
              type="button"
              className="folio-acrobat-pill"
              onClick={() => {
                lastInteractMsRef.current = performance.now()
                engineRef.current?.tease(false)
              }}
              title={`轻逗${characterName}，连点可看翻滚`}
            >
              逗{characterName}
            </button>
            <button
              ref={moreRef}
              type="button"
              className="folio-acrobat-pill folio-acrobat-more"
              aria-label="更多互动"
              aria-expanded={expanded}
              onClick={() => setExpanded(v => !v)}
            >⋯</button>
            <div className="folio-acrobat-extra">
              <button
                type="button"
                className="folio-acrobat-pill"
                onClick={() => {
                  lastInteractMsRef.current = performance.now()
                  engineRef.current?.flipTray()
                }}
                aria-pressed={!traySoft}
                title="切换绿软垫（接花）或红硬面（高弹）"
              >
                {traySoft ? '软垫' : '硬弹'}
              </button>
              <button
                type="button"
                className="folio-acrobat-pill"
                aria-pressed={showToys}
                onClick={() => {
                  lastInteractMsRef.current = performance.now()
                  setShowToys(v => !v)
                }}
                title="显示或收起两侧药架与小物"
              >
                {showToys ? theme.toysLabel : '仅种子'}
              </button>
              {flowerCount > 0 && (
                <span className="folio-acrobat-flower-badge" aria-label={`已开 ${flowerCount} 朵花`}>
                  ✿ {flowerCount}
                </span>
              )}
              <button
                type="button"
                className="folio-acrobat-pill folio-acrobat-pill-quiet"
                aria-pressed={soundOn}
                onClick={toggleSound}
                aria-label={soundOn ? '静音' : '开启声音'}
              >
                {soundOn ? '声开' : '静音'}
              </button>
              <button
                type="button"
                className="folio-acrobat-pill folio-acrobat-pill-quiet"
                onClick={toggleHidden}
                aria-label={`隐藏${characterName}`}
              >
                收起
              </button>
            </div>
          </>
        )}
      </div>
    </>,
    host,
  )
}

export default ChatAcrobatStage
