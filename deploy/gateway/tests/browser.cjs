const assert = require('node:assert/strict')
const { chromium } = require('playwright-core')

async function check() {
  const port = Number(process.argv[2])
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    args: [
      '--no-proxy-server',
      `--host-resolver-rules=MAP www.folio.example 127.0.0.1:${port}, MAP img.example.org 127.0.0.1:${port}`,
    ],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, ignoreHTTPSErrors: true })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const routes = []
    page.on('request', request => {
      if (request.resourceType() === 'image' && /^https?:/.test(request.url())) routes.push(request.url())
    })
    const site = 'https://www.folio.example'
    const loading = await browser.newPage({ viewport: { width: 390, height: 844 }, ignoreHTTPSErrors: true })
    const discoveryRequests = []
    loading.on('request', request => {
      if (new URL(request.url()).pathname === '/api/v1/knowledge/discovery') discoveryRequests.push(request.url())
    })
    let releaseScripts
    const scriptsReady = new Promise(resolve => { releaseScripts = resolve })
    await loading.route('**/assets/*.js', async route => {
      await scriptsReady
      await route.continue()
    })
    try {
      await loading.goto(site, { waitUntil: 'commit' })
      await loading.locator('.folio-landing-content #home-agent-heading').waitFor()
      assert.equal(await loading.locator('.folio-loading').count(), 0)
      releaseScripts()
      await loading.locator('#world').waitFor({ state: 'visible' })
      assert.equal(await loading.locator('.folio-landing-content').count(), 0)
      assert.equal(await loading.locator('img[fetchpriority="high"]').count(), 1)
      await loading.goto(site + '/works?q=' + encodeURIComponent('测试角色'))
      await loading.locator('.folio-tile strong', { hasText: '测试精选' }).waitFor()
      assert.equal(await loading.locator('.folio-tile').count(), 1)
      const checkThumbnail = async selector => {
        const thumbnail = loading.locator(selector)
        await thumbnail.scrollIntoViewIfNeeded()
        await loading.waitForFunction(s => document.querySelector(s)?.naturalWidth > 0, selector)
        assert.equal(new URL(await thumbnail.evaluate(img => img.currentSrc)).search, '?format=webp&w=240')
      }
      await checkThumbnail('.folio-tile img')
      await loading.goto(site + '/characters?work=fixture-lead&q=')
      await loading.locator('.folio-person strong', { hasText: '测试角色' }).waitFor()
      assert.equal(await loading.locator('.folio-person').count(), 1)
      await checkThumbnail('.folio-person img')
      assert.deepEqual(discoveryRequests, [])
      // A mismatched landing page must not overwrite the reader's current search.
      const search = site + '/works?q=' + encodeURIComponent('测试卡片')
      await loading.route(search, route => route.continue({ url: site + '/works?q=missing' }))
      await loading.goto(search)
      await loading.locator('.folio-tile strong', { hasText: '测试卡片' }).waitFor()
      assert.equal(discoveryRequests.length, 1)
      await loading.goto(site + '/work/harbor-frequency')
      await loading.getByRole('heading', { level: 1, name: '海港频率' }).waitFor()
      const reads = await loading.evaluate(() => performance.getEntriesByName(
        location.origin + '/api/v1/knowledge/worlds/harbor-frequency').map(entry => entry.initiatorType))
      assert.deepEqual(reads, ['link'], 'work overview must consume the single preloaded response')
    } finally {
      releaseScripts()
      await loading.close()
    }
    const noScript = await browser.newPage({ javaScriptEnabled: false, ignoreHTTPSErrors: true })
    await noScript.goto(site)
    assert.equal(await noScript.locator('.folio-loading').isVisible(), false)
    assert.equal(await noScript.locator('.folio-landing-content h1').isVisible(), true)
    const chapter = site + '/work/harbor-frequency/chapter/episode-1'
    await noScript.goto(chapter)
    assert.equal(await noScript.locator('link[rel="canonical"]').getAttribute('href'), chapter)
    assert.equal(await noScript.locator('script[type="application/ld+json"]').count(), 1)
    await noScript.close()
    console.log('PASS server-rendered home, delayed app handoff, directory search and no-script fallback')
    const checkImages = async (viewport, widths) => {
      const responses = new Map()
      viewport.on('response', response => {
        if (response.request().resourceType() === 'image') responses.set(response.url(), response)
      })
      await viewport.goto(site)
      await viewport.locator("#world").waitFor()
      const lead = viewport.locator('.folio-lead img').first()
      await lead.evaluate(img => img.decode())
      const offscreen = viewport.locator('.folio-scenes img').last()
      assert.ok(await offscreen.evaluate(img => img.getBoundingClientRect().top > innerHeight))
      assert.equal(await offscreen.getAttribute('src'), null)
      assert.equal(await offscreen.evaluate(img => img.getAttribute('srcset')), null)
      const selectors = [
        '.folio-lead img', '.folio-companions img', '.folio-cover img',
        '.folio-portrait img', '.folio-scenes img',
      ]
      for (const [i, selector] of selectors.entries()) {
        const image = viewport.locator(selector).first()
        await image.scrollIntoViewIfNeeded()
        await viewport.waitForFunction(s => document.querySelector(s)?.naturalWidth > 0, selector, { timeout: 5000 })
          .catch(async () => {
            const url = await image.evaluate(img => img.currentSrc)
            const response = responses.get(url)
            assert.fail(`${selector} did not load: ${url} (${response?.status() ?? 'no response'})`)
          })
        await image.evaluate(img => img.decode())
        const src = new URL(await image.evaluate(img => img.currentSrc))
        assert.equal(src.origin, 'https://img.example.org')
        assert.equal(src.search, `?format=webp&w=${widths[i]}`, selector)
        assert.equal(responses.get(src.href)?.status(), 200)
        assert.equal(responses.get(src.href).headers()['content-type'], 'image/webp')
        if (selector === '.folio-scenes img') {
          assert.equal((await image.boundingBox()).width, viewport.viewportSize().width < 680 ? 140 : 200)
        }
        if (i === 0) assert.equal(await image.getAttribute('fetchpriority'), 'high')
        if (i > 1) assert.equal(await image.getAttribute('loading'), 'lazy')
      }
      const preSized = viewport.locator('.folio-portrait > img').last()
      await preSized.scrollIntoViewIfNeeded()
      await viewport.waitForFunction(() => document.querySelector('.folio-portrait > img[src*="w=320"]')?.naturalWidth > 0)
      await preSized.evaluate(img => img.decode())
      assert.match(await preSized.getAttribute('src'), /\?format=webp&w=320$/)
      assert.equal(await preSized.evaluate(img => img.currentSrc), await preSized.getAttribute('src'))
    }
    await checkImages(page, [800, 480, 360, 360, 360])
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, ignoreHTTPSErrors: true })
    // With companions the desktop lead is capped at 620 CSS px (first fitting variant: 800).
    await checkImages(desktop, [800, 480, 240, 240, 240])
    await desktop.close()
    const coldVariant = url => url.hostname === 'img.example.org' && url.search === '?format=webp&w=480'
    await page.route(coldVariant, route => route.fulfill({ status: 503 }))
    await page.reload()
    const fallback = page.locator('.folio-companions .folio-companion-media > img').first()
    await fallback.scrollIntoViewIfNeeded()
    await page.locator('.folio-companions img[data-artwork-state="original"]').first().waitFor({ timeout: 5000 })
    await fallback.evaluate(img => img.decode())
    assert.equal(new URL(await fallback.evaluate(img => img.currentSrc)).search, '')
    await page.unroute(coldVariant)
    console.log('PASS responsive home images at 390px/2x and 1440px/1x, pre-sized URLs and 503 fallback')
    await page.goto(chapter)
    // A chapter without roleplay opens its own episode in the work conversation.
    await page.getByRole('heading', { name: '夜间信号' }).waitFor({ timeout: 8000 })
    await page.getByRole('textbox', { name: '关于《海港频率》的问题' }).waitFor({ timeout: 8000 })
    assert.equal(page.url(), chapter)
    assert.equal(await page.locator('#chapter-body').count(), 0)
    await page.waitForFunction(() => performance.getEntriesByName('first-contentful-paint').length > 0)
    const paint = await page.evaluate(() => ({
      ttfb: Math.round(performance.getEntriesByType('navigation')[0].responseStart),
      fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0),
      width: document.documentElement.scrollWidth,
    }))
    assert.equal(paint.width, 390)
    console.log('Chapter on isolated 390px browser', paint)
    assert.ok(routes.length > 0 && routes.every(url => url.startsWith('https://img.example.org/i/')), routes.join('\n'))
    assert.deepEqual(errors, [])
    console.log('PASS 390px chapter deep link, image loading and conversation fallback')
  } finally {
    await browser.close()
  }
}

check().catch(error => {
  console.error(error)
  process.exitCode = 1
})
