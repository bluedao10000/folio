import type { CharacterReaction } from './character-reactions'
import type { ChatAcrobatEngine } from './acrobat-engine'

type Pen = CanvasRenderingContext2D
type Prop = CharacterReaction['prop']
const wave = (t: number) => Math.sin(Math.PI * t)
const pulse = (t: number) => wave(Math.max(0, Math.min(t, 1)))

// Work in the illustration's own 56-unit frame. Pivot tools by the handle,
// give paper a little spring, let heavier objects settle before the line ends.
function pose(g: Pen, prop: Prop, t: number, side: number) {
  const swing = wave(4 * t) * (1 - t)
  const beat = pulse(t * 2)
  switch (prop) {
    case 'application':
      g.translate(-side * 6 * beat, -9 * (1 - Math.min(1, t * 4) ** 2) + 3 * pulse(6 * t - 1.5))
      g.rotate(-0.18 * swing)
      break
    case 'bell':
      g.translate(0, -17)
      g.rotate(0.52 * swing)
      g.translate(0, 17)
      break
    case 'kettle':
      g.translate(-4 * beat, -5 * beat)
      g.rotate(0.58 * beat - 0.12 * swing)
      break
    case 'tickets':
      g.translate(2 * swing, -6 * (pulse(6 * t) + pulse(6 * t - 1.8)))
      g.rotate(0.16 * swing)
      break
    case 'duster':
      g.translate(-12, 13)
      g.rotate(0.55 * swing)
      g.translate(12, -13)
      break
    case 'sign':
      g.rotate(0.7 * swing - 0.15)
      g.scale(Math.cos(Math.PI * Math.min(1, 1.8 * t) ** 3), 1)
      break
    case 'circle':
      g.scale(1 + 0.15 * beat, 1 + 0.15 * beat)
      g.rotate(-0.4 * (1 - t))
      break
    case 'wave':
      g.translate(3 * wave(12 * t) * (1 - t), -8 * beat)
      g.rotate(-0.18 * swing)
      break
    case 'fan':
      g.translate(0, 18)
      g.rotate(-0.7 * (1 - Math.min(1, t * 4)) + 0.25 * pulse(t * 4 - 1))
      g.translate(0, -18)
      break
    case 'book':
      g.rotate(0.17 * swing)
      g.translate(0, -5 * wave(t))
      break
    case 'ship':
      g.translate(8 * (1 - t) - 7 * beat, 5 * beat)
      g.rotate(0.16 * swing)
      break
    case 'curry':
      g.translate(-side * 7 * wave(t), -3 * beat)
      break
    case 'feather':
      g.translate(6 * wave(t * 2), 13 * (t - 0.5))
      g.rotate(0.36 * wave(t * 2))
      break
    case 'note':
      g.translate(-side * 8 * pulse(1.25 * t), -5 * pulse(3 * t - 1))
      g.rotate(-0.24 * wave(t))
      break
    case 'prism':
      g.rotate(-0.32 * (1 - Math.min(1, t * 5)))
      break
    case 'potion':
      g.rotate(0.3 * (pulse(t * 6) + pulse(t * 6 - 1.8)))
      break
    case 'pack':
      g.translate(0, -8 * (1 - Math.min(1, t * 5)) + 3 * pulse(5 * t - 1))
      g.scale(1 + 0.12 * swing, 1 - 0.12 * swing)
      break
    case 'key':
      g.rotate(-0.97 * pulse(1.6 * t))
      break
  }
}

function accents(g: Pen, prop: Prop, t: number) {
  if (t >= 1) return
  g.globalAlpha *= wave(t)
  g.lineWidth = 2
  switch (prop) {
    case 'kettle':
    case 'wave':
    case 'potion': {
      const bubbles = prop === 'potion'
      const spill = prop === 'kettle'
      for (let i = 0; i < 3; i++) {
        const drop = (t - i * 0.09) / 0.66
        if (spill && (drop < 0 || drop > 1)) continue
        const x = spill ? 16 + 17 * drop : (i - 1) * (8 + 12 * t)
        const y = spill ? 15 + 17 * drop ** 2 : -12 - 18 * t + 3 * (i % 2)
        g.fillStyle = bubbles ? '#f6adff' : '#74e5ff'
        g.beginPath()
        g.ellipse(x, y, 2.5 - i / 2, spill ? 3.4 : 2.5 - i / 2, -0.36, 0, 2 * Math.PI)
        g.fill()
        g.fillStyle = '#fff'
        g.fillRect(x - 1, y - 1, 1.4, 1.4)
      }
      break
    }
    case 'curry':
      g.strokeStyle = '#fff2de'
      for (const x of [-10, 3]) {
        const y = -9 - 11 * t
        g.beginPath()
        g.moveTo(x, y)
        g.bezierCurveTo(x + 6, y - 6, x - 6, y - 7, x, y - 14)
        g.stroke()
      }
      break
    case 'fan':
    case 'duster':
      g.strokeStyle = prop === 'fan' ? '#ffe8f2' : '#fff1c1'
      g.beginPath()
      g.arc(0, 0, 25 + 7 * t, 2.8 + t, 4.1 + 1.7 * t)
      g.stroke()
      break
    case 'prism':
      g.strokeStyle = '#77ffbd'
      g.beginPath()
      g.moveTo(-26, 19 - 36 * t)
      g.lineTo(26, 9 - 36 * t)
      g.stroke()
      break
    case 'bell':
      g.fillStyle = '#ffe3a4'
      g.translate(-18 - 9 * t, 18 - 26 * t)
      g.rotate(0.2)
      g.beginPath()
      g.ellipse(0, 0, 3.7, 2.5, -0.5, 0, 2 * Math.PI)
      g.fill()
      g.fillRect(2, -10, 1.6, 10)
      g.fillRect(2, -10, 5, 2.5)
      break
    case 'circle':
    case 'feather':
    case 'book':
    case 'key':
      g.fillStyle = prop === 'book' ? '#8ff5ff' : prop === 'circle' ? '#ffa6fa' : '#fff1ad'
      g.translate(18 + 4 * t, -9 - t * 14)
      g.scale(wave(t), wave(t))
      g.beginPath()
      g.moveTo(0, -8)
      for (let i = 0; i < 4; i++) {
        g.quadraticCurveTo(0, 0, 8, 0)
        g.rotate(Math.PI / 2)
      }
      g.fill()
  }
}

// Reuse the button's decoded image. A quiet turn unmounts the button, so read
// the current element on demand. Missing art leaves the action and speech intact.
export function makeReactionProp({ prop }: CharacterReaction, image: () => HTMLImageElement | null) {
  let last = -9
  let side = 1
  return (g: Pen, engine: ChatAcrobatEngine) => {
    const age = engine.T - engine.propAt
    if (age < 0 || age >= 1.35 || engine.calm) return
    const art = image()
    if (!art?.complete || !art.naturalWidth) return

    const { actor, scaleM, W } = engine
    const size = 28 + 30 * scaleM
    const offset = 0.33 * engine.actorSide + size / 2 + 7
    const margin = size * 0.7
    // Prefer the side away from the character's next step. Don't flip sides
    // mid-step when they cross the centre of the room.
    if (last !== engine.propAt) {
      last = engine.propAt
      side = actor.x < offset + margin ? 1 : W - actor.x < offset + margin ? -1 : actor.x > W / 2 ? 1 : -1
    }
    const x = Math.max(margin, Math.min(W - margin, actor.x + side * offset))
    const y = Math.max(51 + margin, actor.y - 63 * scaleM)
    const t = Math.min(1, age / 0.94)
    const scale = size / 56 * (0.77 + 0.23 * Math.min(1, age / 0.12))
    g.save()
    g.globalAlpha *= Math.min(1, age / 0.09, (1.35 - age) / 0.36)
    g.translate(x, y)
    // Mirror the entire pour, including its droplets, towards the actor.
    g.scale(prop === 'kettle' ? -side * scale : scale, scale)
    g.save()
    pose(g, prop, t, side)
    if (prop === 'feather' || prop === 'prism') {
      g.shadowColor = prop === 'feather' ? '#c8adffbf' : '#80ffd4a6'
      g.shadowBlur = 5 * g.getTransform().d
    }
    g.drawImage(art, -28, -28, 56, 56)
    g.restore()
    accents(g, prop, t)
    g.restore()
  }
}
