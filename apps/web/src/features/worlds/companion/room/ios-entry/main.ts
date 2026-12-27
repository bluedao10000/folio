import { APOTHECARY_SURFACE_LIST } from '../content/apothecary'
import { RoomStageController, type StageUiState } from '../renderer/RoomStageController'
import { describeRoomThing, type RoomSnapshot, type RoomSurfaceId } from '../types'

type HostIncomingMessage =
  | {
      type: 'init'
      assetKey: string
      characterName?: string
      snapshot?: RoomSnapshot
      reducedMotion?: boolean
      spriteDataUrl?: string
      fallbackDataUrl?: string
      focusThingId?: string | null
    }
  | { type: 'ack'; opId: string; revision: number }
  | { type: 'conflict'; snapshot: RoomSnapshot }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'setReducedMotion'; value: boolean }
  | { type: 'resetDone'; snapshot: RoomSnapshot }

type WebKitBridge = {
  messageHandlers?: {
    folioRoom?: {
      postMessage: (payload: unknown) => void
    }
  }
}

declare global {
  interface Window {
    webkit?: WebKitBridge
    __folioRoomReceive?: (message: HostIncomingMessage) => void
  }
}

function postToHost(payload: Record<string, unknown>): void {
  try {
    window.webkit?.messageHandlers?.folioRoom?.postMessage(payload)
  } catch {
    /* Ignore if running outside WKWebView */
  }
}

let controller: RoomStageController | null = null
let currentUi: StageUiState | null = null

const canvas = document.getElementById('room-canvas') as HTMLCanvasElement
const returnBtn = document.getElementById('btn-return') as HTMLButtonElement
const craftBtn = document.getElementById('btn-craft') as HTMLButtonElement
const walkBtn = document.getElementById('btn-walk') as HTMLButtonElement
const soundBtn = document.getElementById('btn-sound') as HTMLButtonElement
const resetBtn = document.getElementById('btn-reset') as HTMLButtonElement
const toastEl = document.getElementById('room-toast') as HTMLDivElement
const itemBar = document.getElementById('room-itembar') as HTMLDivElement
const itemLabel = document.getElementById('item-label') as HTMLSpanElement
const itemActBtn = document.getElementById('item-act') as HTMLButtonElement
const itemLockBtn = document.getElementById('item-lock') as HTMLButtonElement
const itemLinkBtn = document.getElementById('item-link') as HTMLButtonElement
const itemMoveSel = document.getElementById('item-move') as HTMLSelectElement

for (const s of APOTHECARY_SURFACE_LIST) {
  const opt = document.createElement('option')
  opt.value = s.id
  opt.textContent = `挪到${s.label}`
  itemMoveSel.appendChild(opt)
}

function syncDom(ui: StageUiState): void {
  currentUi = ui
  craftBtn.textContent = ui.craftActive ? '拆开竹垫' : '铺竹垫'
  craftBtn.setAttribute('aria-pressed', String(ui.craftActive))
  soundBtn.textContent = ui.soundEnabled ? '声开' : '静音'
  soundBtn.setAttribute('aria-pressed', String(ui.soundEnabled))

  if (ui.toast) {
    toastEl.textContent = ui.toast
    toastEl.hidden = false
  } else {
    toastEl.hidden = true
  }

  const sel = ui.selectedThing
  if (!sel) {
    itemBar.hidden = true
    return
  }
  itemBar.hidden = false
  itemLabel.textContent = describeRoomThing(sel)
  itemActBtn.textContent =
    sel.kind === 'lamp' ? (sel.lit ? '熄灯' : '点灯') : sel.kind === 'windmill' ? '拨动风车' : '轻碰草偶'
  itemLockBtn.textContent = sel.locked ? '就放这里' : '允许借走'
  itemLockBtn.setAttribute('aria-pressed', String(sel.locked))
  itemLinkBtn.textContent = ui.hasLinkOnSelected
    ? '解开红线'
    : ui.linkingFromId === sel.instanceId
      ? '取消系线'
      : '系红线'
  itemMoveSel.value = sel.placement.surfaceId
}

returnBtn.addEventListener('click', () => {
  controller?.markLeaving()
  postToHost({ type: 'close' })
})

craftBtn.addEventListener('click', () => controller?.startCraft())
walkBtn.addEventListener('click', () => controller?.triggerWalkRevisit())
soundBtn.addEventListener('click', () => controller?.setSoundEnabled(!currentUi?.soundEnabled))
resetBtn.addEventListener('click', () => postToHost({ type: 'requestReset' }))
itemActBtn.addEventListener('click', () => controller?.interactSelected())
itemLockBtn.addEventListener('click', () => controller?.toggleSelectedLock())
itemLinkBtn.addEventListener('click', () => controller?.beginOrToggleLinkSelected())
itemMoveSel.addEventListener('change', () => {
  controller?.moveSelectedToSurface(itemMoveSel.value as RoomSurfaceId)
})

window.__folioRoomReceive = (msg: HostIncomingMessage) => {
  if (!msg || typeof msg !== 'object') return
  switch (msg.type) {
    case 'init': {
      controller?.destroy()
      controller = new RoomStageController({
        canvas,
        assetKey: msg.assetKey || 'apothecary-diaries-s3-2026/maomao',
        snapshot: msg.snapshot,
        reducedMotion: Boolean(msg.reducedMotion),
        soundEnabled: false,
        spriteUrl: msg.spriteDataUrl,
        fallbackUrl: msg.fallbackDataUrl,
        onUiChange: syncDom,
        onCommit: payload => {
          postToHost({
            type: 'commit',
            opId: payload.opId,
            baseRevision: payload.baseRevision,
            reason: payload.reason,
            snapshot: payload.snapshot,
          })
        },
      })
      controller.processRevisit()
      if (msg.focusThingId) {
        controller.focusThing(msg.focusThingId)
      }
      break
    }
    case 'conflict': {
      controller?.replaceSnapshot(msg.snapshot)
      break
    }
    case 'resetDone': {
      controller?.replaceSnapshot(msg.snapshot)
      break
    }
    case 'pause': {
      controller?.markLeaving()
      controller?.pause()
      break
    }
    case 'resume': {
      controller?.resume()
      controller?.processRevisit()
      break
    }
    case 'setReducedMotion': {
      controller?.setReducedMotion(Boolean(msg.value))
      break
    }
    case 'ack':
      break
  }
}

postToHost({ type: 'ready' })
