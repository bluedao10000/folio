import assert from 'node:assert/strict'
import { mkdir,writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { openGame } from './navigation-page.mjs'

const browser=await chromium.launch({channel:'chrome'})
const dir='build/0647/inputs-'+(process.env.FOLIO_TEST_NAV||'blood')
await mkdir(dir,{recursive:true})
const errors=[],results=[]
const run=async (width,height)=>{
  const page=await browser.newPage({viewport:{width,height},offline:true,hasTouch:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(11500)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  const wait=s=>page.locator(s).first().waitFor()
  const tap=s=>page.locator(s).tap()
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('folio.game.worlds.1')))
  const snap=label=>page.screenshot({path:dir+'/'+width+'-'+label+'.png'})
  const isVisible=sel=>page.locator(sel).evaluate(b=>{
    const r=b.getBoundingClientRect()
    return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  })
  try {
    await openGame(page,new URL('../build/bookshop/worlds.html',import.meta.url).href)
    await wait('body[data-x]')
    await snap('books')
    for(const id of ['alley','harbor','pharmacy'])assert(await isVisible('[data-spot='+id+']'),id)
    if(width<400){
      await tap('[data-spot=alley]');await wait('#windChase')
      await page.keyboard.down('ArrowRight')
      await wait('#windChase[data-round="2"][data-state=ready]')
      await page.keyboard.down('ArrowRight')
      await page.keyboard.up('ArrowRight')
      assert.equal(await page.locator('#windChase').getAttribute('data-state'),'ready')
      await page.keyboard.press('Escape')
      assert.equal((await save()).flags.found,false)
    }
    await tap('[data-spot=harbor]')
    await wait('body[data-map=harbor]')
    await page.waitForTimeout(290)
    if(width>1000){
      await page.touchscreen.tap(1258,367) // On the left shoe, just above the old hit box.
    }else{
      await tap('[data-spot=mio]')
      await wait('#talk[open]')
      await tap('#dismiss')
      await tap('[data-spot=bench]')
    }
    await wait('#talk[open]')
    assert.equal((await save()).ferry.shoes,true)
    assert.equal((await save()).flags.asked,width<=1000)
    await snap('shoes')
    await tap('#dismiss')
    await page.reload()
    await wait('body[data-map=harbor][data-x]')
    await snap('captain')
    assert(await isVisible('[data-spot=captain]'))
    await tap('[data-spot=captain]')
    await wait('#talk[open]')
    assert.match(await page.locator('#speaker').textContent(),/船长/)
    await tap('#dismiss')
    await tap('[data-spot=lamp]')
    await wait('#tide')
    await page.touchscreen.tap(width*.2,height*.45)
    assert.deepEqual((await save()).ferry.lights,[0])
    await page.keyboard.down('2')
    await page.keyboard.down('2')
    await page.keyboard.up('2')
    assert.deepEqual((await save()).ferry.lights,[0,1])
    await snap('lights')
    await page.keyboard.press('Escape')
    await wait('body[data-map=harbor] #targets [data-spot=lamp]')
    await page.reload()
    await wait('body[data-map=harbor][data-x]')
    const s=await save()
    assert.deepEqual(s.ferry.lights,[0,1])
    assert.equal(s.ferry.sailed,false)
    assert.equal(s.ferry.boarded,false)
    results.push({width,height,asked:s.flags.asked,shoes:s.ferry.shoes,lights:s.ferry.lights,sailed:s.ferry.sailed})
    console.log('BOOK-INPUT',width,height,'OK')
  }catch(err){
    await snap('error')
    throw err
  }finally{await page.close()}
}
try{
  const settled=await Promise.allSettled([run(1366,850),run(320,568)])
  for(const attempt of settled)if(attempt.status==='rejected')throw attempt.reason
  assert.deepEqual(errors,[])
}finally{
  await browser.close()
  await writeFile(dir+'/result.json',JSON.stringify({errors,results},null,2))
}
