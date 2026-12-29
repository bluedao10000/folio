import { chromium } from 'playwright-core'
import { mkdir,writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { openGame } from './navigation-page.mjs'

const engine=process.env.FOLIO_TEST_NAV||'blood'
const film=process.env.BOOK_FILM==='1'
const folder=fileURLToPath(new URL('../build/0647/'+(film?'film':engine)+'/',import.meta.url))
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({channel:'chrome',headless:true})
const results=[]
async function run(tag,width,height,single,calm=false){
  const touch=tag!=='desk',viewport={width,height}
  const url=new URL(single?'../build/潮汐书局·作品之夜.html':'../build/bookshop/worlds.html',import.meta.url)
  const page=await browser.newPage({offline:true,viewport,isMobile:touch,hasTouch:touch,reducedMotion:calm?'reduce':'no-preference',
    ...(film?{recordVideo:{dir:folder,size:viewport}}:{})})
  page.setDefaultTimeout(12000)
  const errors=[], events=[]
  results.push({tag,viewport,single,calm,engine,events,errors})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('[navigation]'))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  page.on('requestfailed',r=>errors.push(r.url()))
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('folio.game.worlds.1')))
  const wait=sel=>page.locator(sel).first().waitFor()
  const act=async sel=>{
    if(film)await page.waitForTimeout(740)
    const b=page.locator(sel)
    if(touch) await b.tap()
    else await b.click()
  }
  const spot=id=>act('[data-spot='+id+']')
  const snap=async label=>{
    await page.waitForTimeout(film?900:220)
    const state=await page.evaluate(()=>{
      const {navEngine,map}=document.body.dataset
      return {navEngine,map,visible:(document.querySelector('#chapter,#talk[open],#book[open]')??document.querySelector('#targets'))?.innerText,phase:document.querySelector('#tide')?.dataset.phase,
        route:document.querySelector('#windChase')?.dataset.state,header:document.querySelector('#area').textContent,
        canvas:!!document.querySelector('#world canvas')?.getContext('2d'),old:localStorage.getItem('folio.game.rpg.1'),scroll:document.body.scrollWidth,online:navigator.onLine}
    })
    assert.equal(state.old,'unchanged')
    assert.equal(state.navEngine,engine)
    assert.ok(!state.online&&state.canvas&&state.scroll<=width)
    events.push({label,...state})
    await page.screenshot({path:folder+tag+'-'+label+'.png'})
    console.log(tag,label)
    assert.deepEqual(errors,[])
  }
  const chase=async mirrored=>{
    await spot('alley')
    const ready=n=>wait('#windChase[data-round="'+n+'"][data-state=ready]')
    const move=async lane=>touch?act('[data-lane='+lane+']'):page.keyboard.press({west:'ArrowLeft',north:'ArrowUp',east:'ArrowRight'}[lane])
    await ready(1)
    if(!mirrored){
      await snap('chase')
      await move('west')
      await wait('#windChase[data-state=miss]')
      await snap('miss')
      assert.equal((await read()).flags.found,false)
      await act('#chaseNext')
    }
    for(const [i,lane] of (mirrored?['west','north','east']:['east','north','west']).entries()){
      await ready(i+1)
      await move(lane)
    }
    await wait('#windChase[data-state=won]')
    await snap(mirrored?'again':'won')
    await act('#chaseNext')
    await wait('body[data-map=library] #targets [data-spot=alley]')
    assert.equal((await read()).flags.found,true)
  }
  const lamp=n=>act('[data-pier="'+n+'"]')
  const speak=async id=>{
    await spot(id)
    await wait('#talk[open]')
    await snap(id)
    await act('#dismiss')
  }
  try{
    await openGame(page,url.href)
    await wait('body[data-map=library][data-x]')
    await page.evaluate(()=>localStorage.setItem('folio.game.rpg.1','unchanged'))
    await snap('hall')
    if(calm)await chase(false)
    await spot('harbor')
    await wait('body[data-map=harbor]')
    await snap('port')
    if(!calm){
      await act('#guide')
      await page.waitForFunction(()=>Math.hypot(+document.body.dataset.x-415,+document.body.dataset.y-523)<=95)
      // Wait long enough that a second walk to the middle of the NPC would be visible.
      await page.waitForTimeout(450)
      const gap=await page.evaluate(()=>Math.hypot(+document.body.dataset.x-415,+document.body.dataset.y-523))
      assert.ok(gap>=78&&gap<=95,'guide should stop within speaking distance without covering Mio: '+gap)
      assert.equal(await page.locator('#talk').isVisible(),false)
      assert.equal((await read()).flags.asked,false)
      await speak('mio')
    }
    if(touch)await act('#guide')
    if(calm)await speak('mio')
    await wait('[data-spot=bench]')
    await speak('bench')
    assert.equal((await read()).ferry.shoes,true)
    if(tag==='phone'){
      await snap('after-shoes')
      const captain=page.locator('[data-spot=captain]')
      assert.ok(await captain.evaluate(b=>{
        const box=b.getBoundingClientRect()
        return b.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))
      }))
      await speak('captain')
    }
    await spot('lamp')
    await wait('#tide')
    await snap('water')
    if(!film){
      for(let i=0;i<3;i++)await lamp(0)
      await act('#shoes')
      await lamp(0)
      assert.equal((await read()).ferry.boarded,false)
      await lamp(1);await lamp(2)
      assert.deepEqual((await read()).ferry.lights,[1,2])
      await lamp(1);await lamp(2)
    }
    let kid,post,number
    for(let i=0;i<3;i++){
      await lamp(i)
      const desc=await page.locator('[data-pier="'+i+'"]').getAttribute('aria-label')
      if(desc.includes('小乘客'))kid=i
      else if(desc.includes('信封')){post=i;number=desc.slice(-2)}
      else await lamp(i)
      if(kid!==undefined&&post!==undefined)break
    }
    assert.ok(kid!==undefined&&post!==undefined)
    assert.deepEqual((await read()).ferry.lights.slice().sort(),[kid,post].sort())
    await snap('together')
    await act('#shoes')
    await wait('#tide[data-phase=lay]')
    await lamp(post)
    await snap('wrong-pier')
    assert.equal((await read()).ferry.boarded,false)
    await act('#shoes')
    await lamp(kid)
    await wait('#tide[data-phase=call]')
    await snap('call')
    if(!film){
      await page.reload()
      await wait('body[data-map=harbor][data-x]')
      assert.equal((await read()).ferry.boarded,true)
      await spot('lamp')
      await wait('#tide[data-phase=call]')
    }
    await act('#roll button:has-text("'+(number==='07'?'12':'07')+'")')
    assert.equal((await read()).ferry.sailed,false)
    await act('#roll button:has-text("'+number+'")')
    await wait('#tide[data-phase=sailed]')
    await page.waitForTimeout(calm?10:3800)
    await snap('sailed')
    await act('#homePier')
    assert.equal((await read()).ferry.sailed,true)
    await spot('exit')
    await wait('body[data-map=library]')
    if(!calm)await chase(false)
    await snap('back')
    if(!film){
      await page.reload()
      await wait('body[data-map=library][data-x]')
    }
    await act('#bag')
    await wait('#book[open]')
    await snap('notes')
    assert.match(await page.locator('#notes').innerText(),/✓ 阿澪的怀表[\s\S]*✓ 一枚雨巷铜铃/)
    if(calm){await act('#book .x');await chase(true)}
  }catch(e){
    await page.screenshot({path:folder+tag+'-failure.png'})
    console.log(await page.locator('body').innerText(),errors)
    throw e
  }finally{
    await page.close()
    if(film)await page.video().saveAs(folder+tag+'.webm')
  }
}
try{
  await Promise.allSettled((film?[['desk',1200,720,false]]:[['desk',1280,760,false],['phone',390,844,true],['wide',844,390,false,true]]).map(args=>run(...args))).then(all=>{
    for(const r of all)if(r.status==='rejected')throw r.reason
  })
}finally{
  await browser.close()
  await writeFile(folder+(film?'film':'routes')+'.json',JSON.stringify(results,null,2))
}
