import assert from 'node:assert/strict'

const requested = process.env.FOLIO_TEST_NAV
if (requested && !['blood', 'ts'].includes(requested)) throw new Error('Invalid FOLIO_TEST_NAV')
const watched = new WeakSet()

export async function openGame(page, href) {
  const url = new URL(href)
  if (requested) url.searchParams.set('nav', requested)
  if (!watched.has(page)) {
    watched.add(page)
    page.on('console', message => {
      if (message.text().startsWith('[navigation]')) {
        console.error('Unexpected navigation fallback', message.text())
        process.exitCode = 1
      }
    })
  }
  await page.goto(url.href)
  await page.waitForSelector('body[data-nav-engine]', { state: 'attached' })
  assert.equal(await page.getAttribute('body', 'data-nav-engine'), requested || 'blood')
}
