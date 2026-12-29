// Record a map change invoked from within interaction range, before and after paint.
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { maps } from '../../game/src/rpg/maps.ts'

const {chromium}=createRequire(new URL('../../game/package.json',import.meta.url))('playwright-core')
const browser=await chromium.launch({channel:'chrome'})
const run=resolve(process.argv[2])
const result={}
try {
  for(const id of ['A','B','C']){
    const page=await browser.newPage({viewport:{width:1366,height:850},offline:true})
    page.setDefaultTimeout(8000)
    await page.goto(pathToFileURL(resolve(run,id,'game/build/bookshop/index.html')).href)
    await page.waitForFunction(()=>document.body.dataset.map==='library' && document.body.dataset.x)
    for(const [key,axis,value] of [['a','x',310],['w','y',425]]){
      await page.keyboard.down(key)
      await page.waitForFunction(([axis,v])=>Number(document.body.dataset[axis])<=v,[axis,value])
      await page.keyboard.up(key)
    }
    await page.evaluate(()=>{
      const read=()=>{
        const {map,x,y}=document.body.dataset
        return {map,x:Number(x),y:Number(y)}
      }
      window.samples={before:read()}
      const observer=new MutationObserver(()=>{
        if(read().map==='harbor'){
          observer.disconnect()
          window.samples.onChange=read()
          requestAnimationFrame(()=>requestAnimationFrame(()=>{window.samples.painted=read()}))
        }
      })
      observer.observe(document.body,{attributes:true,attributeFilter:['data-map']})
    })
    await page.locator('button[data-spot=harbor]').click()
    await page.waitForFunction(()=>window.samples.painted)
    result[id]=await page.evaluate(()=>window.samples)
    console.log(id,result[id])
    assert.deepEqual(result[id].painted,{map:'harbor',...maps.harbor.spawn})
    await page.close()
  }
  writeFileSync(resolve(run,'transition.json'),JSON.stringify(result,null,2)+'\n')
} finally {await browser.close()}
