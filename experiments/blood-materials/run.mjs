// One fresh process per engine, resolution and worker count.
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const [engine,size,count]=process.argv.slice(2)
const n=Number(size), threads=Number(count)
assert(['A','B','C'].includes(engine) && [512,1024,2048,4096].includes(n))
assert([1,4].includes(threads) && (engine!=='A'||threads===1))
const dir=resolve('out',size,engine+threads)
mkdirSync(dir,{recursive:true})
const assignments=JSON.parse(readFileSync('../../game/evidence/results.json')).delivery.material
assert.equal(Object.keys(assignments).length,12)
let src=readFileSync('../../game/art/materials.mjs','utf8')
function patch(from,to){
  assert.equal(src.split(from).length,2,from)
  src=src.replace(from,()=>to)
}
patch("'sharp'",JSON.stringify(pathToFileURL(createRequire(import.meta.url).resolve('sharp')).href))
patch('const N=512,','const N='+n+',')
patch('const master=await raw(bake(id,styles[material]),N)',`
    const pixels=await timed(id,styles[material],bake);
    const master=await raw(pixels,N)`)
src+='\nexport let timed;export function install(fn){timed=fn}'
const original=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
const pool=engine==='A'?null:await import('./pool.mjs')
const start=performance.now()
const job=pool && await pool.create(engine,n,threads)
const ready=performance.now()
const pure={}
original.install(async(id,style,bake)=>{
  const t=performance.now()
  const rgb=job?await job.bake(id,style):bake(id,style)
  pure[id]=performance.now()-t
  return rgb
})
const records=await original.buildMaterials(assignments,dir)
await job?.close()
const total=performance.now()-start
const report={engine,n,threads,total,setup:ready-start,compute:Object.values(pure).reduce((a,b)=>a+b,0),
  peakMiB:process.resourceUsage().maxRSS/1024,pure,records}
assert.equal(records.length,12)
writeFileSync(dir+'/run.json',JSON.stringify(report,null,2)+'\n')
console.log(engine,n,threads,total,report.compute,report.peakMiB)
