// BOOK-PERF — time the common route only. Keep captures and timing in independent contexts.
import { chromium } from 'playwright-core'
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { openGame } from './navigation-page.mjs'

const mode = process.argv[2] || 'measure'
assert(['baseline','capture','measure'].includes(mode))
assert(!process.env.FOLIO_TEST_NAV, 'Check the default engine without an override')
const builds = new URL('../build/', import.meta.url)
const out = fileURLToPath(new URL('0647/perf/', builds))
const candidate = process.argv[3] === '--v1' ? '0647/perf/v1/' : ''
assert(!process.argv[3] || (candidate && mode==='capture'))
const inputs = {
  A: { single: '0647/A/潮汐书局.html', dir: '0647/A/bookshop/index.html' },
  B: { single: candidate+'潮汐书局·作品之夜.html', dir: candidate+'bookshop/worlds.html' },
}
const viewport = {width:390,height:844}
const engine = 'blood'
const round = value => +value.toFixed(2)
const rank = (values,p=.5) => [...values].sort((a,b)=>a-b)[Math.ceil(values.length*p)-1]

async function digest(arm) {
  const bytes = await readFile(new URL(inputs[arm].single, builds))
  return { bytes:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex') }
}

function measureRoute() {
  const stats = window.routeSample = { idle:[], frames:[], peak:0, ready:0 }
  function frame(t) {
    const d = document.body?.dataset
    if (!stats.ready && d?.map==='library' && d.x && d.y) stats.ready=performance.now()
    if (stats.ready && stats.idle.length<121) stats.idle.push(t)
    if (stats.walking) {
      stats.frames.push(t)
      stats.peak=Math.max(stats.peak,performance.memory.usedJSHeapSize)
      if (d.map==='harbor' && Math.hypot(Number(d.x)-415, Number(d.y)-523)<=95) stats.arrived=true
    }
    if (!stats.arrived) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

async function run(arm, pair, capture) {
  const href = new URL(inputs[arm][capture?'dir':'single'], builds)
  const page = await browser.newPage({offline:true,viewport,isMobile:true,hasTouch:true})
  const errors=[], assets=new Set()
  const row={arm,pair,capture,errors}
  report.runs.push(row)
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{ if (m.type()==='error'||m.text().startsWith('[navigation]')) errors.push(m.text()) })
  page.on('request',r=>{
    if (/^https?:/.test(r.url())) errors.push(r.url())
    if (r.url().startsWith('file:')) assets.add(r.url())
  })
  page.on('requestfailed',r=>errors.push(r.failure()?.errorText))
  page.on('websocket',()=>errors.push('Unexpected socket'))
  const tap=selector=>page.locator(selector).tap()
  async function check(map) {
    await page.locator('body[data-map="'+map+'"][data-x] #world canvas').first().waitFor()
    const state = await page.evaluate(()=>({
      nav:document.body.dataset.navEngine,offline:!navigator.onLine,
      canvas2d:!!document.querySelector('#world canvas').getContext('2d'),
      task:document.querySelector('#task').innerText,
      location:[Number(document.body.dataset.x), Number(document.body.dataset.y)],
      speaker:document.querySelector('#talk[open] #speaker')?.innerText ?? null,
    }))
    assert.equal(state.nav,engine)
    assert(state.offline && state.canvas2d)
    return state
  }
  async function snap(name) {
    await page.screenshot({path:out+arm+'-'+name+'.jpg',quality:92})
  }
  try {
    if (!capture) await page.addInitScript(measureRoute)
    await openGame(page,href.href)
    row.hall=await check('library')
    if (capture) {
      await snap('hall')
    } else {
      await page.waitForFunction(()=>window.routeSample.ready)
      row.coldMs=round(await page.evaluate(()=>window.routeSample.ready))
      await page.reload()
      row.reloaded=await check('library')
      assert.deepEqual(row.hall.location,row.reloaded.location)
      await page.waitForFunction(()=>window.routeSample.idle.length===121)
      await page.evaluate(()=>{ window.routeSample.walking=true })
    }
    await tap('[data-spot=harbor]')
    row.harbor=await check('harbor')
    if(capture) {
      await page.waitForTimeout(550)
      await snap('harbor')
    }
    await tap('#guide')
    if(!capture) {
      await page.waitForFunction(()=>window.routeSample.arrived)
      const {ready,idle,frames,peak}=await page.evaluate(()=>window.routeSample)
      const gaps=values=>values.slice(1).map((v,i)=>round(v-values[i]))
      assert(ready>0 && frames.length>30 && peak>0)
      row.reloadMs=round(ready)
      row.T=rank(gaps(idle))
      row.frames=gaps(frames)
      row.over2T=row.frames.filter(x=>x>2*row.T).length
      row.sampledHeapMax=peak
    }
    if (arm==='B') {
      await page.waitForFunction(()=>{
        const {x,y}=document.body.dataset
        return Math.hypot(Number(x)-415,Number(y)-523)<=95
      })
      await page.waitForTimeout(450)
      row.arrival=await check('harbor')
      assert.equal(row.arrival.speaker,null)
      const [x,y]=row.arrival.location
      row.arrival.distance=round(Math.hypot(x-415,y-523))
      if(capture) await snap('arrival')
      await page.evaluate(()=>{
        const dialog=document.querySelector('#talk')
        const observer=new MutationObserver(()=>{
          if(!dialog.open) return
          observer.disconnect()
          requestAnimationFrame(()=>{
            const img=dialog.querySelector('#portrait')
            window.firstPortrait={
              open:dialog.open, speaker:dialog.querySelector('#speaker').innerText,
              width:img.getBoundingClientRect().width,
              naturalWidth:img.naturalWidth, complete:img.complete, hidden:img.hidden,
            }
          })
        })
        observer.observe(dialog, {attributes:true,attributeFilter:['open']})
      })
      await tap('[data-spot=mio]')
    }
    await page.locator('#talk[open] #speaker').getByText('阿澪').waitFor()
    row.mio=await check('harbor')
    assert.equal(row.mio.speaker,'阿澪')
    if (arm==='B') {
      await page.waitForFunction(()=>window.firstPortrait)
      const img=row.firstPortrait=await page.evaluate(()=>window.firstPortrait)
      if(row.arrival.distance<78 || row.arrival.distance>95) errors.push('Unexpected arrival distance '+row.arrival.distance)
      if(!img.open || img.speaker!=='阿澪' || img.hidden || !img.complete || !img.naturalWidth || img.width!==65)
        errors.push('Incomplete portrait on first animation frame')
    }
    if (capture) {
      // Dialog insertion precedes the first asynchronous portrait decode.
      await page.waitForFunction(()=>{
        const portrait=document.querySelector('#portrait')
        return portrait.complete && portrait.naturalWidth>0 && !portrait.hidden
      })
      await page.waitForTimeout(250)
      await snap('mio')
      row.assets={}
      for(const asset of assets) {
        const relative=decodeURIComponent(asset.slice(new URL('.',href).href.length))
        row.assets[relative]=(await stat(new URL(asset))).size
      }
    }
    await tap('#dismiss')
    await page.locator('#talk').waitFor({state:'hidden'})
    assert.deepEqual(errors,[])
    row.passed=true
    console.log(arm,pair,capture?'captured':[row.coldMs,row.reloadMs,row.T,rank(row.frames,.95),row.over2T])
  } finally {
    await page.close()
  }
}

await mkdir(out,{recursive:true})
const arms=mode==='baseline'?['A']:['A','B']
const browser=await chromium.launch({channel:'chrome',headless:true})
const report={mode,viewport,engine,browser:browser.version(),node:process.version,builds:{},runs:[],summary:{}}
try {
  for(const arm of arms) report.builds[arm]=await digest(arm)
  if(mode!=='measure') for(const arm of arms) await run(arm,0,true)
  if(mode!=='capture') {
    const order=mode==='baseline'?['A']:['AB','BA','AB','BA','AB']
    for(const [i,pair] of order.entries()) for(const arm of pair) await run(arm,i+1,false)
    for(const arm of arms) {
      const runs=report.runs.filter(r=>r.arm===arm && !r.capture)
      assert.equal(runs.length,order.length)
      const frames=runs.flatMap(r=>r.frames)
      const median=key=>rank(runs.map(r=>r[key]))
      report.summary[arm]={
        coldMs:median('coldMs'), reloadMs:median('reloadMs'),
        frames:frames.length, medianMs:rank(frames), p95Ms:rank(frames,.95),
        over2T:runs.reduce((sum,r)=>sum+r.over2T,0),
        heapMiB:round(median('sampledHeapMax')/2**20),
      }
    }
  }
  for(const arm of arms) assert.deepEqual(await digest(arm),report.builds[arm])
  console.log(report.builds,report.summary)
}finally{
  await browser.close()
  await writeFile(out+mode+'.json',JSON.stringify(report,null,2)+'\n')
}
