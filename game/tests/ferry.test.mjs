import test from 'node:test'
import assert from 'node:assert/strict'
import { recoverFerry, light, deliver, rollCall, manifest } from '../src/rpg/ferry.ts'

const restore=ferry=>recoverFerry(JSON.stringify({ferry}))
for (const [chart,{child,post,number}] of manifest.entries()) {
  test('BOOK-0647 · 航次 '+(chart+1)+'，先看倒影再捡鞋，错放与喊错号都能重试',()=>{
    const night=restore({chart})
    light(night,child)
    light(night,post)
    assert.equal(deliver(night,child),false)
    night.shoes=true
    const drift=3-child-post
    light(night,drift)
    assert.deepEqual(night.lights,[post,drift])
    assert.equal(deliver(night,child),false)
    light(night,drift)
    light(night,child)
    assert.equal(deliver(night,post),false)
    assert.equal(rollCall(night,number),false)
    const waiting=restore(night)
    assert.equal(deliver(waiting,child),true)
    assert.equal(rollCall(waiting,(number+1)%3),false)
    assert.equal(restore(waiting).sailed,false)
    const one=restore(waiting)
    assert.equal(rollCall(one,number),true)
    assert.equal(rollCall(one,number),false)
    assert.equal(restore(one).sailed,true)
  })
  test('BOOK-0647 · 无证据时不能靠重复同一位置或无效存档离港 '+chart,()=>{
    const night=restore({chart,shoes:true,lights:[-1,7,7],boarded:true,sailed:true})
    assert.equal(night.sailed,false)
    for(let i=0;i<12;i++){light(night,child);assert.equal(deliver(night,child),false)}
    assert.equal(rollCall(night,number),false)
  })
}
