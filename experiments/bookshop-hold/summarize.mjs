// Accept either the archived measurements or a fresh run from game/bench/hold.mjs.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const load = name => JSON.parse(readFileSync(new URL('evidence/'+name+'.json',import.meta.url)))
const data = process.argv[2] ? JSON.parse(readFileSync(process.argv[2])) : load('measure')
const film = load('film')
assert.equal(data.browser,film.browser)
assert.deepEqual(data.builds,film.builds)
assert.equal(data.mode,'measure')
assert.equal(data.engine,'blood')
assert.equal(data.runs.map(r=>r.arm).join(''),'ABBAABBAAB')
for(const r of data.runs){
  assert(r.passed && !r.errors.length)
  assert.equal(r.mio.engine,data.engine)
  assert.equal(r.pickup.engine,data.engine)
  assert(!r.mio.ticket && r.pickup.ticket && !r.pickup.sailed)
  assert(r.loadMs>0 && r.framesMs.length>30 && r.sampledJsHeapMax>0 && r.dismissMs>=0)
}
function percentile(values, proportion){
  const sorted = [...values].sort((a,b)=>a-b)
  return sorted[Math.ceil(proportion*sorted.length)-1]
}
for(const arm of ['A','B']){
  const runs = data.runs.filter(r=>r.arm===arm)
  const frames = runs.flatMap(r=>r.framesMs)
  const median = k=>percentile(runs.map(r=>r[k]),.5)
  console.log(arm,{
    samples:runs.length,frameIntervals:frames.length,frameMedian:percentile(frames,.5),
    frameP95:percentile(frames,.95),loadMedian:median('loadMs'),
    sampledHeapMedianMiB:median('sampledJsHeapMax')/2**20,
    dismissMedian:median('dismissMs'),maxDismiss:Math.max(...runs.map(r=>r.dismissMs)),
    bytes:data.builds[arm].bytes,
  })
}
