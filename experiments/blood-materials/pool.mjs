import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads'
import {once} from 'node:events'
import {createRequire} from 'node:module'

// Compose affine LCG transforms modulo 2^32, advancing without scanning skipped rows.
function advance(seed,k){
  let a=1664525,b=1013904223
  while(k){
    if(k&1)seed=(Math.imul(a,seed)+b)>>>0
    b=Math.imul(a+1,b)>>>0
    a=Math.imul(a,a)>>>0
    k>>>=1
  }
  return seed
}

export async function create(engine,n,count){
  const rgb=new Uint8Array(new SharedArrayBuffer(3*n*n))
  const tile=new Float32Array(new SharedArrayBuffer(65536*4))
  const workers=await Promise.all(Array.from({length:count},async(_,i)=>{
    const start=i*n/count,end=(i+1)*n/count
    const worker=new Worker(new URL(import.meta.url),{workerData:{engine,n,tile,rgb,start,end}})
    await once(worker,'message')
    return {worker,start}
  }))
  return {
    async bake(id,style){
      let state=2147483647
      for(const key of id)state=Math.imul(state^key.charCodeAt(0),16777619)
      const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296)
      for(let i=0;i<tile.length;i++)tile[i]=random()-.5
      const spin=random()*Math.PI
      await Promise.all(workers.map(({worker,start})=>{
        worker.postMessage({spin,style,state:advance(state,Math.max(0,start-1)*n)})
        return once(worker,'message')
      }))
      return rgb
    },
    close:()=>Promise.all(workers.map(({worker})=>worker.terminate()))
  }
}

if(!isMainThread){
  const {engine,n,tile,rgb,start,end}=workerData
  const scratch=new Float32Array((engine==='B'?5:7)*n)
  const rows=engine==='B'?(await import('./rows.mjs')).rows:createRequire(import.meta.url)('./rows.node').rows
  parentPort.on('message',({spin,style,state})=>{
    rows(n,start,end,tile,spin,style,rgb,scratch,state)
    parentPort.postMessage(true)
  })
  parentPort.postMessage(true)
}
