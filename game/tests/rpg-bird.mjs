import { openGame } from './navigation-page.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('../build/explore/',import.meta.url))
await mkdir(dir,{ recursive:true })
const browser = await chromium.launch({ channel:'chrome', headless:true })
const page = await browser.newPage({ viewport:{ width:1366,height:850 }, offline:true })
page.setDefaultTimeout(9000)
const issues = []
page.on('pageerror',e=>issues.push(e.message))
page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,260))})
page.on('request',r=>{if (!/^(data:|blob:)/.test(r.url()) && !r.isNavigationRequest()) issues.push(r.url())})
const waitStars = n=>page.locator('body[data-stars="'+n+'"][data-x]').waitFor()
const sound = async enabled=>{
  await page.locator('#sound').click()
  await page.locator('#sound[aria-pressed="'+enabled+'"]').waitFor()
}
async function drag(x,y,toX,toY) {
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(toX,toY,{steps:12})
}
try {
  await openGame(page, new URL('../build/潮汐书局.html',import.meta.url).href)
  await waitStars(0)
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'),'false')
  await sound(true)
  // Drag the bird off the player's shoulder to the western lamp.
  await drag(766,470,349,676)
  await page.mouse.up()
  await waitStars(1)
  await page.keyboard.press('f')
  await waitStars(2)
  await page.locator('#fly').click()
  await waitStars(3)
  await sound(false)
  await page.reload()
  await waitStars(3)
  await page.screenshot({path:dir+'stars.png'})
  await page.keyboard.press('j')
  assert.match(await page.locator('#book[open]').innerText(),/✓ 归航星图/)
  await page.keyboard.press('Escape')
  await drag(680,570,883,570)
  await page.waitForFunction(()=>Number(document.body.dataset.x)>818)
  await page.mouse.up()
  assert.equal(await page.locator('#stick').isVisible(),false)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.setViewportSize({width:844,height:390})
  await page.locator('[data-spot="harbor"]').click()
  await page.locator('body[data-map="harbor"]').waitFor()
  await page.locator('#guide').click()
  await page.locator('#talk[open]').waitFor()
  await page.locator('#portrait').evaluate(img=>img.decode())
  assert.equal(await page.locator('a[href]').count(),0)
  assert.deepEqual(issues,[])
  console.log('OK single HTML offline, drag / F / launch, constellation save, audio toggle, joystick, resize, inline portrait')
} catch(error) {
  console.log(issues)
  await page.screenshot({path:dir+'bird-error.png'}).catch(()=>{})
  throw error
} finally { await browser.close() }
