import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Only these two repository fixtures and explicitly selected local art can enter a build.
const api = new URL('../../apps/api/content/internal/', import.meta.url)
const sources = new Map([
  ['tidepost', 'testsupport/worlddata/tidepost.json'],
  ['cowboy-bebop-tv', 'service/knowledge/worlddata/cowboy-bebop-tv.json']
])
const gallery = new URL('../../apps/web/public/art/', import.meta.url)
const read = url => JSON.parse(readFileSync(url, 'utf8'))

export function source(work) {
  const file = sources.get(work)
  if (!file) throw new Error('Unsupported work ' + work)
  return read(new URL(file, api))
}

export function artwork(item) {
  if (!/^(?:[a-z0-9-]+\/)*[a-z0-9-]+\.webp$/.test(item)) throw new Error('Invalid art path')
  return fileURLToPath(new URL(item, gallery))
}

export const entries = read(new URL('../src/content/portals.json', import.meta.url))

function requireText(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Missing text')
  return text
}

function unique(rows, slug) {
  const found = rows.filter(row => row.slug === slug)
  if (found.length !== 1) throw new Error('Missing or ambiguous slug ' + slug)
  return found[0]
}

export function portal(spec, world) {
  if (world.schema !== 1 || spec.work !== world.slug || !Number.isSafeInteger(spec.revision) || spec.revision < 1)
    throw new Error('Incorrect world or revision')
  const chapter = unique(world.chapters, spec.chapter)
  const scene = unique(chapter.scenes, spec.scene)
  if (chapter.blocks.filter(b => b.key === scene.block).length !== 1) throw new Error('Unknown block')
  if (!spec.actors.length || new Set(spec.actors.map(a => a.slug)).size !== spec.actors.length)
    throw new Error('Invalid cast')
  const id = [world.slug, chapter.slug, scene.slug].join('/')
  const actors = spec.actors.map(a => {
    const person = unique(world.people, a.slug)
    if (!scene.cast.includes(a.slug) || !chapter.cast.includes(a.slug)) throw new Error('Offstage ' + a.slug)
    if (person.portrait && person.portrait !== '/art/' + a.portrait) throw new Error('Wrong portrait')
    artwork(a.portrait)
    return {
      key: id + '/' + a.slug + '@' + spec.revision,
      slug: a.slug, name: requireText(person.name), portrait: 'art/' + a.portrait,
      moment: requireText(a.moment), action: requireText(a.action),
      echo: requireText(a.echo), token: requireText(a.token)
    }
  })
  artwork(spec.backdrop)
  return {
    id, work: world.slug, title: requireText(world.name),
    chapter: chapter.slug, episode: requireText(chapter.label), chapterTitle: requireText(chapter.name),
    scene: scene.slug, place: requireText(scene.place), excerpt: requireText(scene.text),
    block: scene.block, backdrop: 'art/' + spec.backdrop, actors
  }
}

export function library(specs = entries) {
  const catalog = specs.map(s => portal(s, source(s.work)))
  if (!catalog.length || new Set(catalog.map(p => p.id)).size !== catalog.length)
    throw new Error('Empty or duplicate entry')
  return catalog
}
