// A diagnostic for the frozen RPG build, not a player test. No save editing or debug commands.
// From game/: npm run build && node bench/rpg-route.mjs > build/route-report.json
import { playPharmacy } from '../tests/rpg-pharmacy.mjs'
import { bindLedger, visitNightSpot } from '../tests/rpg-night.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

const url = new URL('../build/潮汐书局.html', import.meta.url).href
const browser = await chromium.launch({channel:'chrome', headless:true})
const rounds = []
const route = ['pharmacy','keeper','desk','harbor','mio','ticket','captain','signal','library','keeper','sign','alley','dog','lamp','traveler','library','keeper']
const sizes = [[1366,850],[390,844]]
try {
  for (let run=1;run<=3;run++) for (const [width,height] of sizes) {
    const touch=width<600
    const binding=touch?'keep':'loan'
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,offline:true})
    page.setDefaultTimeout(14000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url())) errors.push(r.url())})
    let guide=0
    const act=sel=>{
      if(sel==='#hall #guide')guide++
      return touch?page.locator(sel).tap():page.locator(sel).click()
    }
    try {
      await page.goto(url)
      await page.locator('body[data-map=library][data-x] canvas').first().waitFor({state:'visible'})
      const ready=await page.evaluate(()=>{
        const now=performance.now()
        const probe=window.routeProbe={last:now,started:now,frames:[],walk:[],movingAt:null,x:document.body.dataset.x}
        function record() {
          const at=performance.now(), d=at-probe.last
          const x=document.body.dataset.x,y=document.body.dataset.y
          if(probe.x!==x||probe.y!==y) {
            if(probe.x!==x)probe.movingAt??=at
            if(probe.y!==undefined)probe.walk.push(d)
          }
          probe.x=x; probe.y=y; probe.last=at
          probe.frames.push(d)
          requestAnimationFrame(record)
        }
        requestAnimationFrame(record)
        return {observedReadyMs:Math.round(now),agent:navigator.userAgent}
      })
      let dialogs=0
      for(const step of route) {
        if(step==='desk'){await bindLedger(page,act,binding);continue}
        if(step==='signal'||step==='sign'){await visitNightSpot(page,act,step);continue}
        await act('#hall #guide')
        if(step==='pharmacy'){await playPharmacy(page,{touch});continue}
        if(['harbor','alley','library'].includes(step)) {
          await page.locator('body[data-map="'+step+'"]').waitFor()
        } else {
          await page.locator('#talk[open]').waitFor()
          await act('#dismiss')
          await page.locator('#talk[open]').waitFor({state:'hidden'})
          dialogs++
        }
      }
      await page.locator('body[data-done=yes][data-night=shared]').waitFor()
      const sample=await page.evaluate(()=>{
        const p=window.routeProbe
        function summarize(list){
          list=[...list].sort((a,b)=>a-b)
          const q=n=>Number(list[Math.ceil(list.length*n)-1].toFixed(1))
          return {n:list.length,p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),over50:list.filter(x=>x>50).length}
        }
        return {elapsedMs:Math.round(performance.now()-p.started),all:summarize(p.frames),
          movement:summarize(p.walk),completed:document.body.dataset.done==='yes',stars:Number(document.body.dataset.stars)}
      })
      assert.equal(sample.completed,true)
      assert.deepEqual(errors,[])
      const result={run,width,height,binding,...ready,guide,dialogs,...sample}
      rounds.push(result)
      console.error(width,run,'ready',ready.observedReadyMs,'elapsed',sample.elapsedMs,'p95',sample.all.p95Ms)
    } finally {await page.close()}
  }
  console.log(JSON.stringify({date:new Date(),target:'standalone file, offline headless Chrome, fresh contexts',route,rounds},null,2))
} finally {await browser.close()}
