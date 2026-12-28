import type { AcrobatCharacterTheme } from './themes'

export type AcrobatPropId =
  | 'shelf'
  | 'curtain'
  | 'windmill-stand'
  | 'lamp-lit'
  | 'lamp-off'
  | 'doll'
  | 'windmill-blades'
  | 'tray-soft'
  | 'tray-hard'
  | 'seed'
  | 'flower'
  | 'butterfly-wing'
  | 'swallow'

export type AcrobatPropRect = {
  x: number
  y: number
  w: number
  h: number
}

export type AcrobatPropAtlas = {
  image: HTMLImageElement
  ready: boolean
  frames: Record<AcrobatPropId, AcrobatPropRect>
}

const atlasCache = new Map<string, AcrobatPropAtlas>()
const inflightCache = new Map<string, Promise<AcrobatPropAtlas | null>>()

export function loadAcrobatPropAtlas(
  theme: AcrobatCharacterTheme,
  onReady?: (atlas: AcrobatPropAtlas) => void,
): void {
  if (!theme.loadPropAtlasSource || typeof window === 'undefined' || typeof Image === 'undefined') return
  const existing = atlasCache.get(theme.id)
  if (existing) {
    if (existing.ready) {
      onReady?.(existing)
    } else if (onReady) {
      existing.image.addEventListener('load', () => onReady(existing), { once: true })
    }
    return
  }

  let promise = inflightCache.get(theme.id)
  if (!promise) {
    promise = theme
      .loadPropAtlasSource()
      .then(
        source =>
          new Promise<AcrobatPropAtlas>(resolve => {
            const image = new Image()
            image.decoding = 'async'
            const atlas: AcrobatPropAtlas = {
              image,
              ready: false,
              frames: source.frames,
            }
            atlasCache.set(theme.id, atlas)
            const finish = () => {
              atlas.ready = image.naturalWidth > 0
              resolve(atlas)
            }
            image.addEventListener('load', finish, { once: true })
            image.addEventListener('error', finish, { once: true })
            image.src = source.url
          }),
      )
      .catch(() => null)
    inflightCache.set(theme.id, promise)
  }

  void promise.then(atlas => {
    if (atlas && atlas.ready) onReady?.(atlas)
  })
}
