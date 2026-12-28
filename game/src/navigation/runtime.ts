import { createB, type Navigator } from './optimized.ts'
import { createC } from './wasm.ts'

// Both file:// editions include the same bytes. An explicit TS selection skips decoding.
declare const NAV_WASM: string
let blood: Navigator | undefined
let typescript: Navigator | undefined
const fallback = () => typescript ??= createB()

function disable(reason: 'unsupported' | 'unavailable' | 'timeout' | 'init' | 'runtime', error?: unknown) {
  blood = undefined
  document.body.dataset.navEngine = 'ts'
  document.body.dataset.navFallback = reason
  console.warn('[navigation] using TypeScript', reason, error ?? '')
}

async function start() {
  if (new URLSearchParams(location.search).get('nav') === 'ts') {
    document.body.dataset.navEngine = 'ts'
    return
  }
  let timer: number | undefined
  try {
    if (typeof globalThis.WebAssembly?.instantiate !== 'function') return disable('unsupported')
    if (typeof NAV_WASM === 'undefined' || !NAV_WASM) return disable('unavailable')
    const bytes = Uint8Array.from(atob(NAV_WASM), c => c.charCodeAt(0))
    const timeout = new Promise<undefined>(resolve => { timer = window.setTimeout(resolve, 2500) })
    // A late instance must never replace the engine under an in-progress move.
    blood = await Promise.race([createC(bytes), timeout])
    if (!blood) return disable('timeout')
    document.body.dataset.navEngine = 'blood'
  } catch (error) {
    disable('init', error)
  } finally {
    window.clearTimeout(timer)
  }
}

let ready: Promise<void> | undefined
export function initNavigation() {
  return ready ??= start()
}

// Only trap calls into Wasm. A failure retries the exact same operation in TS,
// including the first keypress, and keeps all scenes on TS until the next load.
export const navigation: Navigator = {
  walkable(map, p) {
    if (blood) {
      try { return blood.walkable(map, p) } catch (error) { disable('runtime', error) }
    }
    return fallback().walkable(map, p)
  },
  route(map, start, goal, radius) {
    if (blood) {
      try { return blood.route(map, start, goal, radius) } catch (error) { disable('runtime', error) }
    }
    return fallback().route(map, start, goal, radius)
  },
  slide(map, start, delta) {
    if (blood) {
      try { return blood.slide(map, start, delta) } catch (error) { disable('runtime', error) }
    }
    return fallback().slide(map, start, delta)
  },
}
