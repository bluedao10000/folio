import type { Person } from './actors.ts'
import type { Point } from './navigation.ts'
import {
  insideNpc,
  terrainAlley,
  terrainHarbor,
  terrainLibrary,
} from '../navigation/rules.ts'

export type Region = 'library' | 'harbor' | 'alley'
export type Place = 'sign'|'signal'|'pharmacy'|'keeper'|'harbor'|'alley'|'chest'|'desk'|'exit'|'mio'|'captain'|'ticket'|'bench'|'dog'|'lamp'|'traveler'|'stall'
export type Spot = Point & { id: Place, name: string, role?: Person, radius?: number }
type Layout = { title: string, subtitle: string, spawn: Point, spots: Spot[] }
export const maps: Record<Region, Layout> = {
  library: {
    title: '潮汐书局', subtitle: '星月书厅', spawn: { x: 768, y: 598 },
    spots: [
      { id:'pharmacy', x:768, y:372, name:'药屋少女的呢喃', radius:101 },
      { id:'harbor', x:353, y:372, name:'潮汐邮局', radius:104 },
      { id:'alley', x:1192, y:372, name:'星际牛仔', radius:104 },
      { id:'keeper', x:608, y:524, role:'keeper', name:'馆主 · 汐' },
      { id:'desk', x:214, y:448, name:'旧账本' },
      { id:'chest', x:1341, y:815, name:'星砂箱' }
    ]
  },
  harbor: {
    title:'白帆港', subtitle:'潮汐邮局 · 末班渡船', spawn: { x:768, y:658 },
    spots: [
      { id:'mio', x:415, y:523, role:'mio', name:'阿澪' },
      { id:'captain', x:1166, y:365, role:'captain', name:'渡船船长' },
      { id:'ticket', x:424, y:298, name:'风里的纸片', radius:60 },
      { id:'bench', x:1346, y:499, name:'长椅下' },
      { id:'exit', x:737, y:939, name:'返回书局', radius:74 }
    ]
  },
  alley: {
    title:'唐人街', subtitle:'星际牛仔 · 第 2 集', spawn:{ x:758, y:770 },
    spots: [
      { id:'dog', x:369, y:517, role:'dog', name:'爱因' },
      { id:'lamp', x:1034, y:645, name:'熄灭的路灯', radius:78 },
      { id:'traveler', x:834, y:198, role:'traveler', name:'斯派克' },
      { id:'stall', x:180, y:391, name:'面摊' },
      { id:'exit', x:769, y:949, name:'返回书局', radius:74 }
    ]
  }
}

export function terrain(region: Region, { x, y }: Point) {
  if (region === 'library') return terrainLibrary(x, y)
  if (region === 'harbor') return terrainHarbor(x, y)
  return terrainAlley(x, y)
}

export function blocksMovement(spot: Spot) {
  return !!spot.role && spot.role !== 'dog'
}

export function walkable(region: Region, p: Point) {
  return terrain(region, p) && !maps[region].spots.some(s =>
    blocksMovement(s) && insideNpc(s.x - p.x, s.y - p.y))
}
export const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y)
