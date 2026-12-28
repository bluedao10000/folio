import { getWorld, serverKnowledgeApiUrl, type CharacterCard, type ChapterCard } from '@anime/shared/knowledge'
import { episodeRoleplayHref, roleplayChapterHref, roleplaySlug } from './episode-roleplay-links'
import { latestRevision } from './latest-updates'
import { buildCastIdMap, hasSceneCredit } from './roleplay-cast'
import { readableChapters } from './work-chat-data'

type Status = { title?: string; workTitle?: string; episode: number; status: 'aired' | 'scheduled'; revision?: number; characterAvailable?: boolean; characters?: string[] }

export async function publicRoleplayStatus(work: string, chapter: string, timeout: number, signal?: AbortSignal, character?: string | string[]): Promise<Status | undefined> {
  const server = typeof window === 'undefined'
  const origin = server ? serverKnowledgeApiUrl() : window.location.origin
  const prefix = server ? '/api/v1/reader/' : '/reader-auth/'
  const deadline = AbortSignal.timeout(timeout)
  try {
    const endpoint = new URL(`${prefix}roleplay/${encodeURIComponent(work)}/${encodeURIComponent(chapter)}/status`, origin)
    if (Array.isArray(character)) endpoint.searchParams.set('characters', character.join(','))
    else if (character) endpoint.searchParams.set('character', character)
    const response = await fetch(endpoint, {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    })
    if (!response.ok) {
      await response.body?.cancel()
      return
    }
    const value: unknown = await response.json()
    if (typeof value !== 'object' || value === null || !('episode' in value) || !('status' in value) ||
      typeof value.episode !== 'number' || !Number.isSafeInteger(value.episode) || value.episode < 1 ||
      (value.status !== 'aired' && value.status !== 'scheduled')) return
    const title = 'title' in value && typeof value.title === 'string' ? value.title : undefined
    const workTitle = 'workTitle' in value && typeof value.workTitle === 'string' ? value.workTitle : undefined
    const revision = 'revision' in value ? latestRevision(value.revision) : undefined
    const characterAvailable = 'characterAvailable' in value && typeof value.characterAvailable === 'boolean'
      ? value.characterAvailable : undefined
    const characters = 'characters' in value && Array.isArray(value.characters)
      ? value.characters.filter(roleplaySlug) : undefined
    return { title, workTitle, episode: value.episode, status: value.status, revision, characterAvailable, characters }
  } catch {
    return
  }
}

async function characterScope(work: string, character: string, appearances: ChapterCard[], signal?: AbortSignal) {
  try {
    const world = await getWorld(work)
    if (world.work.slug !== work || signal?.aborted) return
    const ids = [...buildCastIdMap(world.characters, work)]
      .filter(([, slug]) => slug === character).map(([id]) => id)
    if (!ids.length) return
    // Recent scene releases may postdate the character page's recorded appearances.
    const recent = readableChapters(world)
    const present = new Set(recent.map(ch => ch.slug))
    return { ids, source: [...appearances.filter(ch => !present.has(ch.slug)), ...recent] }
  } catch {
    // No complete cast to verify ownership. Keep only the direct character lookup.
    return { ids: [character], source: appearances }
  }
}

function recentChapters(source: ChapterCard[], limit: number) {
  return [...new Map(source.filter(chapter => roleplaySlug(chapter.slug))
    .map(chapter => [chapter.slug, chapter])).values()].slice(-limit).reverse()
}

export async function characterRoleplayLinks(work: string, character: string, appearances: ChapterCard[], signal?: AbortSignal) {
  if (!roleplaySlug(work) || !roleplaySlug(character)) return []
  const scope = hasSceneCredit(work, character)
    ? await characterScope(work, character, appearances, signal) : { ids: [character], source: appearances }
  if (!scope || signal?.aborted) return []
  const chapters = recentChapters(scope.source, 8)
  const lookup = scope.ids.length > 1 ? scope.ids : character
  const candidates = await Promise.all(chapters.map(async chapter => {
    const status = await publicRoleplayStatus(work, chapter.slug, 2500, signal, lookup)
    if (status?.status !== 'aired' || status.revision === undefined ||
        (chapter.episode && chapter.episode !== status.episode)) return []
    const matched = typeof lookup === 'string' ? (status.characterAvailable ? character : undefined)
      : lookup.find(id => status.characters?.includes(id))
    if (!matched) return []
    const canonical = roleplayChapterHref(work, chapter.slug)
    return [{ chapter, href: episodeRoleplayHref(canonical, { kind: 'character', revision: status.revision, character: matched }) }]
  }))
  return candidates.flat()
}

type CharacterLinks = Map<string, { href: string; episode: number }>

// Published Ops scenes use cast- plus the first six SHA-256 bytes of the name.
// Only match names already visible and unambiguous in the work's public cast.
async function castIds(work: string, people: Pick<CharacterCard, 'slug' | 'name'>[]) {
  return buildCastIdMap(people, work)
}

// Focus on recent releases. Show each batch of matches as it arrives,
// without scanning hundreds of episodes on a long-running series.
export async function workRoleplayLinks(
  work: string,
  chapters: Pick<ChapterCard, 'slug' | 'episode'>[],
  characters: Pick<CharacterCard, 'slug' | 'name'>[],
  signal: AbortSignal,
  onMatch?: (links: CharacterLinks) => void,
  targetSlugs?: Iterable<string>,
) {
  const links: CharacterLinks = new Map()
  if (!roleplaySlug(work)) return links
  const ids = await castIds(work, characters)
  const scoped = targetSlugs ? new Set(targetSlugs) : undefined
  const remaining = new Set([...ids.values()].filter(slug => !scoped || scoped.has(slug)))
  const newest = chapters.filter(chapter => roleplaySlug(chapter.slug)).slice(-12).reverse()
  // The home dock checks up to six works in parallel. For a single portrait
  // probe an older episode only if the newer one didn't match.
  const batchSize = scoped?.size === 1 ? 1 : 4
  for (let i = 0; i < newest.length && remaining.size && !signal.aborted; i += batchSize) {
    const batch = newest.slice(i, i + batchSize)
    const previous = links.size
    const requested = [...ids.keys()].filter(id => remaining.has(ids.get(id)!))
    for (let j = 0; j < requested.length && !signal.aborted; j += 100) {
      const cast = requested.slice(j, j + 100)
      const statuses = await Promise.all(batch.map(chapter => publicRoleplayStatus(work, chapter.slug, 2500, signal, cast)))
      statuses.forEach((status, index) => {
        const chapter = batch[index]
        if (status?.status !== 'aired' || !status.revision || (chapter.episode && chapter.episode !== status.episode)) return
        for (const character of status.characters ?? []) {
          const slug = ids.get(character)
          if (!slug || !cast.includes(character) || !remaining.delete(slug)) continue
          const href = episodeRoleplayHref(roleplayChapterHref(work, chapter.slug),
            { kind: 'character', revision: status.revision, character })
          links.set(slug, { href, episode: status.episode })
        }
      })
    }
    if (links.size > previous && !signal.aborted) onMatch?.(new Map(links))
  }
  return links
}

export async function resolveCharacterTarget(
  work: string,
  character: Pick<CharacterCard, 'slug' | 'name'>,
  appearances: ChapterCard[],
  signal?: AbortSignal,
) {
  if (!roleplaySlug(work) || !roleplaySlug(character.slug)) return undefined
  const scope = await characterScope(work, character.slug, appearances, signal)
  if (!scope) return undefined
  const cast = scope.ids
  // Character credits and the public work catalogue may arrive in different orders.
  const source = scope.source.every(chapter => chapter.episode)
    ? [...scope.source].sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0))
    : scope.source
  const recent = recentChapters(source, 12)
  for (let i = 0; i < recent.length && !signal?.aborted; i += 4) {
    const batch = recent.slice(i, i + 4)
    // Launch in parallel, but only wait for chapters newer than a match.
    // A slow older release must not delay opening an available latest scene.
    const statuses = batch.map(chapter => publicRoleplayStatus(work, chapter.slug, 2500, signal, cast))
    for (let idx = 0; idx < statuses.length; idx++) {
      const status = await statuses[idx]
      if (signal?.aborted) return
      const chapter = batch[idx]
      if (status?.status !== 'aired' || status.revision === undefined ||
          (chapter.episode && chapter.episode !== status.episode)) continue
      const matched = cast.find(id => status.characters?.includes(id))
      if (!matched) continue
      return {
        chapter: chapter.slug,
        target: { kind: 'character' as const, revision: status.revision, character: matched },
        episode: status.episode,
      }
    }
  }
  return undefined
}

export async function resolveCharacterRoleplay(
  work: string,
  character: Pick<CharacterCard, 'slug' | 'name'>,
  appearances: ChapterCard[],
  signal?: AbortSignal,
) {
  const match = await resolveCharacterTarget(work, character, appearances, signal)
  if (!match) return
  return { href: episodeRoleplayHref(roleplayChapterHref(work, match.chapter), match.target), episode: match.episode }
}
