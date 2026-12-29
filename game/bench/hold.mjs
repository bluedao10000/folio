// Measure and film in separate browser runs. Use the single HTML download, not a fixture.
import { chromium } from 'playwright-core'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { openGame } from '../tests/navigation-page.mjs'

const mode = process.argv[2]
assert(['film', 'measure'].includes(mode))
const root = new URL('../build/',import.meta.url)
const out = fileURLToPath(new URL('hold-ab/',root))
const engine = process.env.FOLIO_TEST_NAV ?? 'blood'
const button = process.env.HOLD_KEY || 'Enter'
assert(['Enter', 'NumpadEnter'].includes(button))
const dir = out + engine + (button==='Enter'?'':'-pad') + '/'
await mkdir(dir,{recursive:true})
const browser = await chromium.launch({channel:'chrome',headless:true})
const report = {browser:browser.version(),engine,mode,button,builds:{},runs:[]}
const key = 'folio.game.rpg.1'
const captureFlags = page=>page.evaluate(k=>{
  const {asked,ticket,sailed}=JSON.parse(localStorage.getItem(k)).flags
  return {asked,ticket,sailed,speaker:document.querySelector('#talk[open] #speaker')?.innerText ?? null,
    task:document.querySelector('#task').innerText,engine:document.body.dataset.navEngine}
},key)

async function run(arm,round){
  const film = mode==='film'
  const viewport = film?{width:1366,height:850}:{width:390,height:844}
  const file = new URL((arm==='A'?'hold-ab/A/':'')+'潮汐书局.html',root)
  const bytes = await readFile(file)
  report.builds[arm]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}
  const recordVideo=film?{dir,size:viewport}:undefined
  const page=await browser.newPage({offline:true,viewport,isMobile:!film,hasTouch:!film,recordVideo})
  const errors=[]
  const row={arm,round,viewport,errors}
  report.runs.push(row)
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  try {
    if(!film)await page.addInitScript(()=>{
      const stats=window.holdSample={frames:[],heap:[],tap:[]}
      function frame(t){
        if(document.body?.dataset.x && !stats.ready)stats.ready=performance.now()
        if(stats.walking){
          stats.frames.push(t)
          stats.heap.push(performance.memory.usedJSHeapSize)
        }
        requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
      document.addEventListener('pointerdown',e=>{
        if(e.target.closest('#dismiss')){
          const time=e.timeStamp
          const observe=()=>{
            if(document.querySelector('#talk').open)requestAnimationFrame(observe)
            else stats.tap.push(performance.now()-time)
          }
          requestAnimationFrame(observe)
        }
      },true)
    })
    await openGame(page,file.href)
    await page.locator('body[data-map="library"][data-x] #world canvas').first().waitFor()
    assert(await page.evaluate(()=>!!document.querySelector('#world canvas').getContext('2d')))
    const harbor=page.locator('[data-spot="harbor"]')
    if(film)await harbor.click()
    else {
      await page.waitForFunction(()=>window.holdSample.ready)
      await page.evaluate(()=>{window.holdSample.walking=true})
      await harbor.tap()
    }
    await page.locator('body[data-map="harbor"][data-x]').waitFor()
    const talk=page.locator('#talk[open]')
    if(film){
      for(let i=0;i<15&&!(await page.evaluate(()=>document.activeElement.id==='guide'));i++)await page.keyboard.press('Tab')
      assert.equal(await page.evaluate(()=>document.activeElement.id),'guide')
      await page.keyboard.down(button)
      await talk.waitFor()
      row.initial=await captureFlags(page)
      assert.equal(row.initial.speaker,'阿澪')
      await page.waitForTimeout(850)
      await page.keyboard.down(button)
      await page.waitForTimeout(120)
      await page.keyboard.down(button)
      await page.keyboard.up(button)
      // Both arms wait long enough for the original auto-walk to complete.
      await page.waitForTimeout(2500)
      row.released=await captureFlags(page)
      assert.equal(row.released.speaker,arm==='A'?'风里的纸片':'阿澪')
      assert.equal(row.released.ticket,arm==='A')
      assert.equal(row.released.engine,engine)
      await page.screenshot({path:dir+arm+'.jpg',quality:90})
      await page.reload()
      await page.locator('body[data-map="harbor"][data-x]').waitFor()
      row.restored=await captureFlags(page)
      assert.deepEqual(row.restored,{...row.released,speaker:null})
      await page.waitForTimeout(500)
    }else{
      await page.locator('#guide').tap()
      await talk.waitFor()
      await page.evaluate(()=>{window.holdSample.walking=false})
      row.mio=await captureFlags(page)
      assert.equal(row.mio.speaker,'阿澪')
      assert.equal(row.mio.ticket,false)
      await page.locator('#dismiss').tap()
      await page.waitForFunction(()=>window.holdSample.tap.length===1)
      const {frames,heap,ready,tap}=await page.evaluate(()=>window.holdSample)
      assert(frames.length>30)
      row.loadMs=ready
      row.framesMs=frames.slice(1).map((t,i)=>+(t-frames[i]).toFixed(2))
      row.sampledJsHeapMax=Math.max(...heap)
      row.dismissMs=tap[0]
      await page.locator('#guide').tap()
      await talk.locator('#reward').getByText(/末班船票/).waitFor()
      row.pickup=await captureFlags(page)
      assert.equal(row.pickup.ticket,true)
      assert.equal(row.pickup.engine,engine)
    }
    assert.deepEqual(errors,[])
    row.passed=true
    console.log(mode,arm,round,engine,'ok')
  }finally{
    await page.close()
    if(film)await page.video().saveAs(dir+arm+'.webm')
  }
}
try{
  const order=mode==='film'?['AB']:['AB','BA','AB','BA','AB']
  for(const [i,arms] of order.entries())for(const arm of arms)await run(arm,i+1)
}finally{
  await browser.close()
  await writeFile(dir+mode+'.json',JSON.stringify(report,null,2)+'\n')
}
