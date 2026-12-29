export type MapId = 'library' | 'harbor' | 'alley' | 'court'
export type Point = { x: number; y: number }

export type Navigator = {
  walkable(map: MapId, p: Point): boolean
  route(map: MapId, start: Point, goal: Point, radius?: number): Point[]
  slide(map: MapId, start: Point, delta: Point): Point
}

const WIDTH = 1536
const HEIGHT = 1024
const STEP = 8
const COLUMNS = 192 // WIDTH / STEP
const ROWS = 128 // HEIGHT / STEP
const SIZE = 24576 // COLUMNS * ROWS
const DIAG_STEP = STEP * Math.SQRT2

function mapToId(map: MapId): number {
  switch (map) {
    case 'library': return 0
    case 'harbor': return 1
    case 'alley': return 2
    case 'court': return 3
    default: throw new Error(`Unknown map: ${String(map)}`)
  }
}

function inside(x: number, y: number): boolean {
  return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT
}

// Bit-exact match to V8 Math.hypot(ax - bx, ay - by) for all finite coordinates,
// avoiding variadic Math.hypot builtin call overhead.
function dist(ax: number, ay: number, bx: number, by: number): number {
  const x = Math.abs(ax - bx)
  const y = Math.abs(ay - by)
  if (x >= y) {
    if (x === 0) return 0
    const r = y / x
    return Math.sqrt(1 + r * r) * x
  }
  const r = x / y
  return Math.sqrt(1 + r * r) * y
}

// Monomorphic integer-dispatched walkability matching game/src/rpg/maps.ts and game/src/rain/scene.ts.
function walkMapRaw(mapId: number, x: number, y: number): boolean {
  if (mapId === 0) {
    if (x < 27 || x > 1509 || y < 92 || y > 998) return false
    if (y < 356 || x < 56 || x > 1472) return false
    if ((x < 194 && y < 596) || (x < 134 && y < 624)) return false
    if ((x > 1328 && y < 498) || (x > 1429 && y < 548)) return false
    if ((x < 136 && y > 759) || (x < 282 && y > 884)) return false
    if ((x > 1375 && y > 767) || (x > 1212 && y > 866)) return false
    if (Math.abs(524 - y) < 21 && Math.abs(608 - x) < 35) return false
    return true
  }
  if (mapId === 1) {
    if (x < 27 || x > 1509 || y < 92 || y > 998) return false
    if (y < 266 || (y < 307 && x > 245 && x < 418) || (y < 289 && Math.abs(x - 517) < 27)) return false
    if ((x < 247 && y < 462) || (x < 186 && y < 509) || (x < 80 && y < 548)) return false
    if ((x > 1331 && y < 388) || (x > 1280 && y > 402 && y < 494) || (x > 1390 && y < 537)) return false
    if (x > 1208 && x < 1318 && y < 307) return false
    if (y > 624 && (x < 123 + (y - 624) * 1.46 || x > 1465 - (y - 624) * 1.85)) {
      if (!(x > 597 && x < 852)) return false
    } else {
      if (y > 850 && (x < 591 || x > 856)) return false
      if (x > 565 && x < 703 && y > 475 && y < 566) return false
      if (x > 951 && x < 1061 && y > 596 && y < 683) return false
    }
    if (Math.abs(523 - y) < 21 && Math.abs(415 - x) < 35) return false
    if (Math.abs(365 - y) < 21 && Math.abs(1166 - x) < 35) return false
    return true
  }
  if (mapId === 2) {
    if (x < 27 || x > 1509 || y < 92 || y > 998) return false
    if (y < 382) {
      if (!(x > (y < 204 ? 603 : 549) && x < 982)) return false
    } else if (y > 662) {
      if (!(x > 551 && x < 968)) return false
    } else {
      if ((x > 1380 && y > 590) || (x > 1138 && y > 638) || (x < 343 && y > 625)) return false
      if (x > 645 && x < 738 && y > 465 && y < 567) return false
    }
    if (Math.abs(198 - y) < 21 && Math.abs(834 - x) < 35) return false
    return true
  }
  // mapId === 3 ('court')
  if (y < 397 || y > 955 || x < 148 || x > 1392) return false
  if (y > 685 && (x < 252 || x > 1290)) return false
  if (y > 834 && (x < 389 || x > 1165)) return false
  if (Math.abs(x - 1046) < 29 && Math.abs(y - 535) < 19) return false
  return true
}

function walkMapInside(mapId: number, x: number, y: number): boolean {
  return x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT && walkMapRaw(mapId, x, y)
}

export function createB(): Navigator {
  const parent = new Int32Array(SIZE)
  const costs = new Float64Array(SIZE)
  const stamp = new Uint32Array(SIZE)
  let gen = 0

  let heapCap = 32768
  let heapId = new Int32Array(heapCap)
  let heapScore = new Float64Array(heapCap)
  let heapLen = 0

  const revId = new Int32Array(SIZE)

  // Scratch output coordinates for advanceNoSlide
  let advX = 0
  let advY = 0

  function heapPush(id: number, score: number): void {
    if (heapLen === heapCap) {
      heapCap <<= 1
      const nextId = new Int32Array(heapCap)
      nextId.set(heapId)
      heapId = nextId
      const nextScore = new Float64Array(heapCap)
      nextScore.set(heapScore)
      heapScore = nextScore
    }
    let i = heapLen++
    while (i > 0) {
      const p = (i - 1) >> 1
      const pScore = heapScore[p]!
      if (pScore <= score) break
      heapId[i] = heapId[p]!
      heapScore[i] = pScore
      i = p
    }
    heapId[i] = id
    heapScore[i] = score
  }

  function heapPop(): number {
    const root = heapId[0]!
    const lastIdx = --heapLen
    if (lastIdx > 0) {
      const tailId = heapId[lastIdx]!
      const tailScore = heapScore[lastIdx]!
      let i = 0
      while (true) {
        let child = (i << 1) + 1
        if (child >= lastIdx) break
        const right = child + 1
        let cScore = heapScore[child]!
        if (right < lastIdx) {
          const rScore = heapScore[right]!
          if (rScore < cScore) {
            child = right
            cScore = rScore
          }
        }
        if (cScore >= tailScore) break
        heapId[i] = heapId[child]!
        heapScore[i] = cScore
        i = child
      }
      heapId[i] = tailId
      heapScore[i] = tailScore
    }
    return root
  }

  function advanceNoSlide(mapId: number, ax: number, ay: number, bx: number, by: number): void {
    const dx = bx - ax
    const dy = by - ay
    const adx = Math.abs(dx)
    const ady = Math.abs(dy)
    const n = Math.ceil(adx > ady ? adx : ady)
    let px = ax
    let py = ay
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const x = ax + dx * t
      const y = ay + dy * t
      const horizontalOK = x === px || walkMapInside(mapId, x, py)
      const verticalOK = y === py || walkMapInside(mapId, px, y)
      const nx = i === n ? bx : x
      const ny = i === n ? by : y
      if (horizontalOK && verticalOK && (x === px || y === py || walkMapInside(mapId, nx, ny))) {
        px = nx
        py = ny
      } else {
        break
      }
    }
    advX = px
    advY = py
  }

  function visible(mapId: number, ax: number, ay: number, bx: number, by: number): boolean {
    const dx = bx - ax
    const dy = by - ay
    const adx = Math.abs(dx)
    const ady = Math.abs(dy)
    const n = Math.ceil(adx > ady ? adx : ady)
    if (n === 0) return false
    let px = ax
    let py = ay
    for (let i = 1; i <= n; i++) {
      const t = i / n
      const x = ax + dx * t
      const y = ay + dy * t
      const horizontalOK = x === px || walkMapInside(mapId, x, py)
      const verticalOK = y === py || walkMapInside(mapId, px, y)
      const nx = i === n ? bx : x
      const ny = i === n ? by : y
      if (horizontalOK && verticalOK && (x === px || y === py || walkMapInside(mapId, nx, ny))) {
        px = nx
        py = ny
      } else {
        return false
      }
    }
    return true
  }

  function slide(map: MapId, start: Point, delta: Point): Point {
    const mapId = mapToId(map)
    const sx = start.x
    const sy = start.y
    const delX = delta.x
    const delY = delta.y
    if (!walkMapInside(mapId, sx, sy) || !Number.isFinite(delX) || !Number.isFinite(delY)) {
      return { x: sx, y: sy }
    }
    const bx = sx + delX
    const by = sy + delY
    const dx = bx - sx
    const dy = by - sy
    const adx = Math.abs(dx)
    const ady = Math.abs(dy)
    const n = Math.ceil(adx > ady ? adx : ady)
    let px = sx
    let py = sy
    if (n > 0) {
      const stepX = dx / n
      const stepY = dy / n
      for (let i = 1; i <= n; i++) {
        const x = px + stepX
        const y = py + stepY
        const horizontalOK = x === px || walkMapInside(mapId, x, py)
        const verticalOK = y === py || walkMapInside(mapId, px, y)
        if (horizontalOK && verticalOK && (x === px || y === py || walkMapInside(mapId, x, y))) {
          px = x
          py = y
        } else if (horizontalOK && x !== px && (!verticalOK || adx >= ady)) {
          px = x
        } else if (verticalOK && y !== py) {
          py = y
        } else {
          break
        }
      }
    }
    return { x: px, y: py }
  }

  function findNearestBlocked(
    mapId: number,
    sx: number,
    sy: number,
    originCol: number,
    originRow: number,
    gx: number,
    gy: number,
  ): number {
    let c0 = Math.floor((gx - sx) / STEP + originCol + 0.5)
    let r0 = Math.floor((gy - sy) / STEP + originRow + 0.5)
    if (c0 < 0) c0 = 0
    else if (c0 >= COLUMNS) c0 = COLUMNS - 1
    if (r0 < 0) r0 = 0
    else if (r0 >= ROWS) r0 = ROWS - 1

    let nearest = Infinity
    {
      const px = sx + (c0 - originCol) * STEP
      const py = sy + (r0 - originRow) * STEP
      const d = dist(px, py, gx, gy)
      if (d < nearest && walkMapInside(mapId, px, py)) nearest = d
    }

    for (let k = 1; ; k++) {
      const rTop = r0 - k
      const rBot = r0 + k
      const cLeft = c0 - k
      const cRight = c0 + k
      if (rTop < 0 && rBot >= ROWS && cLeft < 0 && cRight >= COLUMNS) break
      if ((k - 2) * STEP >= nearest) break

      const cMin = cLeft < 0 ? 0 : cLeft
      const cMax = cRight >= COLUMNS ? COLUMNS - 1 : cRight
      if (rTop >= 0) {
        const py = sy + (rTop - originRow) * STEP
        if (Math.abs(py - gy) < nearest) {
          for (let c = cMin; c <= cMax; c++) {
            const px = sx + (c - originCol) * STEP
            const d = dist(px, py, gx, gy)
            if (d < nearest && walkMapInside(mapId, px, py)) nearest = d
          }
        }
      }
      if (rBot < ROWS) {
        const py = sy + (rBot - originRow) * STEP
        if (Math.abs(py - gy) < nearest) {
          for (let c = cMin; c <= cMax; c++) {
            const px = sx + (c - originCol) * STEP
            const d = dist(px, py, gx, gy)
            if (d < nearest && walkMapInside(mapId, px, py)) nearest = d
          }
        }
      }

      const rMin = rTop + 1 < 0 ? 0 : rTop + 1
      const rMax = rBot - 1 >= ROWS ? ROWS - 1 : rBot - 1
      if (cLeft >= 0) {
        const px = sx + (cLeft - originCol) * STEP
        if (Math.abs(px - gx) < nearest) {
          for (let r = rMin; r <= rMax; r++) {
            const py = sy + (r - originRow) * STEP
            const d = dist(px, py, gx, gy)
            if (d < nearest && walkMapInside(mapId, px, py)) nearest = d
          }
        }
      }
      if (cRight < COLUMNS) {
        const px = sx + (cRight - originCol) * STEP
        if (Math.abs(px - gx) < nearest) {
          for (let r = rMin; r <= rMax; r++) {
            const py = sy + (r - originRow) * STEP
            const d = dist(px, py, gx, gy)
            if (d < nearest && walkMapInside(mapId, px, py)) nearest = d
          }
        }
      }
    }
    return nearest
  }

  function route(map: MapId, start: Point, goal: Point, radius = 0): Point[] {
    const mapId = mapToId(map)
    const sx = start.x
    const sy = start.y
    const gx = goal.x
    const gy = goal.y
    if (!walkMapInside(mapId, sx, sy) || !inside(gx, gy) || !Number.isFinite(radius) || radius < 0 || dist(sx, sy, gx, gy) <= radius) {
      return []
    }

    advanceNoSlide(mapId, sx, sy, gx, gy)
    let bestX = advX
    let bestY = advY
    let bestDist = dist(bestX, bestY, gx, gy)
    if (bestDist <= radius) return [{ x: bestX, y: bestY }]

    const originCol = Math.floor(sx / STEP) | 0
    const originRow = Math.floor(sy / STEP) | 0
    const origin = (originRow * COLUMNS + originCol) | 0

    const blocked = !walkMapInside(mapId, gx, gy)
    let nearest = Infinity
    if (blocked) {
      nearest = findNearestBlocked(mapId, sx, sy, originCol, originRow, gx, gy)
      if (radius > 0 && nearest > radius + STEP * 2) return []
    }

    gen++
    if (gen >= 0x3fffffff) {
      stamp.fill(0)
      gen = 1
    }
    const openMark = (gen << 1) >>> 0
    const closedMark = (openMark + 1) >>> 0

    parent[origin] = -1
    costs[origin] = 0
    stamp[origin] = openMark
    heapLen = 0
    heapPush(origin, 0)

    let bestId = origin
    const thresh = (blocked && nearest > radius ? nearest : radius) + STEP * 2

    while (heapLen > 0) {
      const id = heapPop()
      if (stamp[id] === closedMark) continue
      stamp[id] = closedMark

      const col = id % COLUMNS
      const row = (id / COLUMNS) | 0
      const px = sx + (col - originCol) * STEP
      const py = sy + (row - originRow) * STEP
      const d = dist(px, py, gx, gy)

      if (d <= thresh || d < bestDist) {
        advanceNoSlide(mapId, px, py, gx, gy)
        const endDist = dist(advX, advY, gx, gy)
        if (endDist < bestDist) {
          bestX = advX
          bestY = advY
          bestDist = endDist
          bestId = id
        }
        if (bestDist <= radius || (radius === 0 && blocked && bestDist <= nearest)) break
      }

      const baseCost = costs[id]!
      for (let dy = -1; dy <= 1; dy++) {
        const nr = row + dy
        if (nr < 0 || nr >= ROWS) continue
        const rowOff = nr * COLUMNS
        const qy = sy + (nr - originRow) * STEP
        for (let dx = -1; dx <= 1; dx++) {
          const nc = col + dx
          if (nc < 0 || nc >= COLUMNS) continue
          const next = rowOff + nc
          if (stamp[next] === closedMark) continue
          const cost = baseCost + (dx !== 0 && dy !== 0 ? DIAG_STEP : STEP)
          if (stamp[next] === openMark && cost >= costs[next]!) continue
          const qx = sx + (nc - originCol) * STEP
          if (!visible(mapId, px, py, qx, qy)) continue
          parent[next] = id
          costs[next] = cost
          stamp[next] = openMark
          heapPush(next, cost + dist(qx, qy, gx, gy))
        }
      }
    }

    if ((radius > 0 && bestDist > radius) || dist(sx, sy, bestX, bestY) === 0) return []

    let revLen = 1
    for (let id = bestId; id !== origin; id = parent[id]!) {
      const col = id % COLUMNS
      const row = (id / COLUMNS) | 0
      const px = sx + (col - originCol) * STEP
      const py = sy + (row - originRow) * STEP
      if (dist(px, py, bestX, bestY) !== 0) {
        revId[revLen++] = id
      }
    }

    const result: Point[] = []
    let lastX = sx
    let lastY = sy
    for (let i = revLen - 1; i >= 0; i--) {
      if (i > 0) {
        const prevIdx = i - 1
        let tx: number
        let ty: number
        if (prevIdx === 0) {
          tx = bestX
          ty = bestY
        } else {
          const nid = revId[prevIdx]!
          tx = sx + ((nid % COLUMNS) - originCol) * STEP
          ty = sy + (((nid / COLUMNS) | 0) - originRow) * STEP
        }
        if (visible(mapId, lastX, lastY, tx, ty)) continue
      }
      if (i === 0) {
        lastX = bestX
        lastY = bestY
      } else {
        const nid = revId[i]!
        lastX = sx + ((nid % COLUMNS) - originCol) * STEP
        lastY = sy + (((nid / COLUMNS) | 0) - originRow) * STEP
      }
      result.push({ x: lastX, y: lastY })
    }
    return result
  }

  function walkable(map: MapId, p: Point): boolean {
    return walkMapRaw(mapToId(map), p.x, p.y)
  }

  return { walkable, route, slide }
}
