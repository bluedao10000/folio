import { openGame } from './navigation-page.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { bindLedger } from './rpg-night.mjs'

const browser=await chromium.launch({channel:'chrome',headless:true})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800},offline:true,reducedMotion:'reduce'})
  page.setDefaultTimeout(12000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const key='folio.game.rpg.1',old=JSON.stringify({version:1,map:'alley',flags:{done:false},stars:6})
  await page.addInitScript(([k,data])=>{
    if(!localStorage.getItem(k))localStorage.setItem(k,data)
  },[key,old])
  const check=async()=>{
    await page.locator('body[data-map=library][data-moon=seed] #guide').waitFor()
    assert.match(await page.locator('#area').textContent(),/刷新重玩/)
    assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),old)
  }
  const url=new URL('../build/bookshop/index.html?preview=page7',import.meta.url)
  await openGame(page, url.href)
  await check()
  await page.screenshot({path:'build/chapter/preview.png'})
  const act=s=>page.locator(s).click()
  await act('#guide')
  await act('#dismiss')
  await bindLedger(page,act,'keep')
  await page.reload()
  await check()
  url.search=''
  await openGame(page, url.href)
  await page.locator('body[data-map=alley][data-stars="2"] #guide').waitFor()
  assert.deepEqual(errors,[])
  console.log('OK isolated page 7 preview, reduced motion, replay, main campaign unchanged')
}finally{await browser.close()}
