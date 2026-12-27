// Silent 30 s playthrough of the actual offline file. Only the browser clock and real inputs are controlled.
import {chromium} from 'playwright-core'
import {once} from 'node:events'
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const folder=new URL('../build/rain-shot/',import.meta.url)
const source=new URL('../build/药屋少女的呢喃·月下寻籽.html',import.meta.url)
const preview=process.argv.includes('--check')
const take={fps:25,seconds:30,width:1260,height:800,sha256:createHash('sha256').update(await readFile(source)).digest('hex'),inputs:[],states:[]}
const checkpoints=[15,90,157,247,277,367,411,478,558,630,725]
await mkdir(folder,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
let encoder
try{
  const p=await browser.newPage({viewport:{width:take.width,height:take.height},offline:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const time=new Date('2026-01-01T10:00:00Z')
  await p.clock.install({time})
  await p.clock.pauseAt(new Date(+time+30000))
  await p.goto(source.href)
  for(let i=0;i<55&&!await p.getAttribute('body','data-stage');i++)await p.clock.runFor(40)
  assert.equal(await p.getAttribute('body','data-stage'),'meet')
  if(!preview){
    encoder=spawn('ffmpeg',['-v','error','-y','-f','image2pipe','-framerate',String(take.fps),'-c:v','mjpeg','-i','pipe:0','-an','-c:v','libx264','-threads','4','-preset','veryfast','-crf','17','-pix_fmt','yuv420p','-movflags','+faststart',fileURLToPath(new URL('../月下寻籽·30秒实录.mp4',folder))],{stdio:['pipe','ignore','inherit']})
  }
  const series=new Map()
  const event=(frame,action,...args)=>series.set(frame,[action,...args])
  function drag(frame,steps,x,y,X,Y){
    event(frame,'move',x,y);event(frame+1,'down')
    for(let i=1;i<=steps;i++){
      const a=.5-.5*Math.cos(Math.PI*i/steps)
      event(frame+1+i,'move',Math.round(x+(X-x)*a),Math.round(y+(Y-y)*a-26*Math.sin(Math.PI*a)))
    }
    event(frame+2+steps,'up')
  }
  event(61,'click',336,520)
  event(133,'click',926,436)
  event(243,'click',794,641)
  drag(284,34,794,641,461,604)
  drag(393,36,461,604,631,694)
  event(491,'click',620,266)
  event(600,'click',600,292)
  event(684,'press','KeyF')
  let prev=''
  for(let i=0;i<take.seconds*take.fps;i++){
    const input=series.get(i)
    if(input){
      take.inputs.push([i,...input])
      const [name,...args]=input
      if(name==='press')await p.keyboard.press(...args)
      else await p.mouse[name](...args)
    }
    await p.clock.runFor(40)
    if(i%5===0){
      const s=await p.evaluate(()=>({...document.body.dataset,goal:document.querySelector('#task').textContent}))
      if(prev!==s.goal){console.log(i,s.stage,s.goal);prev=s.goal}
      take.states.push([i,s])
    }
    const proof=checkpoints.includes(i)
    if(encoder||proof){
      const frame=await p.screenshot({type:'jpeg',quality:93,timeout:7000})
      if(proof)await writeFile(new URL('take-'+i+'.jpg',folder),frame)
      if(encoder&&!encoder.stdin.write(frame))await once(encoder.stdin,'drain')
    }
  }
  assert.deepEqual(errors,[])
  assert.equal(take.states.at(-1)[1].stage,'together')
  assert.ok(take.states.some(([,state])=>state.goal.includes('点心')))
  await writeFile(new URL('moon-inputs.json',folder),JSON.stringify(take,null,2))
}finally{
  if(encoder){
    const done=once(encoder,'exit')
    encoder.stdin.end()
    const [code]=await done
    assert.equal(code,0)
  }
  await browser.close()
}
