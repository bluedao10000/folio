import type { MapId, Navigator, Point } from './optimized.ts'

type WasmExports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  nav_workspace_size: () => number
  nav_init: (ws: number) => number
  nav_walkable: (mapId: number, x: number, y: number) => number
  nav_slide: (ws: number, mapId: number, sx: number, sy: number, dx: number, dy: number) => number
  nav_route: (ws: number, mapId: number, sx: number, sy: number, gx: number, gy: number, radius: number) => number
}

function mapToId(map: MapId): number {
  switch (map) {
    case 'library': return 0
    case 'harbor': return 1
    case 'alley': return 2
    case 'court': return 3
    default: throw new Error(`Unknown map: ${String(map)}`)
  }
}

export async function createC(bytes: Uint8Array<ArrayBuffer>): Promise<Navigator> {
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const exports = instance.exports as unknown as WasmExports
  if (typeof exports.__wasm_call_ctors === 'function') {
    exports.__wasm_call_ctors()
  }

  const wsSize = exports.nav_workspace_size() >>> 0
  const wsPtr = exports.blood_alloc(wsSize, 16) >>> 0
  if (wsPtr === 0) {
    throw new Error(`blood_alloc(${wsSize}, 16) failed`)
  }
  if (exports.nav_init(wsPtr) !== 0) throw new Error('nav_init failed')

  const wsF64Base = wsPtr >>> 3
  let cachedBuffer = exports.memory.buffer
  let f64 = new Float64Array(cachedBuffer)

  function getF64(): Float64Array {
    if (exports.memory.buffer !== cachedBuffer) {
      cachedBuffer = exports.memory.buffer
      f64 = new Float64Array(cachedBuffer)
    }
    return f64
  }

  function walkable(map: MapId, p: Point): boolean {
    return exports.nav_walkable(mapToId(map), p.x, p.y) !== 0
  }

  function slide(map: MapId, start: Point, delta: Point): Point {
    const status = exports.nav_slide(wsPtr, mapToId(map), start.x, start.y, delta.x, delta.y)
    if (status !== 1) throw new Error('nav_slide failed')
    const view = getF64()
    return { x: view[wsF64Base]!, y: view[wsF64Base + 1]! }
  }

  function route(map: MapId, start: Point, goal: Point, radius = 0): Point[] {
    const count = exports.nav_route(wsPtr, mapToId(map), start.x, start.y, goal.x, goal.y, radius)
    if (count < 0 || count > 24576) throw new Error('nav_route exceeded workspace')
    if (count === 0) return []
    const view = getF64()
    const out: Point[] = new Array(count)
    for (let i = 0; i < count; i++) {
      const idx = wsF64Base + (i << 1)
      out[i] = { x: view[idx]!, y: view[idx + 1]! }
    }
    return out
  }

  return { walkable, route, slide }
}
