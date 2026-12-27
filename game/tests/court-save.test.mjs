import test from 'node:test'
import assert from 'node:assert/strict'
import { RainRun, bowl, lamp, loadCourt, quiet, road, saveCourt, traces, wick } from '../src/rain/scene.ts'

function until(run, done, input=quiet) {
  for (let i=0; i<480 && !done(); i++) run.step(1/60, input)
  assert.ok(done(), '药院未到达预期状态，当前阶段 ' + run.stage)
}

function resume(run) {
  const snapshot=JSON.parse(JSON.stringify(saveCourt(run)))
  const next=loadCourt(snapshot)
  assert.deepEqual(saveCourt(next),snapshot)
  assert.equal(next.player.vx,0)
  assert.equal(next.player.vy,0)
  assert.equal(next.dog.vx,0)
  assert.equal(next.dog.vy,0)
  assert.equal(next.aiming,false)
  assert.equal(next.beam,false)
  assert.equal(next.fly,null)
  assert.equal(next.petting,false)
  assert.equal(next.called,false)
  assert.deepEqual(next.path,[])
  assert.equal(next.marker,null)
  assert.equal(next.shine,0)
  assert.equal(next.marks,next.studied.size)
  assert.equal(next.glow,Number(next.warm))
  assert.ok(next.speech && next.talkUntil > next.time)
  return next
}

function illuminate(index=1) {
  const run=new RainRun(index)
  run.tap(run.dog)
  until(run,()=>run.stage==='borrow')
  run.tap(wick)
  until(run,()=>run.stage==='trace')
  return run
}

test('药院书签 · 三个藏身处逐阶段往返，恢复时不会重播交还或点心',()=>{
  for (const i of [0,1,2]) {
    let run=resume(new RainRun(i))
    run.tap(run.dog)
    until(run,()=>run.petting)
    run=resume(run)
    assert.equal(run.pets,1)
    assert.equal(run.stage,'borrow')
    run.tap(wick)
    until(run,()=>run.stage==='trace')
    run=resume(run)
    for (const clue of [(i+1)%3,(i+2)%3,i]) {
      run.tap(traces[clue])
      until(run,()=>run.studied.has(clue))
      run=resume(run)
      assert.equal(run.clueAt(traces[clue]),-1)
    }
    assert.equal(run.stage,'lure')
    run.tap(bowl)
    until(run,()=>run.stage==='home')
    run=resume(run)
    for(let k=0;k<180;k++) run.step(1/60, quiet)
    assert.equal(run.stage,'home')
    run.tap(run.maomao)
    until(run,()=>run.stage==='together')
    run=resume(run)
    assert.ok(run.age>=7)
    assert.equal(run.rewarded,false)
    run.tap(run.maomao)
    assert.ok(run.treating)
    run=resume(run)
    assert.equal(run.rewarded,true)
    assert.equal(run.treating,false)
    const sounds=[]
    run.sound=s=>sounds.push(s)
    run.tap(run.maomao)
    for(let k=0;k<180;k++) run.step(1/60, quiet)
    assert.ok(!sounds.includes('home') && !sounds.includes('wing') && !sounds.includes('pet'))
    assert.equal(run.rewarded,true)
  }
})

test('药院书签 · 走到一半离开不会继续寻路，查验一半不会自动找到金籽',()=>{
  let run=new RainRun()
  run.tap(run.dog)
  until(run,()=>run.player.pace>100)
  assert.ok(run.path.length>0)
  run=resume(run)
  const {x,y}=run.player
  for(let i=0;i<180;i++) run.step(1/60,quiet)
  assert.equal(run.player.x,x)
  assert.equal(run.player.y,y)
  assert.equal(run.stage,'meet')
  run=illuminate()
  run.aim(run.mark)
  until(run,()=>run.shine>.2)
  run=resume(run)
  for(let i=0;i<180;i++) run.step(1/60,quiet)
  assert.equal(run.marks,0)
  assert.equal(run.stage,'trace')
  run.tap(run.mark)
  until(run,()=>run.stage==='lure')
})

test('药院书签 · 拖动中的金籽在原地重现，仍能点碟收取',()=>{
  let run=illuminate()
  run.tap(run.mark)
  until(run,()=>run.stage==='lure')
  run.aim({x:555,y:478})
  until(run,()=>run.seed.y<535)
  const saved=saveCourt(run)
  run=resume(run)
  for(let i=0;i<180;i++) run.step(1/60,quiet)
  assert.deepEqual(run.seed,saved.seed)
  run.tap(bowl)
  until(run,()=>run.stage==='home')
  assert.notDeepEqual(saved.seed,run.seed)
})

test('药院书签 · 点位独立拷贝，墙外和灯座里的坐标不会导致卡死',()=>{
  const run=illuminate()
  run.tap(run.mark)
  until(run,()=>run.stage==='lure')
  const originalX=run.seed.x
  const snapshot=saveCourt(run)
  snapshot.player.x=Infinity
  snapshot.dog={...lamp,dir:'left'}
  snapshot.seed.x=-700
  assert.ok(road(run.player))
  assert.equal(run.seed.x,originalX)
  const restored=loadCourt(snapshot)
  assert.equal(restored.stage,'lure')
  assert.ok(road(restored.player) && road(restored.dog))
  assert.deepEqual(restored.seed,run.mark)
  restored.tap(bowl)
  until(restored,()=>restored.stage==='home')
})

test('药院书签 · 未知版本、错误阶段和缺少前置条件的存档不触发奖励，也不卡住谜题',()=>{
  const trace=saveCourt(illuminate())
  const empty=saveCourt(new RainRun())
  for (const broken of [null,undefined,'',42,[],{}, {...trace,version:9},
      {...trace,stage:'__proto__'}, {...trace,stage:'toString'}, {...trace,seedIndex:NaN},
      {...trace,seedIndex:-1}, {...trace,pets:0}, {...trace,studied:[1]},
      {...trace,studied:'0'}, {...trace,studied:[{}]}, {...trace,studied:[-1]},
      {...trace,studied:[0,0]}, {...trace,studied:new Array(1)},
      {...trace,stage:'together',rewarded:true}, {...trace,stage:'home',studied:[1]},
      {...trace,rewarded:true}]) {
    assert.deepEqual(saveCourt(loadCourt(broken)),empty)
  }
})
