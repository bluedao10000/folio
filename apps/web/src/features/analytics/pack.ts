import { landingPack } from '../worlds/landing-pack'
import { returnPath } from '../reader/return-path'

// Email verification can run either inline or on /login with the preview
// marker carried only in its return path. Avoid claiming earlier guest visits.
function internalPreview() {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(location.search)
  return params.has('ops_preview') || (location.pathname === '/login' &&
    new URL(returnPath(params.get('returnTo')), location.origin).searchParams.has('ops_preview'))
}

function enabled() {
  try {
    if (typeof window === 'undefined') return false
    const current = localStorage.getItem('folio.baidu.enabled')
    return !internalPreview() &&
      (location.origin === 'https://www.codeiy.com' || ['localhost', '127.0.0.1'].includes(location.hostname)) &&
      (current === null ? localStorage.getItem('folio.analytics.consent') !== 'off' : current === '1') &&
      !/bot|crawler|spider|preview|headless/i.test(navigator.userAgent)
  } catch { return false }
}

function visit(create: boolean) {
  if (!enabled()) return
  const pack = landingPack(location.search)
  if (!pack) return
  try {
    const key = 'folio.pack.' + pack
    let visitor = sessionStorage.getItem(key)
    if (!visitor && create) {
      visitor = crypto.randomUUID()
      sessionStorage.setItem(key, visitor)
    }
    if (visitor) return pack + '/' + visitor
  } catch { /* Storage is optional. */ }
}

export function recordLanding() {
  const id = visit(true)
  if (!id) return
  void fetch('/reader-auth/pack/visit', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Pack-Visit': id },
    body: '{}', referrerPolicy: 'no-referrer', keepalive: true,
  }).catch(() => {})
}

// Separate first-party consent from campaign attribution. No new browser ID.
export function roleplayMetricHeaders(path: string): Record<string, string> {
  if (enabled() && (path === 'verify' || /^roleplay\/[^/]+\/[^/]+\/sessions\/[^/]+$/.test(path)))
    return { 'X-Roleplay-Metrics': '1' }
  return {}
}

export function packHeaders(path: string): Record<string, string> {
  if (path === 'verify' && internalPreview()) return { 'X-Pack-Opt-Out': '1' }
  const id = visit(false)
  if (!id) return {}
  const [, work, chapter] = /^(?:exploration|roleplay)\/([^/?]+)(?:\/([^/?]+))?/.exec(path) ?? []
  const [, , currentWork, , currentChapter] = location.pathname.split('/')
  const target = currentChapter || new URLSearchParams(location.search).get('chapter')
  if (!work || work !== currentWork || (path.startsWith('roleplay/') && chapter !== target)) return {}
  return { 'X-Pack-Visit': id }
}
