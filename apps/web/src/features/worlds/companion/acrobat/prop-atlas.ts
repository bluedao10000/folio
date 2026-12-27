import atlasUrl from './acrobat-props.png'
import atlasManifest from './acrobat-props.json'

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

let cachedAtlas: AcrobatPropAtlas | null = null

export function getAcrobatPropAtlas(onLoad?: () => void): AcrobatPropAtlas | null {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null
  if (cachedAtlas) {
    if (cachedAtlas.ready) {
      onLoad?.()
    } else if (onLoad) {
      cachedAtlas.image.addEventListener('load', onLoad, { once: true })
    }
    return cachedAtlas
  }

  const image = new Image()
  image.decoding = 'async'
  const atlas: AcrobatPropAtlas = {
    image,
    ready: false,
    frames: atlasManifest.frames as Record<AcrobatPropId, AcrobatPropRect>,
  }
  image.addEventListener(
    'load',
    () => {
      atlas.ready = image.naturalWidth > 0
      onLoad?.()
    },
    { once: true },
  )
  image.src = atlasUrl
  cachedAtlas = atlas
  return atlas
}
