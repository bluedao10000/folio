import test from 'node:test'
import assert from 'node:assert/strict'
import {Signal} from '../src/rpg/signal.ts'

const sample = s => [s.age,s.angle,s.travel,s.speed,s.bob,s.roll]

test('白帆港 · 系缆时纸船随浪起伏，风吹提灯，两个物件都没有自行解锁',()=>{
  const s=new Signal()
  const bob=[],roll=[]
  for(let i=0;i<360;i++){
    s.update(1/120,.8)
    bob.push(s.bob)
    roll.push(s.roll)
  }
  assert.equal(s.age,-1)
  assert.equal(s.travel,0)
  assert.equal(s.speed,0)
  assert.ok(s.angle>.03)
  assert.ok(Math.max(...bob)>2&&Math.min(...bob)<-2)
  assert.ok(Math.max(...roll)>.04&&Math.min(...roll)<-.01)
})

test('白帆港 · 24 到 144 帧下关键时刻一致，暂停不会推动模拟',()=>{
  function run(fps){
    const s=new Signal()
    const samples=[]
    for(const wind of [.4,-.7,.1,.8,0,0,0,0]){
      if(samples.length===1)s.strike(1)
      for(let i=0;i<fps/2;i++)s.update(1/fps,wind)
      samples.push(sample(s))
      s.update(0,1)
      assert.deepEqual(sample(s),samples.at(-1))
    }
    return samples
  }
  const expected=run(120)
  for(const fps of [24,30,60,90,144])assert.deepEqual(run(fps),expected)
  assert.deepEqual(expected.map(row=>row[0]),[-1,.5,1,1.5,2,2.5,3,3.5])
})

test('白帆港 · 顺逆两向拨灯后先摆回再衰减，重复触发不重置运动',()=>{
  const right=new Signal(),left=new Signal()
  right.strike(1);left.strike(-1)
  right.update(.25,0);left.update(.25,0)
  assert.ok(right.angle>.3&&right.angle<.32)
  assert.equal(right.angle,-left.angle)
  const before=sample(right)
  right.strike(-1)
  assert.deepEqual(sample(right),before)
  right.update(.5,0)
  assert.ok(right.angle<-.1)
  right.update(6,0)
  assert.ok(Math.abs(right.angle)<.001)
})

test('白帆港 · 顺风先到，放流后航距连续有界，停在下一段栈桥',()=>{
  const a=new Signal(),b=new Signal()
  a.strike(1);b.strike(-1)
  for(let i=0;i<1200;i++){
    const last=a.travel
    a.update(1/120,1);b.update(1/120,-1)
    assert.ok(a.travel>=last&&a.travel-last<.7)
    assert.ok(a.travel>=b.travel&&a.travel<=120)
    if(i===119)assert.ok(a.travel>b.travel+12)
    for(const s of [a,b]){
      assert.ok(Math.abs(s.roll)<.16)
      assert.ok(Math.abs(s.bob)<5)
    }
  }
  for(const s of [a,b]){
    assert.ok(s.travel>119.9&&s.speed<.05)
    assert.equal(s.age,10)
  }
})
