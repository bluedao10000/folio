export type Point = { x: number, y: number }
export type Walkable = (p: Point) => boolean

const width = 1536, height = 1024, step = 8
const columns = width / step, size = columns * (height / step)
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const inside = (p: Point) => p.x >= 0 && p.x < width && p.y >= 0 && p.y < height

// Each step spans at most one pixel per axis. Both side cells must be clear
// before a diagonal can pass through a corner, including during smoothing.
function advance(a: Point, b: Point, walk: Walkable, sliding: boolean): Point {
  const dx = b.x - a.x, dy = b.y - a.y
  const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)))
  let p = a
  for (let i = 1; i <= n; i++) {
    const x = sliding ? p.x + dx / n : a.x + dx * (i / n)
    const y = sliding ? p.y + dy / n : a.y + dy * (i / n)
    const side = { x, y: p.y }, vertical = { x: p.x, y }
    const horizontalOK = x === p.x || walk(side)
    const verticalOK = y === p.y || walk(vertical)
    const next = i === n && !sliding ? b : { x, y }
    if (horizontalOK && verticalOK && (x === p.x || y === p.y || walk(next))) {
      p = next
    } else if (!sliding) {
      break
    } else if (horizontalOK && x !== p.x && (!verticalOK || Math.abs(dx) >= Math.abs(dy))) {
      p = side
    } else if (verticalOK && y !== p.y) {
      p = vertical
    } else break
  }
  return p
}

export function slide(start: Point, delta: Point, canWalk: Walkable): Point {
  const walk = (p: Point) => inside(p) && canWalk(p)
  if (!walk(start) || !Number.isFinite(delta.x) || !Number.isFinite(delta.y)) return start
  return advance(start, { x: start.x + delta.x, y: start.y + delta.y }, walk, true)
}

type Entry = { id: number, score: number }
function push(heap: Entry[], entry: Entry) {
  let i = heap.length
  while (i > 0) {
    const parent = (i - 1) >> 1
    if (heap[parent]!.score <= entry.score) break
    heap[i] = heap[parent]!
    i = parent
  }
  heap[i] = entry
}
function pop(heap: Entry[]) {
  const root = heap[0]!, tail = heap.pop()!
  if (heap.length) {
    let i = 0
    while (2 * i + 1 < heap.length) {
      let child = 2 * i + 1
      if (child + 1 < heap.length && heap[child + 1]!.score < heap[child]!.score) child++
      if (heap[child]!.score >= tail.score) break
      heap[i] = heap[child]!
      i = child
    }
    heap[i] = tail
  }
  return root.id
}

export function route(start: Point, goal: Point, canWalk: Walkable, radius = 0): Point[] {
  const walk = (p: Point) => inside(p) && canWalk(p)
  if (!walk(start) || !inside(goal) || !Number.isFinite(radius) || radius < 0 || distance(start, goal) <= radius) return []
  const visible = (a: Point, b: Point) => advance(a, b, walk, false) === b
  const direct = advance(start, goal, walk, false)
  if (distance(direct, goal) <= radius) return [direct]

  // Anchor the lattice at the actual feet to avoid snapping through scenery.
  const origin = Math.floor(start.y / step) * columns + Math.floor(start.x / step)
  const point = (id: number) => ({
    x: start.x + (id % columns - origin % columns) * step,
    y: start.y + (Math.floor(id / columns) - Math.floor(origin / columns)) * step
  })
  const parent = new Int32Array(size).fill(-1)
  const costs = new Float64Array(size).fill(Infinity)
  const closed = new Uint8Array(size)
  const queue: Entry[] = [{ id: origin, score: 0 }]
  costs[origin] = 0
  let best = direct, bestId = origin
  const blocked = !walk(goal)
  // A blocked tap should not force a flood of the whole map in the usual case.
  let nearest = Infinity
  if (blocked) {
    for (let id = 0; id < size; id++) {
      const p = point(id), d = distance(p, goal)
      if (d < nearest && walk(p)) nearest = d
    }
    if (radius > 0 && nearest > radius + step * 2) return []
  }
  while (queue.length) {
    const id = pop(queue)
    if (closed[id]) continue
    closed[id] = 1
    const p = point(id), d = distance(p, goal)
    if (d <= Math.max(radius, blocked ? nearest : 0) + step * 2 || d < distance(best, goal)) {
      const end = advance(p, goal, walk, false)
      if (distance(end, goal) < distance(best, goal)) {
        best = end
        bestId = id
      }
      if (distance(best, goal) <= radius || (!radius && blocked && distance(best, goal) <= nearest)) break
    }
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (id % columns + dx < 0 || id % columns + dx >= columns) continue
        const next = id + dx + dy * columns
        if (next < 0 || next >= size || closed[next]) continue
        const cost = costs[id]! + (dx && dy ? step * Math.SQRT2 : step)
        if (cost >= costs[next]!) continue
        const q = point(next)
        if (!visible(p, q)) continue
        parent[next] = id
        costs[next] = cost
        push(queue, { id: next, score: cost + distance(q, goal) })
      }
    }
  }
  if ((radius > 0 && distance(best, goal) > radius) || !distance(start, best)) return []
  const reverse = [best]
  for (let id = bestId; id !== origin; id = parent[id]!) {
    const p = point(id)
    if (distance(p, reverse[0]!)) reverse.push(p)
  }
  const result: Point[] = []
  let last = start
  for (let i = reverse.length - 1; i >= 0; i--) {
    if (i > 0 && visible(last, reverse[i - 1]!)) continue
    last = reverse[i]!
    result.push(last)
  }
  return result
}
