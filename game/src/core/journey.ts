export interface Actor {
  key: string
  slug: string
  name: string
  portrait: string
  moment: string
  action: string
  echo: string
  token: string
}

export interface Portal {
  id: string
  work: string
  title: string
  chapter: string
  episode: string
  chapterTitle: string
  scene: string
  place: string
  block: string
  excerpt: string
  backdrop: string
  actors: readonly Actor[]
}

type Page =
  | { mode: 'cover' | 'shelf' }
  | { mode: 'scene', book: Portal }
  | { mode: 'meet' | 'echo', book: Portal, actor: Actor }

export type Journey = { page: Page, collected: readonly string[] }

export type Command =
  | { type: 'open' | 'back' | 'return' }
  | { type: 'visit', id: string }
  | { type: 'meet' | 'act', key: string }

export function begin(books: readonly Portal[], raw: string | null = null): Journey {
  const page = { mode: 'cover' } as const
  const keys = new Set(books.flatMap(b => b.actors.map(a => a.key)))
  try {
    const save = JSON.parse(raw ?? 'null')
    if (save?.version === 1 && Array.isArray(save.collected)) {
      const valid: string[] = save.collected.filter((k: unknown) => typeof k === 'string' && keys.has(k))
      return { page, collected: [...new Set(valid)] }
    }
  } catch { /* An unreadable save cannot block entry. */ }
  return { page, collected: [] }
}

export function advance(books: readonly Portal[], current: Journey, event: Command): Journey {
  const { page, collected } = current
  const go = (page: Page) => ({ page, collected })
  switch (event.type) {
    case 'open':
      if (page.mode === 'cover') return go({ mode: 'shelf' })
      break
    case 'visit': {
      if (page.mode !== 'shelf') break
      const book = books.find(b => b.id === event.id)
      if (book) return go({ mode: 'scene', book })
      break
    }
    case 'meet': {
      if (page.mode !== 'scene') break
      const actor = page.book.actors.find(a => a.key === event.key)
      if (actor) return go({ mode: 'meet', book: page.book, actor })
      break
    }
    case 'act':
      if (page.mode !== 'meet' || page.actor.key !== event.key) break
      return {
        page: { ...page, mode: 'echo' },
        collected: collected.includes(event.key) ? collected : [...collected, event.key]
      }
    case 'back':
      if (page.mode === 'shelf') return go({ mode: 'cover' })
      if (page.mode === 'meet' || page.mode === 'echo') return go({ mode: 'scene', book: page.book })
      if (page.mode === 'scene') return go({ mode: 'shelf' })
      break
    case 'return':
      if ('book' in page) return go({ mode: 'shelf' })
  }
  return current
}

export function letterReady(books: readonly Portal[], state: Journey): boolean {
  const visited = books.filter(book => book.actors.some(a => state.collected.includes(a.key)))
  return new Set(visited.map(book => book.work)).size >= 2
}
