// Exploratory counterexample, deliberately excluded from verify. A future puzzle
// can defeat this strategy. Never inspect the chart, pixels, hints or saved state.
import { chromium } from 'playwright-core'
import { openGame } from './navigation-page.mjs'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage({offline:true,viewport:{width:1366,height:850}})
const screen=async s=>page.locator(s).isVisible()
const errors=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
page.setDefaultTimeout(12000)
const out={engine:process.env.FOLIO_TEST_NAV||'blood',ferry:[],lanes:[],retries:0,sailed:false,caught:false,errors}
const click=selector=>page.locator(selector).click()
const pier=n=>'[data-pier="'+n+'"]'
async function tryFerry(){
  const act=async (name,selector)=>{
    await click(selector)
    out.ferry.push(name)
  }
  await click('[data-spot=harbor]')
  await click('[data-spot=bench]')
  await click('#dismiss')
  await click('[data-spot=lamp]')
  await act('light 1',pier(0))
  for(let i=0;i<3;i++){
    const j=(i+1)%3
    await act('light '+(j+1),pier(j))
    for(const k of [i,j]){
      await act('lay','#shoes')
      await act('pier '+(k+1),pier(k))
      if(await screen('#roll')){
        for(let n=0;n<3;n++){
          await act('list item '+(n+1),'#roll button:nth-child('+(n+1)+')')
          if(await screen('#homePier'))return true
        }
        return false
      }
    }
  }
  return false
}
async function tryAlley(){
  await click('[data-spot=alley]')
  for(let round=0;round<3;round++){
    for(const lane of ['west','north','east']){
      await click('[data-lane='+lane+']')
      out.lanes.push(lane)
      await page.locator('#chaseNext:visible,[data-lane=west]:visible').first().waitFor()
      if(await screen('#chaseNext')){
        const done=!(await screen('#chaseBack'))
        await click('#chaseNext')
        if(done)return true
        out.retries++
      }else break
    }
  }
  return false
}
try{
  await openGame(page,new URL('../build/潮汐书局·作品之夜.html',import.meta.url).href)
  out.sailed=await tryFerry()
  await click('#offPier')
  await click('[data-spot=exit]')
  out.caught=await tryAlley()
  assert.deepEqual(errors,[])
  await mkdir('build/0647',{recursive:true})
  await writeFile('build/0647/blind-'+out.engine+'.json',JSON.stringify(out,null,2)+'\n')
  console.log(out)
}finally{await browser.close()}
