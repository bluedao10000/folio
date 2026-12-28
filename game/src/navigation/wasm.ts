import { mapToId, type MapId, type Navigator, type Point } from './optimized.ts'

type WasmExports = {
  memory: WebAssembly.Memory
  __wasm_call_ctors?: () => void
  blood_alloc: (size: number, align: number) => number
  nav_workspace_size: () => number
  nav_init: (ws: number) => number
  nav_walkable: (mapId: number, x: number, y: number) => number
  nav_slide: (ws: number, mapId: number, sx: number, sy: number, dx: number, dy: number) => number
  nav_route: (ws: number, mapId: number, sx: number, sy: number, gx: number, gy: number, radius: number) => number
}

const MAX_POINTS = 24576
function readPoint(view: Float64Array, index: number): Point {
  const x = view[index]!, y = view[index + 1]!
  if (!(x >= 0 && x < 1536 && y >= 0 && y < 1024)) throw new Error('Invalid navigation coordinates')
  return { x, y }
}

export async function createC(bytes: Uint8Array<ArrayBuffer>): Promise<Navigator> {
  const { instance } = await WebAssembly.instantiate(bytes, {})
  const exports = instance.exports as unknown as WasmExports
  if (typeof exports.__wasm_call_ctors === 'function') {
    exports.__wasm_call_ctors()
  }

  const wsSize = exports.nav_workspace_size() >>> 0
  if (wsSize < MAX_POINTS * 16) {
    throw new Error('Navigation workspace too small')
  }
  const wsPtr = exports.blood_alloc(wsSize, 16) >>> 0
  if (wsPtr === 0 || (wsPtr & 7) !== 0 || wsPtr + wsSize > exports.memory.buffer.byteLength) {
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
    const status = exports.nav_walkable(mapToId(map), p.x, p.y)
    if (status !== 0 && status !== 1) throw new Error('nav_walkable failed')
    return status === 1
  }

  function slide(map: MapId, start: Point, delta: Point): Point {
    if (!(start.x >= 0 && start.x < 1536 && start.y >= 0 && start.y < 1024)) return start
    const status = exports.nav_slide(wsPtr, mapToId(map), start.x, start.y, delta.x, delta.y)
    if (status !== 1) throw new Error('nav_slide failed')
    return readPoint(getF64(), wsF64Base)
  }

  function route(map: MapId, start: Point, goal: Point, radius = 0): Point[] {
    const count = exports.nav_route(wsPtr, mapToId(map), start.x, start.y, goal.x, goal.y, radius)
    if (!Number.isInteger(count) || count < 0 || count > MAX_POINTS) throw new Error('nav_route exceeded workspace')
    if (count === 0) return []
    const view = getF64()
    const out: Point[] = new Array(count)
    for (let i = 0; i < count; i++) {
      const idx = wsF64Base + (i << 1)
      out[i] = readPoint(view, idx)
    }
    return out
  }

  return { walkable, route, slide }
}
