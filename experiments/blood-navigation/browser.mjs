// Separate Chrome renderer per run. Timing is sampled without an RSS poller.
import { createRequire } from 'node:module'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { corpus } from './cases.mjs'
import { createA } from './reference.mjs'

const gameRequire = createRequire(new URL('../../game/package.json',import.meta.url))
const { chromium } = gameRequire('playwright-core')
const { build } = gameRequire('esbuild')
const out = resolve(process.argv[2])
mkdirSync(out,{recursive:true})
const rows=corpus()
const reference=createA()
const expected=rows.map(({map,start,goal,r})=>reference.route(map,start,goal,r))
const variants=process.argv[3] ?? 'ABC'
const rounds=Number(process.argv[4] ?? 5)
const exec=promisify(execFile)
async function rss(pid) {
  const {stdout}=await exec('ps',['-o','rss=','-p',String(pid)])
  assert.ok(Number(stdout)>0)
  return Number(stdout)/1024
}
async function renderer(browser,page) {
  const session=await browser.newBrowserCDPSession()
  const list=async()=> (await session.send('SystemInfo.getProcessInfo')).processInfo.filter(p=>p.type==='renderer')
  const before=await list()
  await page.evaluate(()=>{const end=performance.now()+80; while(performance.now()<end){} })
  const after=await list()
  const busy=after.filter(p=>p.cpuTime-(before.find(b=>b.id===p.id)?.cpuTime ?? Infinity)>.045)
  assert.equal(busy.length,1,'Ambiguous renderer')
  return busy[0].id
}
async function trial(id, round) {
  const file={A:'reference.mjs',B:'optimized.ts',C:'wasm.ts'}[id]
  const wasm=id==='C' ? readFileSync(resolve(out,'nav.wasm')).toString('base64') : ''
  const code=(await build({entryPoints:[resolve(import.meta.dirname,file)],target:'es2022',
    write:false,bundle:true,minify:true,format:'iife',globalName:'engines'})).outputFiles[0].text
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage({offline:true})
    const cdp=await page.context().newCDPSession(page)
    const pid=await renderer(browser,page)
    await page.evaluate(input=>{globalThis.rows=input},rows)
    const idle=await rss(pid)
    let peak=idle, count=0, sampling=true
    const poll=(async()=>{
      do { peak=Math.max(peak,await rss(pid)); count++ } while(sampling)
    })()
    let initMs
    try {
      await page.addScriptTag({content:code})
      initMs=await page.evaluate(async({id,wasm})=>{
        const start=performance.now()
        const bytes=wasm ? Uint8Array.from(atob(wasm),s=>s.charCodeAt(0)) : undefined
        globalThis.engine=await engines['create'+id](bytes)
        globalThis.run=({map,start,goal,r})=>engine.route(map,start,goal,r)
        return performance.now()-start
      },{id,wasm})
      for (let j=0;j<2;j++) {
        const paths=await page.evaluate(()=>rows.map(row=>run(row)))
        assert.deepEqual(paths,expected,'Chrome path mismatch in '+id)
      }
    } finally { sampling=false; await poll }
    const data={id,round,chrome:browser.version(),initMs,idle,peak,count}
    for(const rate of [1,4]){
      await cdp.send('Emulation.setCPUThrottlingRate',{rate})
      data[rate]=await page.evaluate(round=>{
        const times=[], start=performance.now()
        let check=0
        for(let i=0; i<rows.length;i++){
          const index=(i*167+29*round)%rows.length
          const row=rows[index], n=row.group==='blocked'?2:4
          const t=performance.now()
          for(let k=0;k<n;k++){
            const path=run(row)
            check+=path.length+(path.at(-1)?.x??0)
          }
          times[index]=(performance.now()-t)/n
        }
        const wall=performance.now()-start
        const moves=rows.map(({map,start,goal})=>{
          const dx=goal.x-start.x,dy=goal.y-start.y
          const scale=(245/60)/Math.max(1,Math.hypot(dx,dy))
          return {map,start,delta:{x:dx*scale,y:dy*scale}}
        })
        const moveBatch=()=>{
          for (let repeat=0;repeat<100;repeat++) for(const {map,start,delta} of moves){
            const result=engine.slide(map,start,delta)
            check+=result.x+result.y
          }
        }
        moveBatch()
        const at=performance.now()
        moveBatch()
        const slideUs=(performance.now()-at)*1000/(moves.length*100)
        return {times,wall,slideUs,check}
      },round)
    }
    return data
  } finally { await browser.close() }
}
function q(values,p=.5){
  return values.toSorted((a,b)=>a-b)[Math.ceil(values.length*p)-1]
}
function summary(all){
  const result={}
  for(const id of variants){
    const trials=all.filter(r=>r.id===id)
    const item=result[id]={peak:q(trials.map(t=>t.peak)),idle:q(trials.map(t=>t.idle)),
      peakRange:[Math.min(...trials.map(t=>t.peak)),Math.max(...trials.map(t=>t.peak))],
      initMs:q(trials.map(t=>t.initMs))}
    for (const rate of [1,4]){
      const times=rows.map((_,i)=>q(trials.map(t=>t[rate].times[i])))
      const groups=item[rate]={wall:q(trials.map(t=>t[rate].wall)),slideUs:q(trials.map(t=>t[rate].slideUs))}
      for (const group of ['spot','free','blocked','story','library','alley','harbor','court']) {
        const values=times.filter((_,i)=>rows[i].group===group || rows[i].map===group&&rows[i].group==='blocked')
        groups[group]={n:values.length,p50:q(values),p95:q(values,.95),max:Math.max(...values),
          overFrame:values.filter(ms=>ms>1000/60).length}
      }
    }
  }
  return result
}
const trials=[]
for(let i=0;i<rounds;i++){
  const start=i%variants.length
  for(const id of variants.slice(start)+variants.slice(0,start)){
    const t=await trial(id,i)
    console.log(i,id,t.chrome,'RSS',t.peak,'MiB',t.count,'samples',t[1].wall,t[4].wall)
    for (const rate of [1,4]) assert.equal(t[rate].check,trials[0]?.[1].check ?? t[1].check)
    trials.push(t)
    writeFileSync(resolve(out,'trials.json'),JSON.stringify({rows,trials})+'\n')
  }
}
const results=summary(trials)
writeFileSync(resolve(out,'browser.json'),JSON.stringify(results,null,2)+'\n')
for(const id of variants) console.log(id,results[id][1].blocked,results[id][4].blocked)
