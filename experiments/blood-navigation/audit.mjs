import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { createA } from './reference.mjs'
import { corpus,edgeCases } from './cases.mjs'
import { RainRun,along,bowl,quiet,traces,wick } from '../../game/src/rain/scene.ts'

const {build}=createRequire(new URL('../../game/package.json',import.meta.url))('esbuild')
const out=resolve(process.argv[2])
mkdirSync(out,{recursive:true})
const engines={A:createA()}
const ids=process.argv[3] ?? 'ABC'
if(ids.includes('B')) engines.B=(await import('./optimized.ts')).createB()
if(ids.includes('C')){
  const bytes=readFileSync(resolve(out,'nav.wasm'))
  const mod=await WebAssembly.compile(bytes)
  console.log('Wasm',bytes.length,'bytes, imports',WebAssembly.Module.imports(mod))
  engines.C=await (await import('./wasm.ts')).createC(bytes)
}
const cases=[...corpus(),...edgeCases()]
const maps=['library','harbor','alley','court']
const ref=engines.A
const expect=cases.map(({map,start,goal,r})=>ref.route(map,start,goal,r))
// Keep A's unmodified scene for the reference. Only the navigation dependency changes.
async function scene(engine){
  const {outputFiles}=await build({entryPoints:[resolve(import.meta.dirname,'../../game/src/rain/scene.ts')],
    format:'esm',write:false,bundle:true,plugins:[{name:'court-navigation',setup(build){
      build.onLoad({filter:/\/rpg\/navigation\.ts$/},()=>({contents:`
        export const route=(a,b,walk,r)=>engine.route('court',a,b,r)
        export const slide=(a,b)=>engine.slide('court',a,b)`}))
    }}]})
  const source=outputFiles[0].text
  const factory=await import('data:text/javascript;base64,'+Buffer.from(
    'let engine; export function use(e){engine=e;return RainRun}\n'+source).toString('base64'))
  return factory.use(engine)
}
function play(Game){
  return [0,1,2].map(seed=>{
    const run=new Game(seed), frames=[], steps=[]
    function tap(point,done){
      run.tap(point)
      let n=0
      while(!done() && n<480){
        run.step(1/60,quiet)
        assert.ok(ref.walkable('court',run.player) && ref.walkable('court',run.dog))
        frames.push([run.stage,run.player.x,run.player.y,run.dog.x,run.dog.y,
          run.player.action,run.dog.action,run.seed?.x,run.seed?.y])
        n++
      }
      assert.ok(done(),'stuck at '+run.stage)
      steps.push(n)
    }
    tap(along(run.dog,0,-32),()=>run.stage==='borrow'&&!run.petting)
    tap(wick,()=>run.stage==='trace'&&!run.fly)
    tap(traces[seed],()=>run.stage==='lure')
    tap(bowl,()=>run.stage==='home')
    tap(run.maomao,()=>run.stage==='together')
    return {frames,steps}
  })
}
const referenceGame=play(RainRun)
const stats={}
for(const [id,e] of Object.entries(engines)){
  let cells=0,slides=0,paths=0,segments=0
  const replayOffsets=[]
  const mismatches={}
  function check(label,ok,input,a,b){
    if(!ok){
      const info=mismatches[label]??={count:0}
      info.count++
      info.first??={input,a,b}
    }
  }
  const same=(a,b)=>a.x===b.x && a.y===b.y
  for(const map of maps) {
    // Check every integer pixel as well as fractional samples at NPC/terrain edges.
    const p={x:0,y:0}
    for(let y=0;y<1024;y++)for(let x=0;x<1536;x++){
      p.x=x;p.y=y
      const a=ref.walkable(map,p),b=e.walkable(map,p)
      if(a!==b)check('pixel',false,{map,x,y},a,b)
      cells++
    }
    for(const start of [{x:643,y:524},{x:642.9999,y:524},{x:369,y:517},{x:1017,y:516},
      {x:737.9,y:566.1},{x:682,y:266},{x:1166,y:365},{x:1046,y:516.001},{x:1472,y:356}]){
      const a=ref.walkable(map,start),b=e.walkable(map,start)
      check('edge',a===b,{map,start},a,b)
      cells++
      for(const delta of [{x:1,y:1},{x:250,y:0},{x:0,y:-60},{x:100.1,y:-120.3},{x:Infinity,y:0},{x:0,y:NaN}]){
        const u=ref.slide(map,start,delta),v=e.slide(map,start,delta)
        check('slide',same(u,v),{map,start,delta},u,v)
        slides++
      }
    }
  }
  // Retain every path through intervening searches to detect aliased scratch storage.
  const observed=cases.map(({map,start,goal,r})=>e.route(map,start,goal,r))
  for(const [i,{map,start,goal,r,group}] of cases.entries()){
    const a=expect[i],b=observed[i]
    check('route',a.length===b.length&&a.every((p,k)=>same(p,b[k])),cases[i],a,b)
    paths++
    if(group==='spot'||group==='story'){
      const end=b.at(-1)??start
      check('reach',Math.hypot(end.x-goal.x,end.y-goal.y)<=r,cases[i],a,b)
    }
    let feet=start
    for(const [k,p] of a.entries()){
      const delta={x:p.x-feet.x,y:p.y-feet.y}
      const u=ref.slide(map,feet,delta),v=e.slide(map,feet,delta)
      check('slide',same(u,v),{map,feet,delta},u,v)
      assert.ok(ref.walkable(map,p) && ref.walkable(map,v), 'unwalkable point '+i)
      if(Math.hypot(p.x-v.x,p.y-v.y)>=1e-7) replayOffsets.push({i,k,map,feet,goal,r,p,v})
      slides++
      feet=p
      segments++
    }
    if(Number.isFinite(goal.x)){
      for(const scale of [1,.01,-.015]){
        const delta={x:(goal.x-start.x)*scale,y:(goal.y-start.y)*scale}
        const u=ref.slide(map,start,delta),v=e.slide(map,start,delta)
        check('slide',same(u,v),{map,start,delta},u,v)
        slides++
      }
    }
  }
  const frames=play(id==='A'?RainRun:await scene(e))
  assert.deepEqual(frames,referenceGame,id+' diverged in RainRun')
  if(id!=='A') assert.deepEqual(replayOffsets,stats.A.replayOffsets,id+' slide offsets')
  stats[id]={paths,segments,cells,slides,frames:frames.map(r=>r.frames.length),mismatches,
    replayDifferences:replayOffsets.length,replayOffsets}
  console.log(id,JSON.stringify({...stats[id],replayOffsets:undefined}).slice(0,1300))
  writeFileSync(resolve(out,'audit.json'),JSON.stringify(stats,null,2)+'\n')
  if(Object.keys(mismatches).length) process.exitCode=1
}
