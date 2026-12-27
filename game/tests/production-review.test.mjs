import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect, replay } from '../bench/review.mjs'

const inputs={seal:{A:203,B:null,C:108,D:108}}

test('只允许完整提交最小合格候选，并列均可',()=>{
  for(const seal of ['C','D'])assert.equal(inspect(inputs,{seal}).approved,true)
  assert.equal(inspect(inputs,{seal:'A'}).issues[0].waste,95)
  assert.equal(inspect(inputs,{seal:'B'}).issues[0].reason,'quality-failed')
})
test('不能通过少交、夹带、伪造类型或自报合格绕过验收',()=>{
  for(const bad of [null,[],{},{seal:'D',extra:'C'},{seal:'X'},{seal:['C']},{seal:'B',approved:true}])
    assert.equal(inspect(inputs,bad).approved,false)
  assert.throws(()=>inspect({},{}))
  assert.throws(()=>inspect({seal:{A:null}},{seal:'A'}))
})
test('历史重放能识别语法正确但不可交付的候选',()=>{
  const {semantic,compression:{local,online}}=replay()
  const sum=field=>semantic.reduce((n,row)=>n+row[field],0)
  assert.deepEqual(['count','first','constrained','unionWithKey'].map(sum),[36,6,14,20])
  assert.deepEqual([local.approved,local.qualified,local.optimal],[false,23,15])
  assert.deepEqual(local.issues.filter(x=>x.reason==='quality-failed'),[{id:'m_quill',reason:'quality-failed',value:'D'}])
  assert.equal(online.optimal,24)
})
