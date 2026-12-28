import type { Person } from './actors.ts'
import type { Point } from './navigation.ts'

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

export function terrain(region: Region, {x,y}: Point) {
  if (x < 27 || x > 1509 || y < 92 || y > 998) return false
  if (region === 'library') {
    if(y<356||x<56||x>1472)return false
    if(x<194&&y<596||x<134&&y<624)return false
    if(x>1328&&y<498||x>1429&&y<548)return false
    if(x<136&&y>759||x<282&&y>884)return false
    if(x>1375&&y>767||x>1212&&y>866)return false
    return true
  }
  if (region === 'harbor') {
    if (y < 266 || y < 307 && x > 245 && x < 418 || y < 289 && Math.abs(x-517) < 27) return false
    if (x < 247 && y < 462 || x < 186 && y < 509 || x < 80 && y < 548) return false
    if (x > 1331 && y < 388 || x > 1280 && y > 402 && y < 494 || x>1390 && y<537) return false
    if (x > 1208 && x < 1318 && y < 307) return false
    if (y > 624 && (x < 123 + (y-624)*1.46 || x > 1465 - (y-624)*1.85)) return x>597 && x<852
    if (y > 850 && (x < 591 || x > 856)) return false
    // Stacks of cargo in the square.
    if (x > 565 && x < 703 && y > 475 && y < 566) return false
    if (x > 951 && x < 1061 && y > 596 && y < 683) return false
    return true
  }
  if (y < 382) return x > (y < 204 ? 603 : 549) && x < 982
  if (y > 662) return x > 551 && x < 968
  if (x > 1380 && y > 590 || x > 1138 && y > 638 || x < 343 && y > 625) return false
  return !(x > 645 && x < 738 && y > 465 && y < 567)
}

export function walkable(region: Region, p: Point) {
  return terrain(region, p) && !maps[region].spots.some(s => s.role && s.role !== 'dog' &&
    Math.abs(s.y-p.y) < 21 && Math.abs(s.x-p.x) < 35)
}
export const distance = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y)
