import {readFileSync, writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const {runs,checks}=JSON.parse(readFileSync('results.json'))
const sizes=[512,1024,2048,4096]
const names=['A1','B1','B4','C1','C4']
assert.equal(runs.length,20)
assert.equal(checks.length,336)
assert(checks.every(c=>!c.pixels&&!c.files.length))
const lines=[],speed=[]
for(const n of sizes){
  const [a,b1,b,c1,c]=names.map(name=>{
    const r=runs.find(r=>r.n===n&&r.engine+r.threads===name)
    lines.push('| '+[n,name,(r.compute/1000).toFixed(3),(r.total/1000).toFixed(3),r.peakMiB.toFixed(1)].join(' | ')+' |')
    return r
  })
  const ratio=(x,y)=>(x/y).toFixed(2)+'×'
  speed.push('| '+[n,ratio(a.total,c.total),ratio(b.compute,c.compute),ratio(b.total,c.total),
    ratio(b1.total,b.total),ratio(c1.total,c.total)].join(' | ')+' |')
}
const table=lines.join('\n')
const report=readFileSync('method.md','utf8')+'\n'+table+'\n\n'+
'| 边长 | 完整 A1/C4 | 纯计算 B4/C4 | 完整 B4/C4 | 完整 B1/B4 | 完整 C1/C4 |\n| ---: | ---: | ---: | ---: | ---: | ---: |\n'+speed.join('\n')+'\n'
writeFileSync('P0.md',report)
console.log(table,speed)
