import type { CharacterReaction } from './character-reactions'
import type { ChatAcrobatEngine } from './acrobat-engine'

/** The same 24-unit line drawing appears on the control and beside the actor.
 * Compile the path once per stage. The room clock owns its whole lifetime. */
export function makeReactionProp({ icon, effect, color }: CharacterReaction) {
  const shape = new Path2D(icon)
  const duration = 1.35
  let last = -9
  let side = 1
  return (g: CanvasRenderingContext2D, engine: ChatAcrobatEngine) => {
    const age = engine.T - engine.propAt
    if (age < 0 || age >= duration || engine.calm) return
    const actor = engine.actor
    const scale = engine.scaleM
    const offset = 60 * scale + 6
    if (last !== engine.propAt) {
      last = engine.propAt
      // Anchor the prop to the same side even as the actor turns to look.
      side = actor.x < offset + 28 ? 1 : engine.W - actor.x < offset + 28 ? -1 : actor.x > engine.W / 2 ? 1 : -1
    }
    const t = Math.min(1, age / 0.58)
    const fade = Math.min(1, age / 0.09, (duration - age) / 0.36)
    const pulse = Math.sin(t * Math.PI)
    const swing = Math.sin(t * Math.PI * 4) * (1 - t)
    const lift = effect === 'stamp' ? 14 * (1 - Math.min(1, t * 3) ** 2)
      : effect === 'float' ? 8 * pulse : 0
    g.save()
    g.globalAlpha *= fade
    g.translate(actor.x + side * offset, Math.max(72, actor.y - 63 * scale) - lift)
    g.scale(0.8 + scale * 0.25, 0.8 + scale * 0.25)
    g.fillStyle = 'rgba(13, 23, 34, 0.9)'
    g.strokeStyle = color
    g.lineWidth = 1.2
    g.beginPath()
    g.arc(0, 0, 16, 0, 2 * Math.PI)
    g.fill()
    g.stroke()
    g.save()
    if (effect === 'ring') g.rotate(0.52 * swing)
    if (effect === 'turn') g.rotate(0.85 * (1 - t) - 0.22 * pulse)
    if (effect === 'splash') g.rotate(0.6 * pulse)
    if (effect === 'float') g.rotate(-0.18 * pulse)
    g.translate(-12, -12)
    g.lineWidth = 1.85
    g.stroke(shape)
    g.restore()

    // Impact, sound waves and drops are drawn outside the silhouette.
    g.lineWidth = 1.6
    if (effect === 'stamp' && t > 0.33) {
      g.globalAlpha *= 1 - t
      const w = 15 + 12 * t
      g.strokeRect(-w, -w, w * 2, w * 2)
    } else if (effect === 'ring') {
      g.globalAlpha *= pulse
      for (const angle of [0, Math.PI]) {
        g.beginPath()
        g.arc(0, 0, 18 + 7 * t, angle - 0.54, angle + 0.54)
        g.stroke()
      }
    } else if (effect === 'splash') {
      g.globalAlpha *= pulse
      g.fillStyle = color
      for (let i = 0; i < 3; ++i) {
        g.beginPath()
        g.arc(16 + t * 8 - i * 5, 2 + t * 26 + i * 4, 2.2 - i * 0.4, 0, 2 * Math.PI)
        g.fill()
      }
    } else if (effect === 'scan') {
      g.globalAlpha *= pulse
      g.fillStyle = color
      g.fillRect(-14, 22 * t - 11, 28, 2)
    }
    g.restore()
  }
}
