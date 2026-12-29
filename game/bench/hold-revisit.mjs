// Observe the next issue independently, without changing the RPG-HOLD acceptance criteria.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { openGame } from '../tests/navigation-page.mjs'
import { mkdir,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
const browser=await chromium.launch({channel:'chrome',headless:true})
const dir=fileURLToPath(new URL('../build/hold-ab/revisit/',import.meta.url))
await mkdir(dir,{recursive:true})
try{
  const page=await browser.newPage({offline:true,viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(15000)
  const tap=s=>page.locator(s).tap()
  const talk=page.locator('#talk[open]')
  await openGame(page,new URL('../build/潮汐书局.html',import.meta.url).href)
  await tap('[data-spot=harbor]')
  await page.locator('body[data-map=harbor]').waitFor()
  await tap('#guide')
  await talk.locator('#speaker').getByText('阿澪').waitFor()
  await tap('#dismiss')
  await tap('#guide')
  await talk.locator('#reward').getByText(/末班船票/).waitFor()
  await tap('#dismiss')
  await tap('[data-spot=mio]')
  await talk.waitFor()
  const state=await page.evaluate(()=>{
    const {asked,ticket,sailed}=JSON.parse(localStorage.getItem('folio.game.rpg.1')).flags
    return {asked,ticket,sailed,speaker:document.querySelector('#speaker').textContent,
      line:document.querySelector('#line').textContent,engine:document.body.dataset.navEngine}
  })
  assert.equal(state.speaker,'阿澪')
  assert(state.asked && state.ticket && !state.sailed)
  await page.screenshot({path:dir+'reply.jpg',quality:90})
  await tap('#dismiss')
  await page.locator('#bubble').waitFor()
  state.bubble=await page.locator('#bubble').innerText()
  await page.screenshot({path:dir+'idle.jpg',quality:90})
  assert.deepEqual(errors,[])
  await writeFile(dir+'revisit.json',JSON.stringify(state,null,2)+'\n')
  console.log(state)
}finally{await browser.close()}
