import { openGame } from './navigation-page.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { traces, bowl } from '../src/rain/scene.ts'
const browser=await chromium.launch({channel:'chrome'})
const folder=fileURLToPath(new URL('../build/rain-shot/',import.meta.url))
await mkdir(folder,{recursive:true})
const errors=[]
async function play(width,height,touch){
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,offline:true})
  p.setDefaultTimeout(11000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,180))})
  p.on('request',r=>{if(r.url().startsWith('http'))errors.push('unexpected '+r.url().slice(0,100))})
  const wait=s=>p.locator('body[data-stage='+s+']').waitFor()
  const shot=async (name)=>{await p.screenshot({path:folder+name+width+'.png'});console.log(name,width,await p.getAttribute('body','data-stage'))}
  const hit=({x,y})=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y)
  const tag=async()=>{
    const b=p.locator('#tip:visible,#where:visible').first()
    await b.waitFor()
    const q=await b.boundingBox()
    await hit({x:q.x+q.width/2,y:q.y+q.height/2})
  }
  // The courtyard centres the search area once the lamp lights.
  const z=Math.max(width/1536,height/1024,Math.min(width/1260,height/800),Math.min(.88,width/490,height/620))
  const at=({x,y})=>({x:Math.round(width/2+(x-763)*z),y:Math.round(height/z>=787?y*z:height/2+(y-518)*z)})
  try{
    await openGame(p, new URL('../build/药屋少女的呢喃·月下寻籽.html',import.meta.url).href)
    await wait('meet')
    await p.waitForTimeout(850)
    await shot('open')
    assert.ok(await p.locator('#talk').isVisible())
    await p.locator('#help').click()
    assert.ok(await p.isVisible('dialog'))
    await p.locator('.resume').click()
    if(!touch){
      await p.locator('#sound').click()
      await p.locator('#sound[aria-pressed=true]').waitFor()
    }
    await tag()
    await wait('borrow')
    await p.waitForTimeout(640);await shot('pet')
    await p.waitForTimeout(1230);await shot('lamp')
    await tag()
    await wait('trace')
    await p.waitForTimeout(1670);await shot('search')
    await hit(at(traces[0]))
    await p.locator('body[data-marks="1"]').waitFor()
    await p.waitForTimeout(400);await shot('pearl')
    assert.match(await p.innerText('#talk'),/琉璃珠/)
    const src=at(traces[0]),dst=at(traces[1]),dish=at(bowl)
    if(touch)await hit(dst)
    else{
      await p.mouse.move(src.x,src.y);await p.mouse.down()
      await p.mouse.move(dst.x,dst.y,{steps:16});await p.mouse.up()
    }
    await wait('lure')
    await p.waitForTimeout(360);await shot('seed')
    if(touch)await hit(dish)
    else{
      await p.mouse.move(dst.x,dst.y);await p.mouse.down()
      await p.mouse.move(dish.x,dish.y,{steps:24});await p.mouse.up()
    }
    await wait('home')
    await p.waitForTimeout(780);await shot('gift')
    await tag()
    await wait('together')
    await p.waitForTimeout(1790);await shot('ending')
    const zEnd=z*(width<height*.83?1.08:1.17)
    const scrollY=Math.max(0,Math.min(1024-height/zEnd,461-height/(2*zEnd)))
    await hit({x:Math.round(width/2-26*zEnd),y:Math.round((357-scrollY)*zEnd)})
    await p.getByText('点心给小狗啦',{exact:false}).waitFor()
    await p.waitForTimeout(740);await shot('treat')
    if(!touch){
      await p.keyboard.down('Shift');await p.keyboard.down('KeyD')
      await p.locator('body[data-player=run]').waitFor()
      await p.keyboard.up('KeyD');await p.keyboard.up('Shift')
      await p.keyboard.press('KeyE')
      await p.locator('#sound').click()
      await p.locator('#sound[aria-pressed=false]').waitFor()
    }
    await p.locator('#reset').click()
    await wait('meet')
    assert.equal(await p.getAttribute('body','data-pets'),'0')
  }catch(e){await shot('fail');throw e}finally{await p.close()}
}
try{
  await play(1366,850,false)
  await play(390,844,true)
  await play(844,390,true)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
