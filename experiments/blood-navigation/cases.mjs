import assert from 'node:assert/strict'
import { maps, walkable } from '../../game/src/rpg/maps.ts'
import { route } from '../../game/src/rpg/navigation.ts'
import { portObject } from '../../game/src/rpg/night.ts'
import { road, RainRun } from '../../game/src/rain/scene.ts'

// Materialise once with A. Subsequent engines never select their own starts.
export function corpus() {
  const rows = []
  const add = (map, group, start, goal, r = 0) => {
    const {x, y} = goal
    rows.push({map, group, start, goal: {x, y}, r})
  }
  const radius = s => Math.min(s.radius ?? 94, 76)
  for (const [map, {spawn, spots}] of Object.entries(maps)) {
    for (const s of spots) {
      add(map, 'spot', spawn, s, radius(s))
      const feet = route(spawn, s, p => walkable(map, p), radius(s)).at(-1) ?? spawn
      for (const t of spots) if (s !== t) add(map, 'spot', feet, t, radius(t))
      if (s.id === 'captain') for (const binding of ['loan','keep']) {
        const signal = portObject({binding})
        add(map, 'story', feet, signal, Math.min(111, signal.reach))
      }
    }
  }
  add('library', 'story', maps.library.spawn, {x:334, y:614}, 76)
  const {x,y} = new RainRun(0).player
  for (const [map,{spawn}] of Object.entries({...maps, court: {spawn:{x,y}}})) {
    for (let x = 64; x < 1536; x += 128) for (let y = 64; y < 1024; y += 128) {
      const p = {x,y}
      const free = map === 'court' ? road(p) : walkable(map,p)
      add(map, free ? 'free' : 'blocked', spawn, p)
    }
  }
  assert.equal(rows.length,473)
  return rows
}

export function edgeCases() {
  const inputs = []
  function add(map, x, y, gx, gy, r = 0) {
    inputs.push({map, start:{x,y}, goal:{x:gx, y:gy}, r})
  }
  for (const r of [0,61.99,62,111]) add('harbor',682,380,682,204,r)
  add('court',1000,535,1080,535,7)
  add('court',1000.37,535.4,1080,535,7)
  add('court',1017,516,1018,517)
  // A chooses (672,460) first, but an entire segment passed to slide ends at x=673.
  add('alley',1200,500,369,517,76)
  for (const m of [...Object.keys(maps), 'court']) {
    const {x,y} = maps[m]?.spawn ?? {x:645,y:615}
    for (const r of [-1,Infinity,NaN,8]) add(m,x,y,x+8,y,r)
    add(m,x,y,1536,0)
    add(m,0,0,x,y)
    add(m,x,y,NaN,y)
    add(m,x,y,x,y)
    // A deterministic mix of fractional feet, different radii and corners.
    const valid = p => m==='court' ? road(p) : walkable(m,p)
    let seed = 73591
    const next = n => (seed = (Math.imul(seed,1664525)+1013904223) >>> 0) * n / 2**32
    for (let i=0;i<64;i++) {
      let a
      do { a={x:next(1536),y:next(1024)} } while (!valid(a))
      add(m,a.x,a.y,next(1536),next(1024),[0,0,7,76][i%4])
    }
  }
  return inputs
}
