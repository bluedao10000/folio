export type AcrobatLedge = {
  id: number
  kind: 'ground' | 'left-shelf' | 'right-shelf' | 'top-perch'
  a: number
  b: number
  y: number
  /** Whether to draw a subtle decorative wooden ledge bracket (ground uses the composer rim). */
  visibleShelf: boolean
}

export type AcrobatCoil = {
  end: number
  k: number
  start: number
  duration: number
  carry: number
}

export type AcrobatJump = {
  x: number
  k: number
  t: number
  startX: number
  startY: number
  v: number
  age: number
}

export type AcrobatSkid = {
  from: number
  end: number
  slide: number
  start: number
  dust?: boolean
}

export type AcrobatGameKind =
  | 'chase'
  | 'wait'
  | 'hide'
  | 'flower'
  | 'roll'
  | 'race'
  | 'tag'
  | 'watch'
  | 'toy'

export type AcrobatPlan = {
  kind: AcrobatGameKind
  k?: number
  x?: number
  side?: 1 | -1
  end: number
  cut?: boolean
  leap?: number
  ready?: boolean
  freeze?: boolean
  hiding?: boolean
  look?: number
  want?: number
  check?: number
  peeks?: number
  rustle?: number
  trick?: boolean
  sniff?: number
  examined?: boolean
  waiting?: boolean
  dir?: 1 | -1
  space?: number
  toyKind?: 'windmill' | 'doll' | 'lamp'
}

export type AcrobatActorState = {
  x: number
  y: number
  vx: number
  vy: number
  base: number
  face: 1 | -1
  mode: 'watch' | 'chase' | 'quiet' | 'catch' | 'miss' | 'play' | 'roam'
  learn: number
  next: number
  land: number
  call: number
  callAt: number
  tx: number
  tk: number
  stun: number
  react: number
  lastTap: number
  tumble: number | null
  rollFrom: number
  rollLength: number
  dare: { at: number; x: number; k: number } | null
  jump: AcrobatJump | null
  coil: AcrobatCoil | null
  skid: AcrobatSkid | null
  settle: number
  running: boolean
  moving: boolean
  stride: number
  cycle: number
  pass: boolean
  text: string
  until: number
  thought: number
}

export type AcrobatSeedState = {
  x: number
  y: number
  vx: number
  vy: number
  floor: number // -1 airborne, 0..N ledge index, 99 resting in tray
  shock: number
  rest: number
  flower: boolean
  open: number
  lock: number
  hand: number
  offered: number
  help: 'seed' | 'tray' | null
}

export type AcrobatTrayState = {
  x: number
  y: number
  base: number
  soft: boolean
  flipT: number
  bump: number
}

export type AcrobatButterfly = {
  x: number
  y: number
  k: number
}

export type AcrobatFlight = {
  from: AcrobatButterfly
  x: number
  y: number
  k: number
  start: number
  span: number
  arc: number
  until: number
  invite?: boolean
  pin?: boolean
}

export type AcrobatMiniToys = {
  /** Lit glowing firefly jar on left shelf (casts real shadow of hanging doll onto left corner curtain). */
  lampLit: boolean
  lampX: number
  lampY: number
  lampLedge: number
  /** Hanging crooked grass doll near left corner curtain. */
  dollX: number
  dollY: number
  dollAngle: number
  dollAngVel: number
  dollRibbonFlutter: number
  /** Spinning paper windmill on right shelf. */
  millX: number
  millY: number
  millAngle: number
  millSpeed: number
  millWindDir: 1 | -1
  millWindUntil: number
  /** Folded paper swallow launched by windmill. */
  swallow: {
    fromX: number
    fromY: number
    toX: number
    toY: number
    dir: 1 | -1
    start: number
    span: number
  } | null
}

export type AcrobatParticle = {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
  c: string
}

export type AcrobatPetal = {
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  life: number
}

export type AcrobatTrailDot = {
  x: number
  y: number
  t: number
}

export type AcrobatHitTarget =
  | { kind: 'cat' }
  | { kind: 'seed' }
  | { kind: 'tray' }
  | { kind: 'moth' }
  | { kind: 'lamp' }
  | { kind: 'doll' }
  | { kind: 'windmill' }
  | { kind: 'curtain'; ledgeIndex: number }
  | { kind: 'ledge'; ledgeIndex: number }

export type AcrobatDebugSnapshot = {
  time: number
  viewport: { width: number; height: number }
  ledges: AcrobatLedge[]
  actor: {
    x: number
    y: number
    vx: number
    vy: number
    base: number
    face: 1 | -1
    airborne: boolean
    coiling: boolean
    skidding: boolean
    rolling: boolean
    running: boolean
    hiding: boolean
    planKind: AcrobatGameKind | null
    speech: string
  }
  seed: { x: number; y: number; floor: number; flower: boolean }
  tray: { x: number; y: number; base: number; soft: boolean }
  butterfly: AcrobatButterfly | null
  flowers: number
  toys: {
    lampLit: boolean
    millSpeed: number
    dollAngle: number
    hasCurtainShadow: boolean
  }
  stats: {
    jumpsCompleted: number
    skidsCompleted: number
    rollsCompleted: number
    maxVerticalSpanPx: number
    visitedLedges: number[]
  }
}
