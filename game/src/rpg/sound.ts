// Gesture-enabled Foley. The bookshop is the only room with a continuous bed.
type Cue = 'foot' | 'dash' | 'flutter' | 'warp' | 'pickup' | 'talk' | 'bark' | 'lamp' | 'chest' | 'tap' | 'page' | 'bloom'
type Region = 'library' | 'harbor' | 'alley'

// Surf behind thick glass, with distant rain on the roof. Render once, then let
// the audio thread loop a single stereo buffer without timers or frame updates.
function windowBed(ctx: AudioContext) {
  const rate = 16000, length = Math.floor(11.7 * rate)
  const buffer = ctx.createBuffer(2, length, rate)
  for (let ch = 0; ch < 2; ch++) {
    const samples = buffer.getChannelData(ch)
    let sea = 0, room = 0, rain = 0
    for (let i = 0; i < length; i++) {
      const n = Math.random() * 2 - 1
      sea += .033 * (n - sea)
      room += .11 * (n - room)
      rain += .43 * (n - rain)
      const a = i * Math.PI * 2 / length
      const ebb = .61 + .27 * Math.sin(a * 2 + ch * .24) + .12 * Math.sin(a * 3 - ch * .4)
      samples[i] = ebb * (.8 * sea + .31 * room) + .079 * (rain - room)
    }
    for (let j = 0; j < 131; j++) {
      const start = Math.floor(Math.random() * length)
      let level = .032 + Math.random() * .087
      const frequency = 2 * Math.PI * (610 + Math.random() * 1600) / rate
      for (let k = 0; k < 530; k++) {
        const at = (start + k) % length
        samples[at] = samples[at]! + Math.sin(frequency * k) * Math.min(1, k / 7) * level
        level *= .985
      }
    }
    for (let i = 0; i < 128; i++) {
      samples[i] = samples[i]! * i / 128
      samples[length - 1 - i] = samples[length - 1 - i]! * i / 128
    }
  }
  return buffer
}

function createBus() {
  const ctx = new AudioContext()
  const gain = ctx.createGain(), limit = ctx.createWaveShaper()
  // Smooth saturation caps the summed signal even when several actions coincide.
  limit.curve = Float32Array.from({length: 1025}, (_, i) => .44 * Math.tanh((i - 512) / 225))
  gain.connect(limit).connect(ctx.destination)
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
  let bed: AudioBuffer | undefined
  let windowLoop: { source: AudioBufferSourceNode, volume: GainNode } | undefined
  function hall(active: boolean) {
    if (active === !!windowLoop) return
    const t = ctx.currentTime
    if (windowLoop) {
      windowLoop.volume.gain.setTargetAtTime(0, t, .045)
      windowLoop.source.stop(t + .32)
      windowLoop = undefined
    } else {
      bed ??= windowBed(ctx)
      const source = ctx.createBufferSource(), volume = ctx.createGain()
      volume.gain.value = 0
      source.buffer = bed
      source.loop = true
      source.connect(volume).connect(gain)
      source.start(t, t % bed.duration)
      volume.gain.setTargetAtTime(.084, t, .23)
      windowLoop = {source, volume}
    }
  }
  return {ctx, gain, noise, hall, footSide: 1, last: new Map<Cue, number>()}
}

let bus: ReturnType<typeof createBus> | undefined
let inHall = true
export function setHallAudible(active: boolean): void {
  inHall = active
  bus?.hall(active)
}
function visibility() {
  if (!bus) return
  const {ctx, gain} = bus
  if (document.hidden) {
    gain.gain.setValueAtTime(0, ctx.currentTime)
    void ctx.suspend().catch(() => {})
  } else {
    void ctx.resume().then(() => {
      if (bus?.ctx === ctx && !document.hidden) gain.gain.setTargetAtTime(1, ctx.currentTime, .065)
    }).catch(() => {})
  }
}
export function soundOn(): boolean {
  return bus?.ctx.state === 'running'
}

export async function switchSound(): Promise<boolean> {
  if (bus) {
    const {ctx, gain} = bus
    bus = undefined
    document.removeEventListener('visibilitychange', visibility)
    if (ctx.state === 'running') {
      gain.gain.setTargetAtTime(0, ctx.currentTime, .004)
      await new Promise(resolve => setTimeout(resolve, 25))
    }
    await ctx.close().catch(() => {})
    return false
  }
  let next: ReturnType<typeof createBus>
  try { next = createBus() } catch { return false }
  bus = next
  try {
    await next.ctx.resume()
    if (bus === next && soundOn()) {
      next.hall(inHall)
      document.addEventListener('visibilitychange', visibility)
      if (document.hidden) visibility()
      return true
    }
  } catch { /* Audio can be unavailable in embedded browsers. */ }
  if (bus === next) {
    bus = undefined
    await next.ctx.close().catch(() => {})
  }
  return false
}

export function sfx(cue: Cue, region: Region = 'library'): void {
  if (!bus || !soundOn() || document.hidden) return
  const {ctx, gain, noise, last} = bus
  const now = ctx.currentTime
  if (now - (last.get(cue) ?? -1) < (cue === 'foot' ? .115 : .04)) return
  last.set(cue, now)
  const grain = .92 + .16 * Math.random()
  let output: AudioNode = gain
  if (cue === 'foot' && region === 'library') {
    const pan = ctx.createStereoPanner()
    bus.footSide *= -1
    pan.pan.value = bus.footSide * .11
    pan.connect(gain)
    output = pan
  }

  // A single envelope drives either a filtered burst or a resonant impact.
  function layer(kind: 'air' | 'sine' | 'triangle' | 'sawtooth', from: number, to: number,
    duration: number, peak: number, delay = 0, attack = .003) {
    const t = now + delay, end = t + duration, env = ctx.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(peak, t + attack)
    env.gain.exponentialRampToValueAtTime(.00001, end)
    env.connect(output)
    if (kind === 'air') {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 1.1
      filter.frequency.setValueAtTime(from * grain, t)
      filter.frequency.exponentialRampToValueAtTime(to * grain, end)
      source.buffer = noise
      source.connect(filter).connect(env)
      source.start(t, Math.random() * (1 - duration), duration)
    } else {
      const osc = ctx.createOscillator()
      osc.type = kind
      osc.frequency.setValueAtTime(from * grain, t)
      osc.frequency.exponentialRampToValueAtTime(to * grain, end)
      osc.connect(env)
      osc.start(t)
      osc.stop(end)
    }
  }

  switch (cue) {
    case 'foot':
      layer('sine', 115, 57, .105, .026)
      if (region === 'library') { // Hollow floorboard, heel then toe.
        layer('sine', 203, 172, .148, .032)
        layer('air', 2050, 490, .085, .083)
        layer('air', 1050, 390, .105, .052, .038)
        layer('triangle', 348, 243, .057, .012, .042)
      } else if (region === 'harbor') {
        layer('air', 3240, 1710, .057, .065)
        layer('air', 1600, 530, .099, .034, .03)
      } else {
        layer('air', 830, 4610, .162, .063, 0, .017)
        layer('sine', 570, 1240, .065, .009, .056)
      }
      break
    case 'page': // A leather binding opens. Several loose leaves lift in its wake.
      layer('air', 810, 260, .21, .16, 0, .019)
      layer('triangle', 196, 97, .157, .036, .008)
      for (const delay of [.048, .107, .182, .271]) {
        layer('air', 3790, 1060, .187, .119, delay, .025)
      }
      layer('air', 430, 1890, .71, .124, .06, .24)
      break
    case 'bloom': // A soft landing followed by a short, glassy shimmer.
      layer('air', 1840, 310, .46, .13, 0, .027)
      layer('sine', 193, 103, .245, .05)
      layer('sine', 1299, 1293, .87, .048, .077, .013)
      layer('sine', 3241, 3237, .53, .011, .078)
      layer('air', 4320, 1430, .53, .087, .137, .092)
      break
    case 'dash': layer('air', 2570, 290, .269, .21, 0, .037); break
    case 'flutter':
      for (const d of [0, .049, .119]) layer('air', 4360, 930, .146, .108, d, .012)
      break
    case 'warp':
      layer('air', 280, 2510, .58, .21, 0, .203)
      layer('air', 2150, 226, .55, .157, .191, .062)
      break
    case 'pickup': // One brass strike with inharmonic partials.
      layer('sine', 1237, 1233, .49, .066)
      layer('sine', 3139, 3136, .267, .021)
      layer('air', 4760, 2580, .049, .064)
      break
    case 'talk':
      layer('air', 2800, 1120, .112, .114, 0, .013)
      layer('triangle', 431, 330, .075, .034, .019)
      break
    case 'bark':
      layer('sawtooth', 417, 186, .155, .039, 0, .022)
      layer('triangle', 751, 285, .153, .069, 0, .017)
      layer('air', 1520, 457, .19, .17, .012, .019)
      break
    case 'lamp':
      layer('air', 4660, 774, .34, .139, 0, .032)
      layer('air', 570, 290, .511, .099, .037, .076)
      break
    case 'chest':
      layer('air', 3860, 1600, .088, .146)
      layer('triangle', 243, 87, .18, .083, .082)
      layer('air', 930, 285, .225, .175, .082)
      break
    case 'tap': layer('triangle', 970, 307, .071, .049); break
  }
}
