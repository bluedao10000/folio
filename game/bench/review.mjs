// Review an archived batch without running any model. This historical replay trusts
// the original job inputs, never the worker's quality claims or its proposed fixes.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { categories, groups, rule } from './batch.mjs'

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'))
const record = (stage,name) => read('./records/'+stage+'/'+name+'.json')
const invalid = (id,reason) => ({id,reason})

export function inspect(options, submission) {
  if (!submission || typeof submission!=='object' || Array.isArray(submission))
    return {approved:false,checked:0,optimal:0,qualified:0,issues:[invalid('*','invalid-envelope')]}
  const issues=[], ids=Object.keys(options)
  if (!ids.length) throw Error('No trusted rows')
  let qualified=0,optimal=0
  for (const id of ids) {
    const row=options[id]
    const allowed=Object.entries(row).filter(([,n])=>Number.isSafeInteger(n)&&n>0)
    if(!allowed.length) throw Error('No acceptable variant for '+id)
    const best=Math.min(...allowed.map(([,n])=>n))
    const value=submission[id]
    if (!Object.hasOwn(submission,id)) {issues.push(invalid(id,'missing'));continue}
    if (typeof value!=='string'||!Object.hasOwn(row,value)) {issues.push(invalid(id,'unknown-option'));continue}
    const chosen=allowed.find(([key])=>key===value)
    if(!chosen){issues.push({...invalid(id,'quality-failed'),value});continue}
    qualified++
    if(chosen[1]!==best)issues.push({...invalid(id,'excess-bytes'),value,waste:chosen[1]-best})
    else optimal++
  }
  for (const id of Object.keys(submission)) if(!Object.hasOwn(options,id)) issues.push(invalid(id,'unknown-id'))
  return {approved:!issues.length,checked:ids.length,qualified,optimal,issues}
}

function originalRows(text) {
  const rows={}
  for (const line of text.trim().split('\n').slice(1)) {
    const match=/^([mt]_[a-z]+) A=(X|\d+) B=(X|\d+) C=(X|\d+) D=(X|\d+)$/.exec(line)
    if(!match || Object.hasOwn(rows,match[1]))throw Error('Unexpected input row')
    rows[match[1]]=Object.fromEntries(match.slice(2).map((s,i)=>['ABCD'[i],s==='X'?null:Number(s)]))
  }
  return rows
}

export function replay() {
  const control=record('second','opt-cloud'), options=originalRows(control.text)
  const batches=['opt-m','opt-t'].map(name=>record('second',name))
  const combined=Object.assign({},...batches.map(b=>originalRows(b.text)))
  if(JSON.stringify(options)!==JSON.stringify(combined)||Object.keys(options).length!==24)
    throw Error('Historical comparison inputs differ')
  const local=Object.assign({},...batches.map(b=>JSON.parse(b.response)))
  const exact=read('./reference.json')
  const semantic=categories.map(category=>{
    const ids=groups[category].rows.filter(r=>!rule(r)).map(([id])=>id)
    const hits=stage=>{const answers=record(stage,'local-'+category).parsed
      return ids.filter(id=>answers[id]===exact[category][id])}
    const first=hits('first'), constrained=hits('second')
    return {category,count:ids.length,first:first.length,constrained:constrained.length,
      unionWithKey:new Set([...first,...constrained]).size}
  })
  return {semantic,compression:{local:inspect(options,local),online:inspect(options,JSON.parse(control.response))}}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  console.log(JSON.stringify(replay(),null,2))
