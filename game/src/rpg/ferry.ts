/** Only the standalone works edition carries this chapter. The order of the two
 * lit piers matters. A third light displaces the oldest one. */
export interface Ferry {
  chart:number
  shoes:boolean
  lights:number[]
  boarded:boolean
  sailed:boolean
}
export const piers=['西','中','东']
export const tickets=['07','12','19']
export const manifest=[
  {child:1,post:0,number:2},
  {child:2,post:1,number:0},
  {child:0,post:2,number:1},
]
export function recoverFerry(raw:string|null):Ferry{
  let data
  try {data=JSON.parse(raw??'null')?.ferry}catch { /* damaged bookmark */ }
  const chart=Number.isInteger(data?.chart)&&manifest[data.chart] ? Number(data.chart) : Math.floor(Math.random()*manifest.length)
  const lights=Array.isArray(data?.lights)?[...new Set<number>(data.lights.filter((n:number)=>Number.isInteger(n)&&piers[n]))].slice(-2):[]
  const shoes=data?.shoes===true
  const {child,post}=manifest[chart]!
  const boarded=shoes&&lights.includes(child)&&lights.includes(post)&&data?.boarded===true
  return {chart,shoes,lights,boarded,sailed:boarded&&data?.sailed===true}
}
export function light(f:Ferry, pier:number){
  if(f.boarded||!piers[pier])return
  const i=f.lights.indexOf(pier)
  if(i>=0)f.lights.splice(i,1)
  else {if(f.lights.length===2)f.lights.shift();f.lights.push(pier)}
}
export function deliver(f:Ferry,pier:number){
  if(!f.shoes||f.boarded)return false
  const {child,post}=manifest[f.chart]!
  if(!f.lights.includes(post)||!f.lights.includes(child)||pier!==child)return false
  f.boarded=true
  return true
}
export function rollCall(f:Ferry,number:number){
  if(!f.boarded||f.sailed||number!==manifest[f.chart]!.number)return false
  f.sailed=true
  return true
}
