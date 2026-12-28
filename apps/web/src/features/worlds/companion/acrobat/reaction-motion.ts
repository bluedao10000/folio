import type { Sequence } from './character-reactions'
import type { AcrobatActorState } from './types'

/** A single, interruptible series of grounded steps and glances. No timers
 * survive a new message, stage teardown, resize or a request for quiet. */
export class ReactionMotion {
  private index = 0
  private elapsed = 0
  private readonly origin: number
  private readonly direction: 1 | -1
  private from: number
  private readonly scale: number

  constructor(private readonly beats: Sequence, x: number, [lo, hi]: [number, number], scale: number) {
    this.origin = this.from = x
    this.direction = hi - x >= x - lo ? 1 : -1
    const reach = Math.max(1, ...beats.map(beat => 'to' in beat ? beat.to : 0))
    this.scale = Math.min(scale, Math.max(0, hi - x, x - lo) / reach)
  }

  get blinking(): boolean {
    const beat = this.beats[this.index]
    return 'pose' in beat && beat.pose === 'blink'
  }

  advance(a: AcrobatActorState, dt: number, now: number): boolean {
    const beat = this.beats[this.index]
    const start = this.elapsed === 0
    this.elapsed += dt * 1000
    if ('to' in beat) {
      const u = Math.min(1, this.elapsed / beat.ms)
      const to = this.origin + this.direction * beat.to * this.scale
      const x = this.from + (to - this.from) * u * u * (3 - 2 * u)
      a.vx = (x - a.x) / dt
      a.x = x
      a.face = to >= this.from ? 1 : -1
      a.react = -9
    } else if (start) {
      if (beat.pose !== 'blink') {
        a.face = beat.pose === 'away' ? (this.direction === 1 ? -1 : 1) : this.direction
      }
      a.react = beat.pose === 'shy' ? now : -9
    }
    if (this.elapsed < beat.ms) return true
    this.from = a.x
    this.elapsed = 0
    a.vx = 0
    return ++this.index < this.beats.length
  }
}
