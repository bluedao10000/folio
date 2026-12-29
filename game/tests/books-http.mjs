// With the two single-file builds served on the documented local port, keep
// real progress in both worlds across A -> B -> A -> B in one browser tab.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { openGame } from './navigation-page.mjs'

const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
const results=[],issues=[]
const url='http://127.0.0.1:6478/'
page.on('pageerror',error=>issues.push(error.message))
page.on('request',req=>{if(/^https?:/.test(req.url())&&!req.url().startsWith(url))issues.push(req.url())})
page.setDefaultTimeout(12000)
const saves=()=>page.evaluate(()=>({
  original:localStorage.getItem('folio.game.rpg.1'),
  demo:localStorage.getItem('folio.game.worlds.1')
}))
async function enter(arm,map) {
  await openGame(page,url+(arm==='A'?'original.html':''))
  await page.waitForSelector('body[data-map="'+map+'"][data-x]',{state:'attached'})
  const edition=await page.title()
  if(map==='library')assert.equal(edition.includes('作品之夜'),arm==='B')
  results.push({arm,map,edition,nav:await page.getAttribute('body','data-nav-engine')})
}
async function visit(person){
  await page.tap('[data-spot=harbor]')
  await page.waitForSelector('body[data-map=harbor]',{state:'attached'})
  if(person==='bench'){
    // No one has mentioned the shoes yet. Walk east below the crates to see the bench.
    for(const x of [935,1100,1190]){
      await page.touchscreen.tap(350,586)
      await page.waitForFunction(x=>Number(document.body.dataset.x)>=x,x)
    }
  }
  await page.tap('[data-spot='+person+']')
  await page.waitForSelector('#talk[open]')
  await page.tap('#dismiss')
}
try{
  await enter('A','library')
  await visit('mio')
  const a=await saves()
  assert.equal(JSON.parse(a.original).flags.asked,true)
  assert.equal(a.demo,null)
  await enter('B','library')
  await visit('bench')
  const b=await saves()
  assert.equal(b.original,a.original)
  assert.equal(JSON.parse(b.demo).ferry.shoes,true)
  assert.equal(JSON.parse(b.demo).flags.asked,false)
  await enter('A','harbor')
  assert.deepEqual(await saves(),b)
  await enter('B','harbor')
  assert.deepEqual(await saves(),b)
  assert.deepEqual(issues,[])
  const report={results,issues,originalAsked:true,demoTookShoesFirst:true,bothUnchanged:true}
  await writeFile(new URL('../build/0647/http.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
  console.log('BOOK-HTTP A -> B -> A -> B, both original saves preserved')
}finally{await browser.close()}
