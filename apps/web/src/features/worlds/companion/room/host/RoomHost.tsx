import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isLoopbackHost } from '../../config'
import { loadAndDecodeCompanionPack } from '../../registry'
import { APOTHECARY_SURFACE_LIST, createShadowScenarioSnapshot } from '../content/apothecary'
import { RoomStageController, type StageUiState } from '../renderer/RoomStageController'
import {
  describeRoomThing,
  type RoomDebugSnapshot,
  type RoomSnapshot,
  type RoomSurfaceId,
} from '../types'
import { commitRoomSnapshot, loadRoomSnapshot, resetRoomSnapshot } from './RoomStore'
import './room.css'

export type RoomHostProps = {
  open: boolean
  assetKey: string
  characterName: string
  readerScope: string
  focusThingId?: string | null
  onClose: () => void
}

declare global {
  interface Window {
    __FOLIO_ROOM_DEBUG__?: {
      getDebugSnapshot: () => RoomDebugSnapshot
      getSnapshot: () => RoomSnapshot
      step: (seconds: number) => void
      interactThing: (instanceId: string) => boolean
      moveThing: (instanceId: string, surfaceId: RoomSurfaceId, u?: number) => boolean
      grabThing: (instanceId: string) => boolean
      dragThing: (x: number, y: number) => void
      dropThing: (x: number, y: number) => void
      toggleLock: (instanceId: string) => boolean
      startCraft: (want?: 'lamp' | 'doll' | 'windmill') => boolean
      passCraftBit: (kind: 'lamp' | 'doll' | 'windmill') => boolean
      finishCraft: () => string | null
      triggerWalkRevisit: () => void
      setCurtainOpen: (side: 'left' | 'right', open: number) => void
    }
  }
}

function readLoopbackRoomParams(): { seed?: number; preset?: string; forceStorageFail?: boolean } {
  if (!isLoopbackHost()) return {}
  try {
    const params = new URLSearchParams(window.location.search)
    const rawSeed = params.get('roomSeed')
    const parsedSeed = rawSeed && rawSeed.trim() !== '' ? Number(rawSeed) : NaN
    return {
      seed: Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : undefined,
      preset: params.get('roomPreset')?.trim() || undefined,
      forceStorageFail: params.get('roomStorageFail') === '1',
    }
  } catch {
    return {}
  }
}

export function RoomHost({
  open,
  assetKey,
  characterName,
  readerScope,
  focusThingId,
  onClose,
}: RoomHostProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const controllerRef = useRef<RoomStageController | null>(null)
  const returnButtonRef = useRef<HTMLButtonElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const [ready, setReady] = useState(false)
  const [memoryOnly, setMemoryOnly] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  const [ui, setUi] = useState<StageUiState>({
    selectedThing: null,
    linkingFromId: null,
    hasLinkOnSelected: false,
    craftActive: false,
    soundEnabled: false,
    reducedMotion: false,
    things: [],
    toast: '',
  })

  // Remember focus before opening & restore cleanly upon close
  useEffect(() => {
    if (!open) return
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const frame = requestAnimationFrame(() => returnButtonRef.current?.focus())
    return () => {
      cancelAnimationFrame(frame)
      document.body.style.overflow = prevOverflow
      previousFocusRef.current?.focus?.()
    }
  }, [open])

  // Escape key closes room safely
  useEffect(() => {
    if (!open) return
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        if (confirmReset) {
          setConfirmReset(false)
        } else if (menuOpen) {
          setMenuOpen(false)
        } else {
          handleClose()
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, confirmReset, menuOpen])

  // Mount & boot room simulation strictly while open
  useEffect(() => {
    if (!open) return
    let cancelled = false
    const canvas = canvasRef.current
    if (!canvas) return

    const loopback = readLoopbackRoomParams()
    const abort = new AbortController()

    async function boot() {
      const loaded = await loadRoomSnapshot(readerScope, assetKey, {
        forceStorageFail: loopback.forceStorageFail,
      })
      if (cancelled || !canvasRef.current) return
      setMemoryOnly(loaded.memoryOnly)

      const initialSnapshot =
        loopback.preset === 'shadow'
          ? createShadowScenarioSnapshot(assetKey)
          : loaded.snapshot

      // Load approved Folio Maomao pack (NEVER prototype base64 art!)
      let decodedSprite: {
        image: HTMLImageElement
        frameWidth: number
        frameHeight: number
        columns: number
        frameCount: number
        baseFacing: 'left' | 'right'
        fallbackOnly?: boolean
      } | null = null
      try {
        const decoded = await loadAndDecodeCompanionPack(assetKey, abort.signal)
        const img = decoded.atlasImage ?? decoded.fallbackImage
        if (img) {
          const isFallback = !decoded.atlasImage
          const fw = decoded.pack.config.display.frameWidthPx ?? 256
          const fh = decoded.pack.config.display.frameHeightPx ?? 256
          const cols = isFallback ? 1 : Math.max(1, Math.floor(img.naturalWidth / fw))
          decodedSprite = {
            image: img,
            frameWidth: isFallback ? img.naturalWidth : fw,
            frameHeight: isFallback ? img.naturalHeight : fh,
            columns: cols,
            frameCount: isFallback ? 1 : decoded.pack.atlas.frames.length,
            baseFacing: decoded.pack.config.baseFacing,
            fallbackOnly: isFallback,
          }
        }
      } catch {
        /* Fallback silhouette renders cleanly */
      }
      if (cancelled || !canvasRef.current) return

      const controller = new RoomStageController({
        canvas: canvasRef.current,
        assetKey,
        snapshot: initialSnapshot,
        seed: loopback.seed,
        reducedMotion,
        soundEnabled: false,
        onUiChange: nextUi => {
          if (!cancelled) setUi(nextUi)
        },
        onCommit: payload => {
          void commitRoomSnapshot(readerScope, assetKey, payload, {
            forceStorageFail: loopback.forceStorageFail,
          }).then(ack => {
            if (cancelled) return
            if (!ack.ok && ack.conflict) {
              controller.replaceSnapshot(ack.snapshot)
            } else if (!ack.ok && ack.memoryOnly) {
              setMemoryOnly(true)
            }
          })
        },
      })
      if (decodedSprite) controller.setSpriteSheet(decodedSprite)

      controllerRef.current = controller
      controller.processRevisit()
      if (focusThingId) {
        controller.focusThing(focusThingId)
      }
      setReady(true)

      if (isLoopbackHost()) {
        window.__FOLIO_ROOM_DEBUG__ = {
          getDebugSnapshot: () => controller.getDebugSnapshot(),
          getSnapshot: () => controller.engine.getSnapshot(),
          step: seconds => {
            const steps = Math.max(1, Math.ceil(seconds / 0.02))
            const dt = seconds / steps
            for (let i = 0; i < steps; i++) controller.engine.step(dt)
          },
          interactThing: id => controller.engine.interactThing(id),
          moveThing: (id, surfaceId, u = 0.5) => controller.engine.placeThingOnSurface(id, surfaceId, u),
          grabThing: id => controller.engine.grabThing(id),
          dragThing: (x, y) => controller.engine.dragThing(x, y),
          dropThing: (x, y) => {
            controller.engine.dropThing(x, y)
          },
          toggleLock: id => controller.engine.toggleLock(id),
          startCraft: want => controller.engine.startCraft(want),
          passCraftBit: kind => controller.engine.passCraftBit(kind),
          finishCraft: () => controller.engine.finishCraft()?.instanceId ?? null,
          triggerWalkRevisit: () => controller.triggerWalkRevisit(),
          setCurtainOpen: (side, val) => controller.engine.setCurtainOpen(side, val),
        }
      }
    }

    void boot()

    const onVisibility = () => {
      if (document.hidden) {
        controllerRef.current?.markLeaving()
        controllerRef.current?.pause()
      } else {
        controllerRef.current?.resume()
        controllerRef.current?.processRevisit()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      cancelled = true
      abort.abort()
      document.removeEventListener('visibilitychange', onVisibility)
      if (isLoopbackHost() && window.__FOLIO_ROOM_DEBUG__) {
        delete window.__FOLIO_ROOM_DEBUG__
      }
      if (controllerRef.current) {
        controllerRef.current.markLeaving()
        controllerRef.current.destroy()
        controllerRef.current = null
      }
      setReady(false)
    }
  }, [open, readerScope, assetKey])

  // Sync reduced motion updates dynamically
  useEffect(() => {
    controllerRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  function handleClose() {
    controllerRef.current?.markLeaving()
    onClose()
  }

  async function handleResetRoom() {
    const fresh = await resetRoomSnapshot(readerScope, assetKey)
    controllerRef.current?.replaceSnapshot(fresh)
    setConfirmReset(false)
    setMenuOpen(false)
  }

  if (!open || typeof document === 'undefined') return null

  const selected = ui.selectedThing
  const actionVerb =
    selected?.kind === 'lamp'
      ? selected.lit
        ? '熄灯'
        : '点灯'
      : selected?.kind === 'windmill'
        ? '拨动风车'
        : '轻碰草偶'

  return createPortal(
    <div
      className="folio-room-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${characterName}的药房`}
      data-folio-room="open"
      data-room-ready={ready ? '1' : '0'}
    >
      <div className="folio-room-shell">
        <header className="folio-room-topbar">
          <button
            ref={returnButtonRef}
            type="button"
            className="folio-room-btn folio-room-btn-return"
            onClick={handleClose}
          >
            <span aria-hidden="true">‹</span> 返回对话
          </button>

          <div className="folio-room-title">
            <span>{characterName}的药房</span>
            {memoryOnly && <span className="folio-room-mem-badge" role="status">仅本次生效</span>}
          </div>

          <div className="folio-room-actions">
            <button
              type="button"
              className="folio-room-btn"
              onClick={() => controllerRef.current?.startCraft()}
              aria-pressed={ui.craftActive}
            >
              {ui.craftActive ? '拆开竹垫' : '铺竹垫'}
            </button>
            <button
              type="button"
              className="folio-room-btn"
              onClick={() => controllerRef.current?.triggerWalkRevisit()}
              title="模拟出门走一圈后回到药房"
            >
              出门走一圈
            </button>
            <button
              type="button"
              className="folio-room-btn folio-room-btn-icon"
              aria-pressed={ui.soundEnabled}
              aria-label={ui.soundEnabled ? '关闭声音' : '开启声音'}
              onClick={() => controllerRef.current?.setSoundEnabled(!ui.soundEnabled)}
            >
              {ui.soundEnabled ? '声开' : '静音'}
            </button>
            <div className="folio-room-more-wrap">
              <button
                type="button"
                className="folio-room-btn folio-room-btn-icon"
                aria-label="药房更多选项"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(v => !v)}
              >
                ⋯
              </button>
              {menuOpen && (
                <div className="folio-room-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setReducedMotion(v => !v)
                      setMenuOpen(false)
                    }}
                  >
                    {reducedMotion ? '恢复动效' : '减弱动效'}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="folio-room-menu-danger"
                    onClick={() => {
                      setConfirmReset(true)
                      setMenuOpen(false)
                    }}
                  >
                    清空这间药房
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="folio-room-stage-wrap">
          <canvas
            ref={canvasRef}
            className="folio-room-canvas"
            aria-label={`${characterName}的药房互动画布：可点按物件互动、拖动物件摆放到木架或窗钩、拉开帘子观察影子`}
          />

          {ui.toast && (
            <div className="folio-room-toast" role="status" aria-live="polite">
              {ui.toast}
            </div>
          )}

          {/* Subtle contextual controls ONLY when an object is selected — zero inventory / bag UI */}
          {selected && (
            <div className="folio-room-itembar" role="region" aria-label="当前选中物件操作">
              <span className="folio-room-item-label">{describeRoomThing(selected)}</span>
              <button
                type="button"
                className="folio-room-chip"
                onClick={() => controllerRef.current?.interactSelected()}
              >
                {actionVerb}
              </button>
              <button
                type="button"
                className="folio-room-chip"
                aria-pressed={selected.locked}
                onClick={() => controllerRef.current?.toggleSelectedLock()}
              >
                {selected.locked ? '就放这里' : '允许借走'}
              </button>
              <button
                type="button"
                className="folio-room-chip"
                aria-pressed={Boolean(ui.linkingFromId === selected.instanceId || ui.hasLinkOnSelected)}
                onClick={() => controllerRef.current?.beginOrToggleLinkSelected()}
              >
                {ui.hasLinkOnSelected ? '解开红线' : ui.linkingFromId === selected.instanceId ? '取消系线' : '系红线'}
              </button>
              <label className="folio-room-move-select">
                <span className="sr-only">移动位置到</span>
                <select
                  aria-label="移动位置到"
                  value={selected.placement.surfaceId}
                  onChange={ev => controllerRef.current?.moveSelectedToSurface(ev.target.value as RoomSurfaceId)}
                >
                  {APOTHECARY_SURFACE_LIST.map(s => (
                    <option key={s.id} value={s.id}>
                      挪到{s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {/* Accessible quick-focus list for keyboard & screen-reader users */}
          <nav className="folio-room-a11y-rail" aria-label="药房里的物件">
            {ui.things.map(t => (
              <button
                key={t.instanceId}
                type="button"
                className="folio-room-a11y-item"
                aria-pressed={selected?.instanceId === t.instanceId}
                onClick={() => controllerRef.current?.selectThing(t.instanceId)}
              >
                {describeRoomThing(t)}
              </button>
            ))}
          </nav>

          {confirmReset && (
            <div className="folio-room-confirm-backdrop" role="alertdialog" aria-modal="true" aria-label="确认清空这间药房">
              <div className="folio-room-confirm-card">
                <h3>清空这间药房？</h3>
                <p>会恢复初始摆设并清掉这间屋里的物件与生活痕迹，不会影响你的聊天记录和账号。</p>
                <div className="folio-room-confirm-actions">
                  <button type="button" className="folio-room-btn" onClick={() => setConfirmReset(false)}>
                    留着
                  </button>
                  <button
                    type="button"
                    className="folio-room-btn folio-room-btn-danger"
                    onClick={() => void handleResetRoom()}
                  >
                    确认清空
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
