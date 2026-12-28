import test from 'node:test'
import assert from 'node:assert/strict'
import { blankNight, balance, bind, expose, lines, lineCount, restoreNight, portObject } from '../src/rpg/night.ts'

test('第七页能从任意水印开始，重复照和空白处不累计，未完整显字不能定稿',()=>{
  const n=blankNight()
  assert.equal(expose(n,{x:526,y:190}),false)
  for (const i of [2,0,1]){
    assert.equal(bind(n,'loan'),false)
    assert.equal(expose(n,lines[i]),true)
    assert.equal(expose(n,lines[i]),false)
    assert.deepEqual(restoreNight(n,true,false),n)
  }
  assert.equal(lineCount(n),3)
  assert.equal(bind(n,'toString'),false)
  assert.equal(bind(n,'keep'),true)
  assert.equal(bind(n,'loan'),false)
  assert.equal(portObject(n).type,'boat')
  assert.equal(balance(n),1)
})

test('合照仅在打烊后可读，镜头时间不能由损坏数据放大',()=>{
  const n={ink:7,binding:'loan',sent:true,promised:true,shared:true,photo:5.37}
  assert.deepEqual(restoreNight(n,true,true),n)
  for (const photo of [NaN,Infinity,-1,60,'1',null,{},[]])
    assert.equal(restoreNight({...n,photo},true,true).photo,undefined)
  for (const part of ['sent','shared','promised'])
    assert.equal(restoreNight({...n,[part]:false},true,true).photo,undefined)
  assert.equal(restoreNight(n,true,false).photo,undefined)
  assert.equal(restoreNight(n,false,true).photo,undefined)
})
