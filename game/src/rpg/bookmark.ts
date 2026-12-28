// Chrome can transiently expose an empty or older localStorage area during
// file:// reloads. Keep a tab-local checkpoint before the first render saves.
const key = 'folio.game.rpg.1'

export function campaignStore(disabled: () => void) {
  const checkpoint = location.protocol === 'file:' ? key + ':' + location.pathname : null
  let revision = 0
  let previous = ''

  function timestamp(raw: string | null): number {
    if (!raw) return 0
    try {
      const v = JSON.parse(raw)
      return v?.version === 1 && v.flags && Number.isSafeInteger(v.savedAt) && v.savedAt > 0 ? v.savedAt : 0
    } catch { return 0 }
  }

  function read() {
    let raw: string | null = null
    try { raw = localStorage.getItem(key) } catch { disabled() }
    revision = timestamp(raw)
    if (checkpoint && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload') {
      try {
        const backup = sessionStorage.getItem(checkpoint)
        const last = timestamp(backup)
        if (last > revision) {
          revision = last
          return backup
        }
      } catch { /* The primary store remains usable without session storage. */ }
    }
    return raw
  }

  function write(save: object) {
    // Blur, pagehide and visibilitychange can all flush the same progress.
    // Entering preview must not change the campaign's serialized bookmark.
    const payload = JSON.stringify(save)
    if (payload !== previous) {
      revision = Math.max(Date.now(), revision + 1)
      previous = payload
    }
    const raw = checkpoint ? JSON.stringify({ ...save, savedAt: revision }) : payload
    if (checkpoint) {
      try { sessionStorage.setItem(checkpoint, raw) } catch { /* Best effort only. */ }
    }
    try { localStorage.setItem(key, raw) } catch { disabled() }
  }
  return { read, write }
}
