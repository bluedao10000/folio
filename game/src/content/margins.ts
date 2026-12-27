import type { Portal } from '../core/journey.ts'

export const keepers = ['mio', 'captain', 'spike', 'ein'] as const
export type Keeper = typeof keepers[number]
export type Leaf = readonly [Keeper, Keeper]
export const port = (person: Keeper) => person === 'mio' || person === 'captain'
export const crosses = (a: Keeper, b: Keeper) => port(a) !== port(b)

// These annotations belong to the player's edition. They never change the source scene.
export const clues: Record<Keeper, string> = {
  mio: '把两截断掉的丝带重新系在一起。',
  captain: '再点一次名，给迟到的人留个位置。',
  spike: '从橱窗里的倒影看见相反的方向。',
  ein: '用爪印在雨里标出一条走过的路。'
}

export function findEdition(books: readonly Portal[]) {
  const references = new Map<Keeper, { book: Portal, actor: Portal['actors'][number] }>()
  for (const id of keepers) {
    const source = port(id) ? 'tidepost/last-ferry/ferry-register' : 'cowboy-bebop-tv/stray-dog-strut/chinatown-chase'
    const book = books.find(b => b.id === source)
    const actor = book?.actors.find(a => a.slug === id)
    if (!book || !actor) return null
    references.set(id, { book, actor })
  }
  return {
    signature: keepers.map(id => references.get(id)!.actor.key).join('|'),
    person: (id: Keeper) => references.get(id)!
  }
}
export type Edition = NonNullable<ReturnType<typeof findEdition>>

const marginalia: Record<string, string> = {
  'mio/ein': '丝带系住两枚爪印。顺着湿脚印走散的人，终于在绳结处碰了头。',
  'ein/mio': '爪印在岔路分开。阿澪沿着两条小路穿针，把断开的两页又缝在一起。',
  'mio/spike': '橱窗里的蝴蝶结刚好反了过来。换个方向拉，断掉的线也能重新系上。',
  'spike/mio': '阿澪照着倒影，反着打了一次结。原来那封没法拆开的信，只是系反了。',
  'captain/ein': '最后一次点名没有人答。纸面却多了四枚雨水印，一直通往等候的座位。',
  'ein/captain': '船长循着小小的湿脚印，在名册末尾添了一行。原来还有一个乘客没上船。',
  'captain/spike': '那声迟来的「到」，是从窗玻璃另一边传来的。朝相反的方向看，空位上有人了。',
  'spike/captain': '倒着读，名单上最末一个人成了第一个。船长决定等他答完再开船。'
}

export function margin([from, to]: Leaf) {
  const line = marginalia[from + '/' + to]
  if (!line) throw new Error('No cross-book margin for this pair')
  return line
}
