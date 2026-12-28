import type { AsepriteAtlas, AsepriteRect, CharacterPackageConfig, CompanionSpriteSheet } from '../types'
import type { ChatAcrobatEngine } from './acrobat-engine'

type Action = 'idle' | 'walk' | 'shy' | 'roll'
type Clips = Record<Action, AsepriteRect[]> & { blink?: AsepriteRect; blinkSeconds?: number }

/** Validate once against decoded pixels. Frame tags describe clips, not a fixed grid. */
export function actorClips(
  sheet: CompanionSpriteSheet, atlas?: AsepriteAtlas, pkg?: CharacterPackageConfig, disabled?: readonly string[],
): Clips {
  const { naturalWidth, naturalHeight } = sheet.image
  const still = { x: 0, y: 0, w: naturalWidth, h: naturalHeight }
  if (sheet.fallbackOnly) return { idle: [still], walk: [], shy: [], roll: [] }

  const mapped = {
    idle: pkg?.defaultAction,
    walk: pkg?.intentMap?.curious_step?.action,
    shy: pkg?.intentMap?.bashful_react?.action,
    // A 16-frame pack can map playful_tumble to a walk. That does not supply roll poses.
    roll: 'roll',
  }
  const clip = (action: Action) => {
    if (!atlas) return []
    const key = mapped[action] ?? action
    if (action !== 'idle' && key === pkg?.defaultAction) return []
    const name = pkg?.actions[key]?.tag ?? key
    if (disabled?.includes(key) || disabled?.includes(name)) return []
    const tag = atlas.meta.frameTags.find(t => t.name === name)
    if (!tag || !Number.isInteger(tag.from) || !Number.isInteger(tag.to) ||
        tag.from < 0 || tag.from > tag.to || tag.to >= Math.min(sheet.frameCount, atlas.frames.length)) return []
    const frames = atlas.frames.slice(tag.from, tag.to + 1).map(entry => entry.frame)
    if (!frames.every(f => f.x >= 0 && f.y >= 0 && f.w > 0 && f.h > 0 &&
      f.x + f.w <= naturalWidth && f.y + f.h <= naturalHeight)) return []
    if (tag.direction === 'reverse') return frames.reverse()
    if (tag.direction === 'pingpong') return frames.concat(frames.slice(1, -1).reverse())
    return frames
  }
  const idle = clip('idle')
  if (!idle.length) {
    idle.push({ ...still, w: Math.min(naturalWidth, sheet.frameWidth), h: Math.min(naturalHeight, sheet.frameHeight) })
  }
  const action = pkg?.actions[pkg.defaultAction]
  const blinkIndex = action?.blinkFrameIndex
  const blink = blinkIndex !== undefined && blinkIndex > 0 ? idle[blinkIndex] : undefined
  const blinkSeconds = blinkIndex === undefined ? undefined : (action?.frameDurationsMs?.[blinkIndex] ?? 150) / 1000
  return { idle, blink, blinkSeconds, walk: clip('walk'), shy: clip('shy'), roll: clip('roll') }
}

const strideStops = [0.14, 0.25, 0.37, 0.5, 0.64, 0.75, 0.87, 1]
const rollStops = [0.11, 0.22, 0.335, 0.455, 0.575, 0.7, 0.83, 0.96]

/** Sample a *local* phase. If a gesture is absent, remain on a real idle frame. */
export function actorFrame(engine: ChatAcrobatEngine, clips: Clips): AsepriteRect {
  const { actor: a, T } = engine
  const at = (action: Action, index: number, standardCount = 4) => {
    const frames = clips[action]
    return frames[Math.floor(index * frames.length / standardCount)] ?? clips.idle[0]
  }
  if (engine.calm) return clips.idle[0]
  // Published and bundled packs can mark different idle frames as closed eyes
  // for the same character. Keep that frame out of long rests and glances.
  const open = (index: number) => {
    const frame = at('idle', index)
    return frame === clips.blink ? clips.idle[0] : frame
  }
  const cover = engine.hiding()
  if (cover) return (cover.look ?? 0) > 0.32 ? (T % 2.9 < 0.14 ? clips.blink ?? at('idle', 2) : open(1)) : at('roll', 0)
  if (a.jump) {
    const u = a.jump.age / Math.max(0.01, a.jump.t)
    if (engine.kind === 'apothecary' && (u < 0.12 || u > 0.78)) return at('roll', 0)
    return at('walk', u < 0.45 ? 2 : 6, 8)
  }
  if (engine.kind === 'apothecary' && (a.coil || (a.settle > 0 && T - a.land < 0.1))) return at('roll', 0)
  if (a.tumble !== null && T - a.tumble < engine.rollDuration) {
    const phase = (T - a.tumble) * (0.96 / engine.rollDuration)
    return at('roll', rollStops.findIndex(v => phase < v), 8)
  }
  const age = T - a.react
  if (age >= 0 && age < 1.15) {
    if (a.react === engine.guardedAt) return age < 0.14 ? clips.blink ?? at('idle', 1) : open(age < 0.55 ? 2 : 3)
    return at('shy', age < 0.22 ? 0 : age < 0.48 ? 1 : age < 0.92 ? 2 : 3)
  }
  if (engine.kind === 'apothecary' && (a.mode === 'catch' ||
    (engine.room && T < 2.6 && a.mode === 'watch' && !a.moving))) return at('roll', 0)
  if (a.moving || a.running) return at('walk', strideStops.findIndex(v => a.stride < v), 8)
  const beat = T % 3.7
  if (clips.blink) {
    const end = 2.4 + Math.min(0.2, clips.blinkSeconds ?? 0.15)
    if (engine.blinking ?? (beat >= 2.4 && beat < end)) return clips.blink
    const middle = clips.blink === clips.idle[1] ? 2 : 1
    return open(beat < 1.38 ? 0 : beat < end ? middle : 3)
  }
  return at('idle', beat < 1.38 ? 0 : beat < 2.46 ? 1 : beat < 2.56 ? 2 : 3)
}
