import { openGame } from './navigation-page.mjs'
import {chromium} from 'playwright-core'
import {strict as assert} from 'node:assert'
import {fileURLToPath} from 'node:url'
import {mkdir} from 'node:fs/promises'
import {playPharmacy} from './rpg-pharmacy.mjs'
const dir = fileURLToPath(new URL('../build/explore/',import.meta.url))
await mkdir(dir,{recursive:true})
const browser = await chromium.launch({channel:'chrome'})
const page = await browser.newPage({viewport:{width:1366,height:850},offline:true})
page.setDefaultTimeout(8500)
const issues = []
page.on('pageerror',e=>issues.push(e.message))
page.on('console',m=>{if(m.type()==='error')issues.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))issues.push(r.url())})
const read = () => page.evaluate(()=>({...document.body.dataset}))
const waitMap = async name=>page.waitForSelector('body[data-map="'+name+'"]')
const shot = async name=>page.screenshot({path:dir+name+'.png'})
async function move(key, axis, value, sign) {
  await page.keyboard.down(key)
  try {
    await page.waitForFunction(([a,v,n])=>((+document.body.dataset[a])-v)*n>=0,[axis,value,sign])
  } finally { await page.keyboard.up(key) }
}
async function spot(id) {
  await page.locator('[data-spot="'+id+'"]').click()
}
async function response(contains) {
  const dialog=page.locator('#talk[open]')
  await dialog.waitFor()
  const text=await dialog.innerText()
  assert(text.includes(contains),text)
  await page.keyboard.press('e')
  await dialog.waitFor({state:'hidden'})
  return text
}
try {
  await openGame(page, new URL('../build/bookshop/index.html',import.meta.url).href)
  await waitMap('library')
  await shot('library')
  await move('a','x',369,-1)
  await move('w','y',415,-1)
  await page.keyboard.press('e')
  await waitMap('harbor')
  await page.waitForTimeout(400)
  await shot('dock')
  // Skip the quest giver. Steer around the cargo and the mail carrier.
  await move('ArrowLeft','x',494,-1)
  await move('ArrowUp','y',324,-1)
  await move('ArrowLeft','x',446,-1)
  await page.keyboard.press('e')
  await response('拾取')
  await move('ArrowRight','x',1115,1)
  await page.keyboard.press('e')
  await response('白帆港的票根')
  await spot('bench'); await response('星贝')
  await spot('exit'); await waitMap('library')
  await spot('alley'); await waitMap('alley')
  await spot('stall'); await response('雨樱')
  await spot('dog'); await response('爱因加入队伍')
  await spot('lamp'); await response('显现足迹')
  await shot('footprints')
  await spot('traveler'); await response('雨巷铜铃')
  await spot('exit'); await waitMap('library')
  await spot('chest'); await response('获得足迹特效')
  // The two older journeys can be played first, but cannot finish the new main story.
  assert.notEqual((await read()).done,'yes')
  await spot('pharmacy')
  await playPharmacy(page,{capture:shot})
  assert.notEqual((await read()).done,'yes')
  await spot('keeper')
  const reward=await response('番外完成')
  assert.match(reward,/馆印/)
  assert.match(reward,/月露花印/)
  await page.keyboard.press('j')
  const notes=await page.locator('#book[open]').innerText()
  for(const name of ['星砂','星贝','雨樱','馆印','票根','铜铃','月露花印']) assert(notes.includes(name),name)
  await page.keyboard.press('Escape')
  await page.reload()
  await waitMap('library')
  assert.equal((await read()).done,'yes')
  assert.deepEqual(issues,[])
  console.log('OK keyboard movement, pre-quest pickup, secrets, chest, pharmacy last, combined seals, journal, save')
} catch(e) {await shot('error');console.log(await read());throw e}
finally {await browser.close()}
