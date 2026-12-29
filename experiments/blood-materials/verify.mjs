import sharp from 'sharp'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const sha=data=>createHash('sha256').update(data).digest('hex')
const load=file=>JSON.parse(readFileSync(file))
const assignments=load('../../game/evidence/results.json').delivery.material
const runs=[],checks=[]
const engines=process.argv.length>2?process.argv.slice(2):['A1','B1','B4','C1','C4']
const pairs=[['A1','B1'],['A1','B4'],['A1','C1'],['A1','C4'],['B1','B4'],['C1','C4'],['B4','C4']]
for(const n of [512,1024,2048,4096]){
  const base='out/'+n+'/'
  for(const name of engines){
    const run=load(base+name+'/run.json')
    assert.equal(run.n,n)
    assert.equal(run.engine+run.threads,name)
    assert.deepEqual(run.records.map(r=>r.id),Object.keys(assignments))
    assert(run.records.every(r=>r.pass&&assignments[r.id]===r.material))
    runs.push(run)
  }
  for(const id of Object.keys(assignments)){
    const imgs={}
    for(const name of engines){
      const dir=base+name+'/'
      const png=readFileSync(dir+'master/'+id+'.png')
      const {data,info}=await sharp(png).raw().toBuffer({resolveWithObject:true})
      assert.deepEqual([info.width,info.height,info.channels],[n,n,3])
      imgs[name]={data,master:sha(png),webp:sha(readFileSync(dir+id+'.webp')),compare:sha(readFileSync(dir+'compare/'+id+'.png'))}
    }
    for(const [a,b] of pairs){
      if(!imgs[a]||!imgs[b])continue
      const x=imgs[a],y=imgs[b]
      let pixels=0,max=0,sad=0,first=null
      if(!x.data.equals(y.data)){
        for(let i=0;i<x.data.length;i+=3){
          let changed=false
          for(let j=i;j<i+3;j++){
            const d=Math.abs(x.data[j]-y.data[j])
            if(d){changed=true;max=Math.max(max,d);sad+=d}
          }
          if(changed){pixels++;first??=[(i/3)%n,Math.floor(i/3/n)]}
        }
      }
      checks.push({n,id,a,b,pixels,max,sad,first,files:['master','webp','compare'].filter(k=>x[k]!==y[k])})
    }
  }
  console.log(n,checks.filter(c=>c.n===n&&(c.pixels||c.files.length)).length,'differences')
}
const errors=checks.filter(x=>x.pixels||x.files.length)
console.log(errors.slice(0,3))
if(engines.length===5)writeFileSync('results.json',JSON.stringify({runs,checks},null,2)+'\n')
if(errors.length)process.exitCode=1
