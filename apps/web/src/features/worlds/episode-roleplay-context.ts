import { serverKnowledgeApiUrl, type WorldOverview } from '@anime/shared/knowledge'
import { imageUrl, imageVariant } from '../../lib/images'
import { roleplayChapterHref, roleplaySlug } from './episode-roleplay-links'

export type RoleplayWorkCast = {
  slug: string
  name: string
  portrait?: string
}

export type RoleplayWorkContext = {
  title: string
  cover?: string
  edition?: string
  castPortraits?: string[]
  cast?: RoleplayWorkCast[]
  earlier: { episode: number; href: string }[]
}

export function publicRoleplayArt(chapters: readonly { image?: string | null }[]) {
  // A public work can reuse a chapter still under a resized URL or a cast
  // record. Compare the underlying image paths before showing the watch gate.
  const chapterImages = new Set<string>()
  for (const item of chapters) {
    const src = typeof item.image === 'string' && imageUrl(item.image)
    if (src) chapterImages.add(new URL(src).pathname)
  }
  function publicArt(reference: unknown) {
    if (typeof reference !== 'string' || /(?:^|\/)(?:episode[-_]|episode-scenes\/|episodes\/|scenes\/)/i.test(reference)) return
    const src = imageUrl(reference)
    if (src && !chapterImages.has(new URL(src).pathname)) return src
  }
  return publicArt
}

export async function readRoleplayWorkContext(work: string, chapter: string, episode: number, signal?: AbortSignal): Promise<RoleplayWorkContext | undefined> {
  if (!roleplaySlug(work)) return
  const origin = typeof window === 'undefined' ? serverKnowledgeApiUrl() : window.location.origin
  const endpoint = new URL('/api/v1/knowledge/worlds/' + encodeURIComponent(work), origin)
  const timeout = AbortSignal.timeout(2500)
  try {
    const response = await fetch(endpoint, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    if (!response.ok) {
      await response.body?.cancel()
      return
    }
    const overview: WorldOverview = await response.json()
    if (overview.work?.slug !== work || typeof overview.work.title !== 'string') return
    const chapters = overview.chapters ?? overview.storylines?.flatMap(line => line.chapters) ?? []
    const earlier = new Map<number, { episode: number; href: string }>()
    for (const item of chapters) {
      if (item.episode === undefined || !Number.isSafeInteger(item.episode) || item.episode < 1 || item.episode >= episode || !roleplaySlug(item.slug)) continue
      if (item.href === roleplayChapterHref(work, item.slug)) earlier.set(item.episode, { episode: item.episode, href: item.href })
    }
    const publicArt = publicRoleplayArt(chapters)
    const poster = publicArt(overview.work.hero_asset_key)
    const edition = typeof overview.work.edition_label === 'string' && overview.work.edition_label.trim()
      ? overview.work.edition_label.trim()
      : undefined
    const cast: RoleplayWorkCast[] = []
    const castPortraits: string[] = []
    const seenPortraits = new Set<string>()
    for (const person of overview.characters ?? []) {
      if (!person || typeof person.slug !== 'string' || typeof person.name !== 'string') continue
      const resolved = publicArt(person.portrait)
      const portrait = resolved ? person.portrait : undefined
      cast.push(portrait ? { slug: person.slug, name: person.name, portrait } : { slug: person.slug, name: person.name })
      if (portrait && resolved && castPortraits.length < 4) {
        const path = new URL(resolved).pathname
        if (!seenPortraits.has(path)) {
          seenPortraits.add(path)
          castPortraits.push(portrait)
        }
      }
    }
    const result: RoleplayWorkContext = {
      title: overview.work.title,
      cover: poster ? imageVariant(poster, 240) : undefined,
      earlier: [...earlier.values()].sort((a, b) => b.episode - a.episode).slice(0, 5),
    }
    if (edition) result.edition = edition
    if (castPortraits.length) result.castPortraits = castPortraits
    if (cast.length) result.cast = cast
    return result
  } catch {
    return
  }
}
