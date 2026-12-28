// No game code. Exercise separate browser contexts to exclude competing writers.
// Run with Node 24 from any directory. A race may not reproduce on every machine.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(new URL('../../game/package.json', import.meta.url))('playwright-core')
const dir = mkdtempSync(join(tmpdir(), 'folio-storage-'))
const html = '<!doctype html><meta charset="utf-8"><body>ledger probe'
const path = join(dir, 'empty.html')
writeFileSync(path, html)
const server = createServer((_, response) => {
  response.setHeader('Content-Type', 'text/html')
  response.end(html)
})
const browser = await chromium.launch({ channel: 'chrome' })
const samples = []

async function run(index, mode) {
  const page = await browser.newPage({ isMobile: true, hasTouch: true })
  const protocol = index % 2 ? 'file' : 'http'
  await page.addInitScript(() => {
    window.early = [localStorage.getItem('a'), sessionStorage.getItem('a'), history.state?.a]
  })
  const url = protocol === 'file' ? pathToFileURL(path).href : 'http://127.0.0.1:' + server.address().port + '/'
  await page.goto(url)
  for (let k = 0; k < 35; k++) {
    const id = index + '-' + k
    await page.evaluate(value => {
      localStorage.setItem('a', value)
      sessionStorage.setItem('a', value)
      history.replaceState({ a: value }, '')
    }, id)
    await page.reload()
    const values = await page.evaluate(() => [...window.early, localStorage.getItem('a')])
    samples.push({ mode, protocol, id, values })
  }
  await page.close()
}

try {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const ids = Array.from({ length: 8 }, (_, i) => i)
  await Promise.all(ids.map(i => run(i, 'parallel')))
  for (const i of ids) await run(i, 'serial')
  const filename = join(dir, 'results.json')
  writeFileSync(filename, JSON.stringify({ chrome: browser.version(), samples }, null, 2))
  console.log(filename)
  for (const mode of ['parallel', 'serial']) for (const protocol of ['file', 'http']) {
    const group = samples.filter(s => s.protocol === protocol && s.mode === mode)
    console.log(mode, protocol, group.length, 'mismatches [local, session, history, local after load]',
      [0, 1, 2, 3].map(i => group.filter(s => s.values[i] !== s.id).length))
  }
} finally {
  await browser.close()
  server.close()
}
