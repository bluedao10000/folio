import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { openGame } from './navigation-page.mjs'

const browser=await chromium.launch({channel:'chrome'})
const page=await browser.newPage({viewport:{width:1366,height:850},offline:true})
const issues=[]
page.setDefaultTimeout(10000)
page.on('pageerror',e=>issues.push(e.message))
const stage=s=>page.locator('body[data-stage="'+s+'"]').waitFor({state:'attached'})
const tag=()=>page.locator('#court #tip:visible, #court #where:visible').click()
try {
  await openGame(page,new URL('../build/潮汐书局·作品之夜.html',import.meta.url).href)
  await page.locator('body[data-x]').waitFor({state:'attached'})
  for(let i=1;i<=3;i++){
    await page.keyboard.press('f')
    await page.waitForFunction(count=>document.querySelector('#stars').innerText.trim()===count+' / 3',i)
  }
  await page.keyboard.press('f')
  await page.waitForTimeout(500)
  if(issues.length)console.log('after all three stars',issues)
  await page.click('[data-spot=pharmacy]')
  await stage('meet')
  await tag()
  await stage('borrow')
  await tag()
  await stage('trace')
  await page.waitForTimeout(1150)
  await page.mouse.click(503,642)
  await stage('lure')
  await page.reload()
  await stage('lure')
  await page.keyboard.press('f')
  await stage('home')
  await tag()
  await stage('together')
  await page.locator('#court #back').click()
  await page.waitForSelector('body[data-map=library][data-moon=bloom]')
  await page.reload()
  await page.waitForSelector('body[data-map=library][data-moon=bloom]')
  assert.equal(await page.innerText('#hall #count'),'1 / 3')
  await page.keyboard.press('f')
  await page.waitForTimeout(300)
  await page.click('#bag')
  assert.match(await page.locator('#notes').innerText(),/✓ 月露花笺/)
  assert.equal(await page.evaluate(()=>localStorage.getItem('folio.game.rpg.1')),null)
  assert.deepEqual(issues,[])
  console.log('BOOK-COURT OK · 3 stars, guided flight, reload, return, keepsake and separate bookmark')
}finally{
  console.log(issues)
  await browser.close()
}
