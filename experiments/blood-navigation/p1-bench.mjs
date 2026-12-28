// Node 24 · node experiments/blood-navigation/p1-bench.mjs
// Run the resulting function body on a blank page or open the self-contained HTML.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { loadNavigationAsset } from '../../game/tools/navigation-asset.mjs'
import { corpus } from './cases.mjs'
import { createA } from './reference.mjs'

const root = resolve(import.meta.dirname, '../..')
const { build } = createRequire(resolve(root, 'game/package.json'))('esbuild')
const wasm = await loadNavigationAsset()
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const reference = createA()
const rows = corpus().map(({map, start, goal, r, group}) => {
  const dx = goal.x - start.x, dy = goal.y - start.y
  const scale = (245 / 60) / Math.max(1, Math.hypot(dx, dy))
  const delta = {x: dx * scale, y: dy * scale}
  const step = reference.slide(map, start, delta)
  let end = step
  for (let frame = 1; frame < 60; frame++) end = reference.slide(map, end, delta)
  return {map, start, goal, r, group, delta, free: reference.walkable(map, goal),
    path: reference.route(map, start, goal, r), step, end}
})
// Freeze the inputs AND expected results from pre-P1 game sources (7e1906ef).
const casesHash = sha256(JSON.stringify(rows))
assert.equal(casesHash, 'f7850c8692946d938d0a87166f91ccf852c50650ae8f9d5deb69ff1caea10de5')

async function factory(search) {
  const { outputFiles } = await build({
    entryPoints: [resolve(root, 'game/src/navigation/runtime.ts')],
    target: 'es2022', write: false, bundle: true, minify: true, format: 'iife', globalName: 'runtime',
    // WebDriver's about:blank has no query string. Each bundle has its own module singleton.
    define: { NAV_WASM: JSON.stringify(wasm.toString('base64')), 'location.search': JSON.stringify(search) },
  })
  return '() => {\n' + outputFiles[0].text + '\nreturn runtime\n}'
}

async function measure(B, C, rows, provenance) {
  const status = document.body.dataset
  const now = () => performance.now()
  const same = (a, b) => a.x === b.x && a.y === b.y
  const route = (engine, row) => engine.route(row.map, row.start, row.goal, row.r)
  const repeats = row => row.group === 'blocked' ? 2 : 4
  const indices = rows.map((_, i) => i)
  const maps = [...new Set(rows.map(r => r.map))]
  const expectedEngine = id => {
    if (status.navEngine !== id || status.navFallback) {
      throw Error('Expected ' + id + ', got ' + status.navEngine + ' / ' + status.navFallback)
    }
  }
  const engines = {}, startup = {}, trials = []
  for (const [id, load] of [['ts', B], ['blood', C]]) {
    const runtime = load()
    const engine = engines[id] = runtime.navigation
    const t = now()
    await runtime.initNavigation()
    const initMs = now() - t
    expectedEngine(id)
    const at = now()
    const first = route(engine, rows[0])
    startup[id] = {initMs, firstRouteMs: now() - at, active: status.navEngine}
    // Untimed warm-up and exact path, collision and 60-step movement checks.
    for (const i of indices) {
      const {map, start, goal, free, path, delta, step, end} = rows[i]
      const result = i === 0 ? first : route(engine, rows[i])
      if (result.length !== path.length || path.some((p, k) => !same(result[k], p))) {
        throw Error(id + ' route mismatch at ' + i)
      }
      if (!engine.walkable(map, start) || engine.walkable(map, goal) !== free) {
        throw Error(id + ' collision mismatch at ' + i)
      }
      let p = engine.slide(map, start, delta)
      if (!same(p, step)) throw Error(id + ' slide mismatch at ' + i)
      for (let frame = 1; frame < 60; frame++) p = engine.slide(map, p, delta)
      if (!same(p, end)) throw Error(id + ' movement mismatch at ' + i)
    }
    expectedEngine(id)
  }

  // Use the same batch size and per-target repetitions as P0. Group by map
  // to measure wall time without adding hundreds of quantized Safari samples.
  const routeCalls = rows.reduce((n, r) => n + repeats(r), 0)
  const slideCalls = rows.length * 60
  for (let round = 0; round < 5; round++) {
    const order = indices.map(i => (i * 167 + 29 * round) % rows.length)
    const batches = maps.map((_, i) => {
      const map = maps[(i + round) % maps.length]
      return {map, indices: order.filter(i => rows[i].map === map)}
    })
    for (const id of round % 2 ? ['blood', 'ts'] : ['ts', 'blood']) {
      await new Promise(done => setTimeout(done, 0))
      const engine = engines[id], mapMs = {}, times = []
      let checksum = 0
      const t = now()
      for (const batch of batches) {
        const begin = now()
        for (const i of batch.indices) {
          const row = rows[i], n = repeats(row)
          const at = now()
          for (let k = 0; k < n; k++) {
            const path = route(engine, row)
            checksum += path.length + (path.at(-1)?.x ?? 0)
          }
          times[i] = (now() - at) / n
        }
        mapMs[batch.map] = now() - begin
      }
      const wallMs = now() - t
      const at = now()
      for (const {map, start, delta} of rows) {
        let p = start
        for (let frame = 0; frame < 60; frame++) p = engine.slide(map, p, delta)
        checksum += p.x + p.y
      }
      const slideMs = now() - at
      // Both runtimes share the blank document. Blood initialized last and
      // any fallback would change these attributes permanently.
      expectedEngine('blood')
      if (trials.length && trials.at(-1).round === round && trials.at(-1).checksum !== checksum) {
        throw Error('Diverging results in round ' + round)
      }
      trials.push({round, id, wallMs, mapMs, times, slideMs, checksum})
    }
  }
  const q = (values, p = .5) => values.sort((a, b) => a - b)[Math.ceil(values.length * p) - 1]
  const summary = {}
  for (const id of Object.keys(engines)) {
    const runs = trials.filter(t => t.id === id)
    const median = fn => q(runs.map(fn))
    const times = indices.map(i => median(t => t.times[i]))
    function distribution(match) {
      const values = times.filter((_, i) => match(rows[i]))
      return {n: values.length, p50: q(values), p95: q(values, .95), max: Math.max(...values),
        overFrame: values.filter(ms => ms > 1000 / 60).length}
    }
    const groups = {}, byMap = {}
    for (const group of ['spot', 'story', 'free', 'blocked']) groups[group] = distribution(r => r.group === group)
    for (const map of maps) {
      byMap[map] = {wallMs: median(t => t.mapMs[map]),
        calls: rows.filter(r => r.map === map).reduce((n, r) => n + repeats(r), 0),
        blocked: distribution(r => r.map === map && r.group === 'blocked')}
    }
    const slideMs = median(t => t.slideMs)
    summary[id] = {wallMs: median(t => t.wallMs), slideMs, slideUs: slideMs * 1000 / slideCalls,
      all: distribution(() => true), groups, byMap}
  }
  return {userAgent: navigator.userAgent, ...provenance, cases: rows.length, routeCalls, slideCalls,
    startup, summary, trials}
}

const provenance = {casesHash, wasmHash: sha256(wasm)}
const script = 'return (' + measure + ')(' + [await factory('?nav=ts'), await factory('?nav=blood'),
  JSON.stringify(rows), JSON.stringify(provenance)].join(',\n') + ')\n'
const out = resolve(root, '.local/blood-navigation/p1')
mkdirSync(out, {recursive: true})
writeFileSync(resolve(out, 'bench-script.js'), script)
const html = `<!doctype html><meta charset="utf-8"><title>Folio navigation P1</title>
<pre id="result">Running…</pre><script>
const result = document.getElementById('result')
;(function () {
${script.replace(/<\/script/gi, '<\\/script')}
})().then(value => { result.textContent = JSON.stringify(value) },
  error => { result.textContent = String(error) })
</script>`
writeFileSync(resolve(out, 'bench-inline.html'), html)
console.log(out, provenance)
