import type { ChatAcrobatEngine } from './acrobat-engine'

/** Capture only a toy drag or a character tap. The chat, its text selection and its
 * scroll target live outside this element and never go through the stage. */
export function bindStageInput(room: HTMLElement, canvas: HTMLCanvasElement, engine: ChatAcrobatEngine, onTap: () => void) {
  let pointer: { id: number; x: number; y: number; left: number; top: number; actor: boolean; moved: boolean } | null = null
  let history: Array<[number, number, number]> = []

  const point = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect()
    return {
      x: (event.clientX - rect.left) * engine.W / rect.width,
      y: (event.clientY - rect.top) * engine.H / rect.height,
      left: rect.left, top: rect.top,
    }
  }
  const down = (event: PointerEvent) => {
    if (pointer || !event.isPrimary || event.button !== 0) return
    if (!(event.target instanceof Element) || event.target.closest('button, a, input, textarea, select, [contenteditable], .folio-acrobat-bar')) return
    const selection = document.getSelection()
    if (selection && !selection.isCollapsed) return
    const { x, y, left, top } = point(event)
    // An actor press can still turn into a scroll. Only props need to grab
    // immediately. The engine's direct pointerDown also teases the actor.
    const actor = engine.hitTest(x, y)?.kind === 'cat'
    if (!actor && (!engine.pointerDown(x, y) || !engine.grip)) return
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, left, top, actor, moved: false }
    history = [[event.clientX, event.clientY, event.timeStamp]]
    room.setPointerCapture(event.pointerId)
    if (engine.grip) event.preventDefault()
  }
  const move = (event: PointerEvent) => {
    if (!pointer || event.pointerId !== pointer.id) return
    if (Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) > 7) pointer.moved = true
    if (pointer.actor) return
    history.push([event.clientX, event.clientY, event.timeStamp])
    while (history.length > 2 && event.timeStamp - history[0][2] > 90) history.shift()
    const { x, y } = point(event)
    engine.pointerMove(x, y)
    event.preventDefault()
  }
  const touchMove = (event: TouchEvent) => {
    if (engine.grip && event.cancelable) event.preventDefault()
  }
  const cancelTap = () => {
    if (pointer?.actor) pointer.moved = true
  }
  const finish = (event: PointerEvent) => {
    if (!pointer || pointer.id !== event.pointerId) return
    const cancelled = event.type !== 'pointerup'
    const current = pointer
    pointer = null
    if (current.actor) {
      if (cancelled || current.moved || Math.hypot(event.clientX - current.x, event.clientY - current.y) > 7) return
      // A scroll can move the canvas before its scroll event is delivered.
      // Check the actor again in case it moved or received a quiet reply.
      const { x, y, left, top } = point(event)
      if (left !== current.left || top !== current.top || engine.hitTest(x, y)?.kind !== 'cat') return
      engine.tease(true)
      onTap()
      return
    }
    const first = history[0]
    const last = history[history.length - 1]
    const scale = cancelled || event.timeStamp - last[2] > 75 ? 0 : 850 / Math.max(24, event.timeStamp - first[2])
    engine.pointerUp((last[0] - first[0]) * scale, (last[1] - first[1]) * scale, cancelled)
    history = []
  }
  room.addEventListener('pointerdown', down)
  room.addEventListener('pointermove', move)
  room.addEventListener('touchmove', touchMove, { passive: false })
  room.addEventListener('pointerup', finish)
  room.addEventListener('pointercancel', finish)
  room.addEventListener('lostpointercapture', finish)
  window.addEventListener('scroll', cancelTap, { capture: true, passive: true })
  document.addEventListener('visibilitychange', cancelTap)
  return () => {
    room.removeEventListener('pointerdown', down)
    room.removeEventListener('pointermove', move)
    room.removeEventListener('touchmove', touchMove)
    room.removeEventListener('pointerup', finish)
    room.removeEventListener('pointercancel', finish)
    room.removeEventListener('lostpointercapture', finish)
    window.removeEventListener('scroll', cancelTap, true)
    document.removeEventListener('visibilitychange', cancelTap)
    if (pointer && room.hasPointerCapture(pointer.id)) room.releasePointerCapture(pointer.id)
    if (engine.grip) engine.pointerUp(0, 0, true)
  }
}
