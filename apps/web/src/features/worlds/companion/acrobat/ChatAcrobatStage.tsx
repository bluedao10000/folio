import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  COMPANION_HIDDEN_STORAGE_KEY,
  isLoopbackHost,
  readCompanionFeatureConfig,
  readCompanionHidden,
  writeCompanionHidden,
} from '../config'
import { loadAndDecodeCompanionPack } from '../registry'
import { AcrobatCanvasRenderer } from './AcrobatCanvas'
import { ChatAcrobatEngine, type AcrobatViewportHints } from './acrobat-engine'
import { getAcrobatPropAtlas } from './prop-atlas'
import type { AcrobatDebugSnapshot } from './types'
import './chat-acrobat.css'

export type ChatAcrobatStageProps = {
  assetKey: string
  characterName: string
  /** Composer dock ref used to align Ground Ledge 0 right along the composer rim! */
  composerRef?: React.RefObject<HTMLElement | null>
  /** Header ref used to align Top Perch Ledge 3 gracefully near the top of the chat! */
  headerRef?: React.RefObject<HTMLElement | null>
  /** True when user is typing in composer or has text selection active. */
  quietTyping?: boolean
  /** Incremented when user sends a chat turn. */
  sentTick?: number
  /** Latest reply mood to trigger celebratory reactions. */
  replyTick?: number
  replyMood?: string
  /** Inline toolbar portal target (optional); if omitted, renders a compact floating pill bar at bottom-right. */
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

export function isAcrobatStageEnabled(assetKey: string): boolean {
  if (assetKey !== 'apothecary-diaries-s3-2026/maomao') return false
  const cfg = readCompanionFeatureConfig()
  if (!cfg.enabled || !cfg.allowlist.includes(assetKey)) return false
  if (cfg.source === 'test-override' || cfg.playgroundScene !== null) return false
  if (typeof window !== 'undefined' && isLoopbackHost()) {
    try {
      const params = new URLSearchParams(window.location.search)
      const q = params.get('acrobat')
      if (q === '0' || q === 'false') return false
      if (params.has('companionScene') || params.get('companionPlayground') === '0') return false
    } catch {}
  }
  return true
}

export function ChatAcrobatStage({
  assetKey,
  characterName,
  composerRef,
  headerRef,
  quietTyping = false,
  sentTick = 0,
  replyTick = 0,
  replyMood,
}: ChatAcrobatStageProps) {
  const enabled = isAcrobatStageEnabled(assetKey)
  const [hidden, setHidden] = useState(() => readCompanionHidden())
  const [soundOn, setSoundOn] = useState(false)
  const [traySoft, setTraySoft] = useState(true)
  const [flowerCount, setFlowerCount] = useState(0)
  const [showToys, setShowToys] = useState(true)
  const [mounted, setMounted] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<ChatAcrobatEngine | null>(null)
  const rendererRef = useRef<AcrobatCanvasRenderer | null>(null)
  const audioRef = useRef<AudioContext | null>(null)
  const soundOnRef = useRef(soundOn)
  soundOnRef.current = soundOn

  useEffect(() => {
    setMounted(true)
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === COMPANION_HIDDEN_STORAGE_KEY) setHidden(readCompanionHidden())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  // Measure live DOM ledges (composer border rim + chat card roof) so Maomao literally runs & leaps over the real chat UI!
  function measureViewport(): AcrobatViewportHints {
    const w = window.innerWidth
    const h = window.innerHeight
    const compRect = composerRef?.current?.getBoundingClientRect()
    const headRect = headerRef?.current?.getBoundingClientRect()
    const composerTopY =
      compRect && compRect.height > 20 && compRect.top >= 220 && compRect.top <= h - 36
        ? compRect.top - 4
        : h * 0.84
    const headerTopY =
      headRect && headRect.top >= 54 && headRect.top <= Math.min(h * 0.45, composerTopY - 140)
        ? headRect.top
        : Math.max(68, h * 0.13)
    return { width: w, height: h, composerTopY, headerTopY }
  }

  useEffect(() => {
    if (!mounted || !enabled || hidden) return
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

    const engine = new ChatAcrobatEngine({
      viewport: measureViewport(),
      seed: readAcrobatSeed(),
      reducedMotion,
      showToys,
      callbacks: {
        onSound: playTone,
        onStateChange: () => {
          setTraySoft(engine.tray.soft)
          setFlowerCount(engine.flowers)
        },
      },
    })
    let alive = true
    const renderer = new AcrobatCanvasRenderer(canvas)
    renderer.resize(engine.W, engine.H)
    const propAtlas = getAcrobatPropAtlas(() => {
      if (alive) renderer.render(engine)
    })
    renderer.setPropAtlas(propAtlas)
    engineRef.current = engine
    rendererRef.current = renderer

    // Load Folio's approved 24-frame Maomao pack (NEVER prototype base64 sprites!)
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
      })
      .catch(() => {})

    // Pointer pass-through handler: ONLY intercepts hits on Maomao/toys outside interactive chat controls!
    let activePointerId: number | null = null
    let dragHist: Array<[number, number, number]> = []

    const onPointerDown = (ev: PointerEvent) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return
      if (activePointerId !== null) return
      if (isInteractiveChatElement(ev.target) || hasActiveTextSelection()) return
      const hit = engine.pointerDown(ev.clientX, ev.clientY)
      if (!hit) return
      if (hit.kind === 'seed' || hit.kind === 'tray') {
        activePointerId = ev.pointerId
        dragHist = [[ev.clientX, ev.clientY, ev.timeStamp]]
        ev.preventDefault()
      }
    }

    const onPointerMove = (ev: PointerEvent) => {
      if (activePointerId === null || ev.pointerId !== activePointerId) return
      dragHist.push([ev.clientX, ev.clientY, ev.timeStamp])
      while (dragHist.length > 2 && ev.timeStamp - dragHist[0][2] > 90) dragHist.shift()
      engine.pointerMove(ev.clientX, ev.clientY)
      ev.preventDefault()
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
      engine.resize(next)
      renderer.resize(engine.W, engine.H)
    }
    // Keep ground ledge aligned if page scrolls slightly on character page!
    const onScroll = () => {
      const next = measureViewport()
      if (Math.abs(next.composerTopY! - engine.ledges[0].y) > 4) {
        engine.resize(next)
      }
    }

    window.addEventListener('pointerdown', onPointerDown, { passive: false })
    window.addEventListener('pointermove', onPointerMove, { passive: false })
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('resize', onResize)
    window.addEventListener('scroll', onScroll, { passive: true })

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
      window.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('scroll', onScroll)
      if (isLoopbackHost() && window.__FOLIO_ACROBAT_DEBUG__) {
        delete window.__FOLIO_ACROBAT_DEBUG__
      }
      engineRef.current = null
      rendererRef.current = null
    }
  }, [mounted, enabled, hidden, assetKey])

  // Sync typing yield & toys toggle dynamically
  useEffect(() => {
    engineRef.current?.setQuietTyping(quietTyping)
  }, [quietTyping])

  useEffect(() => {
    engineRef.current?.setShowToys(showToys)
  }, [showToys])

  // React to live chat turns right on the chat page!
  useEffect(() => {
    if (sentTick > 0) engineRef.current?.onChatMessageSent()
  }, [sentTick])

  useEffect(() => {
    if (replyTick > 0) engineRef.current?.onChatReplyArrived(replyMood)
  }, [replyTick, replyMood])

  if (!mounted || !enabled || typeof document === 'undefined') return null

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
          aria-hidden="true"
        />
      )}
      <div
        className="folio-acrobat-bar"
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
              onClick={() => engineRef.current?.tossSeed()}
              title="抛起金色种子让猫猫满屏追跳"
            >
              抛种子
            </button>
            <button
              type="button"
              className="folio-acrobat-pill"
              onClick={() => engineRef.current?.flipTray()}
              aria-pressed={!traySoft}
              title="切换绿软垫（接花）或红硬面（高弹）"
            >
              {traySoft ? '软垫' : '硬弹'}
            </button>
            <button
              type="button"
              className="folio-acrobat-pill"
              onClick={() => engineRef.current?.tease(false)}
              title="轻逗猫猫，连点可看翻滚"
            >
              逗猫猫
            </button>
            <button
              type="button"
              className="folio-acrobat-pill"
              aria-pressed={showToys}
              onClick={() => setShowToys(v => !v)}
              title="显示或收起架上的萤灯、草偶与纸风车"
            >
              {showToys ? '药房小物' : '仅种子'}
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
          </>
        )}
      </div>
    </>,
    document.body,
  )
}
