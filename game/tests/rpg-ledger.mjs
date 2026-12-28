import { openGame } from './navigation-page.mjs'
// A returning player already has all three stamps. Start from the old save shape,
// then use only the UI, including partial reads, both bindings and the shop sign.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { mkdir } from 'node:fs/promises'
import { lines } from '../src/rpg/night.ts'
import { visitNightSpot } from './rpg-night.mjs'

const dir=fileURLToPath(new URL('../build/chapter/',import.meta.url))
const url=new URL('../build/潮汐书局.html',import.meta.url).href
const key='folio.game.rpg.1'
const saved={version:1,map:'library',feet:{x:312,y:502},stars:5,
  flags:{seed:true,bloom:true,asked:true,ticket:true,sailed:true,dog:true,lit:true,found:true,done:true}}
await mkdir(dir,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  for(const mobile of [false,true]){
    const choice=mobile?'keep':'loan'
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1366,height:850},
      isMobile:mobile,hasTouch:mobile,offline:true})
    const errors=[]
    page.setDefaultTimeout(12500)
    page.on('pageerror',e=>errors.push(e.message))
    page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
    const act=selector=>mobile?page.locator(selector).tap():page.locator(selector).click()
    const snapshot=async(stage,delay=0)=>{
      if(delay)await page.waitForTimeout(delay)
      await page.screenshot({path:dir+choice+'-'+stage+'.png'})
    }
    const read=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)
    const loaded=()=>page.locator('body[data-x] #hall #guide').waitFor()
    const gate=async map=>{
      await act('#hall #guide')
      await page.locator('body[data-map="'+map+'"]').waitFor({state:'attached'})
    }
    const open=async()=>{
      await act('#hall #guide')
      await page.locator('#ledger[open] canvas').waitFor()
      await page.waitForTimeout(1030)
    }
    const point=async i=>{
      const box=await page.locator('#ledger canvas').boundingBox()
      const offset=mobile?403:0
      return [box.x+box.width*(lines[i].x-offset)/(840-offset),box.y+box.height*lines[i].y/550]
    }
    try{
      await page.addInitScript(([k,save])=>{
        if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify(save))
      },[key,saved])
      await openGame(page, url)
      await loaded()
      await snapshot('desk',330)
      await open()
      await snapshot('start')
      if(mobile)await page.touchscreen.tap(...await point(2))
      else await page.mouse.click(...await point(2))
      assert.equal((await read()).night.ink,4)
      await page.keyboard.press('Escape')
      await page.locator('#ledger').waitFor({state:'hidden'})
      await page.reload()
      await loaded()
      await open()
      assert.equal(await page.locator('#ledger').getAttribute('data-ink'),'4')
      if(mobile){
        await page.touchscreen.tap(...await point(1))
        await page.keyboard.press('e')
      }else{
        await page.mouse.move(...await point(0))
        await page.mouse.down()
        await page.mouse.move(...await point(1),{steps:9})
        await page.mouse.up()
      }
      assert.equal((await read()).night.ink,7)
      await act('[data-bind="'+(mobile?'loan':'keep')+'"]')
      assert.equal((await read()).night.binding,null)
      await act('[data-bind="'+choice+'"]')
      await snapshot('decide',150)
      if(mobile) {
        await page.setViewportSize({width:844,height:390})
        await snapshot('wide',250)
        await page.setViewportSize({width:390,height:844})
      }
      await act('#bind')
      await page.locator('#passage').waitFor({state:'hidden'})
      assert.equal((await read()).night.binding,choice)
      await gate('harbor')
      await snapshot('before',400)
      await visitNightSpot(page,act,'signal')
      await snapshot('signal',600)
      await snapshot('signal-late',1740)
      await gate('library')
      await act('#hall #guide')
      await page.locator('#talk[open]').waitFor()
      await act('#dismiss')
      await snapshot('invite',210)
      await visitNightSpot(page,act,'sign')
      await snapshot('end',1180)
      await act('#shore')
      await snapshot('shore',270)
      await act('#shutter')
      await snapshot('photo',640)
      const t=(await read()).night.photo
      assert.ok(t>=0&&t<60)
      const print=()=>page.locator('#postcard canvas').evaluate(c=>c.toDataURL())
      const original=await print()
      await act('#shutter')
      await page.reload()
      await loaded()
      const restored=await read()
      assert.equal(restored.stars,5)
      assert.equal(restored.flags.done,true)
      assert.deepEqual(restored.night,{ink:7,binding:choice,sent:true,promised:true,shared:true,photo:t})
      await act('#bag')
      assert.match(await page.locator('#notes').innerText(),/余 1 币/)
      await act('#toDesk')
      await page.locator('#ledger[open] #account').waitFor()
      assert.equal(await page.locator('#bindings').isVisible(),false)
      await act('#fromPage')
      assert.equal(await page.locator('#postcard').getAttribute('data-kept'),'true')
      assert.ok(await print()===original,'photo changed after reloading')
      await act('#shutter')
      await act('#bag')
      await act('#souvenir')
      assert.ok(await print()===original,'photo changed on journal replay')
      assert.deepEqual(errors,[])
      console.log('OK',choice,'legacy stamps, ink resume, direct input, preview, night, restored journal, ledger locked')
    }catch(e){await snapshot('failure');throw e}
    finally{await page.close()}
  }
}finally{await browser.close()}
