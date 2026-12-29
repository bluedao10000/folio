import { drawVisitor } from '../rain/visitor.ts'
import { sfx } from './sound.ts'

type Lane = 'west'|'north'|'east'
type State = 'ready'|'dash'|'caught'|'miss'|'won'
type P = {x:number,y:number}
const roads = [
  {lane:'west', name:'面摊', arrow:'←', key:'ArrowLeft'},
  {lane:'north', name:'北巷', arrow:'↑', key:'ArrowUp'},
  {lane:'east', name:'鱼市', arrow:'→', key:'ArrowRight'},
] as const
const legs: {clue:string, fragment:string}[] = [
  {clue:'悬赏单撕成了三片！看金叶的去向，抢到路口。', fragment:'第一片写着「悬赏」。'},
  {clue:'雨伞撑开了。看金叶绕过伞后往哪儿飞。', fragment:'「悬赏寻物」。咦，最后一片怎么还叮当响？'},
  {clue:'最后一片还挂着铜铃。小心巷口那阵回头风。', fragment:'悬赏 · 遗失铜铃'},
]
const style = `
#windChase {position:absolute;inset:0;overflow:hidden;isolation:isolate;background:#07182a;color:#fff8db;
  font:16px/1.5 "PingFang SC",sans-serif;--rim:max(14px,env(safe-area-inset-left),env(safe-area-inset-right),2vw)}
#windChase canvas {position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#windChase button {font:inherit;line-height:1.25;min-height:44px;cursor:pointer;touch-action:manipulation;padding:10px 16px;
  background:#07182aeb;border-radius:8px;border:1px solid #ffd890a3;color:#ffdf95;box-shadow:0 3px 18px #06102480}
#windChase button:focus-visible,#windChase button:hover {outline:2px solid #99f3ed;outline-offset:3px}
#windChase .byline {position:absolute;color:#ffefc8;top:max(16px,env(safe-area-inset-top));left:var(--rim);text-shadow:1px 1px 5px #041427}
#windChase .byline small {font-size:12px;letter-spacing:.15em;color:#ffdf95}
#windChase .byline strong {display:block;font:700 clamp(18px,3vw,26px)/1.4 var(--serif,serif);letter-spacing:.06em}
#chaseBack {position:absolute;right:var(--rim);top:max(16px,env(safe-area-inset-top))}
#windChase [data-lane] {position:absolute;transform:translate(-50%,-50%);padding:10px 13px;white-space:nowrap;
  font-weight:600;color:#ffedc6;border-color:#ffe5b9bd}
#windChase [data-lane] i {font-style:normal;color:#99f3ed;font-family:system-ui;margin-right:5px}
#windChase .report {position:absolute;bottom:max(16px,env(safe-area-inset-bottom),4%);left:50%;transform:translateX(-50%);width:max-content;
 max-width:calc(100% - 2 * var(--rim));background:linear-gradient(106deg,#071628f7,#0d2136ef);
 border-block:1px solid #fad59878;border-radius:6px;box-shadow:0 8px 28px #03244355;padding:13px 22px;display:flex;align-items:center;gap:18px}
#windChase .report b {font:600 14px/1.55 var(--serif,serif);color:#ffdf95;letter-spacing:.09em}
#windChase .report span {display:block;font-size:clamp(14px,1.8vw,17px)}
#windChase #chaseNext {background:#ffdf95;color:#15223a;font-weight:700;white-space:nowrap}
@media (max-width:530px) {
 #windChase [data-lane] {padding:9px 10px;font-size:15px}
 #windChase .report {padding:10px 14px;gap:9px;width:100%}
 #windChase #chaseNext {font-size:14px;padding:9px}
}
@media (max-height:480px) {
 #windChase .report {padding:6px 12px;bottom:max(8px,env(safe-area-inset-bottom));gap:9px}
 #windChase .byline {top:max(9px,env(safe-area-inset-top))}
 #windChase .report span {font-size:14px}
 #windChase .report b {font-size:12px}
}
`

const mix = (a:P,b:P,t:number)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
const cap = (x:number)=>Math.max(0,Math.min(1,x))

function paintParcel(c:CanvasRenderingContext2D, bell:boolean, caught:boolean) {
  c.lineWidth=1.5;c.strokeStyle='#672f27';c.fillStyle='#ffe3a5'
  c.beginPath()
  c.moveTo(-18,-23);c.lineTo(18,-23);c.lineTo(18,19)
  for(let x=17;x>=-18;x-=5)c.lineTo(x,20+(x%3)*1.7)
  c.closePath();c.fill();c.stroke()
  c.fillStyle='#94402e';c.fillRect(-13,-18,26,4);c.fillRect(-13,-11,26,1)
  c.fillStyle='#d09454';c.fillRect(-12,-6,24,13)
  c.fillStyle='#5c3c34';c.fillRect(-13,11,15,2);c.fillRect(-13,15,8,1)
  c.fillStyle='#b43c2b';c.fillRect(8,10,6,6)
  if (!bell) return
  c.strokeStyle='#9e131f';c.lineWidth=2.5;c.beginPath();c.moveTo(4,-15);c.quadraticCurveTo(21,-13,16,2);c.stroke()
  c.translate(16,9)
  if(caught)c.scale(1.45,1.45)
  drawBell(c)
}

function drawBell(c:CanvasRenderingContext2D) {
  c.strokeStyle='#612c19';c.lineWidth=1.4
  const bronze=c.createRadialGradient(-4,-5,1,0,0,11)
  bronze.addColorStop(0,'#fffac6');bronze.addColorStop(.55,'#ffcb48');bronze.addColorStop(1,'#b6591d')
  c.fillStyle=bronze;c.beginPath();c.arc(0,0,10,0,2*Math.PI);c.fill();c.stroke()
  c.beginPath();c.moveTo(-10,-1);c.lineTo(10,-1);c.moveTo(0,10);c.lineTo(0,6);c.stroke()
  c.fillStyle='#552921';c.beginPath();c.arc(0,5,2,0,2*Math.PI);c.fill()
}

// Both tears run through the inscription, which only becomes legible at the end.
function poster(c:CanvasRenderingContext2D,center:P,scale:number,progress:number){
  c.save()
  c.translate(center.x,center.y+(1-progress)*18)
  c.rotate(-.042)
  c.scale(scale,scale)
  c.globalAlpha=progress
  const paper=c.createLinearGradient(-85,-100,80,120)
  paper.addColorStop(0,'#fac775');paper.addColorStop(.45,'#fff2c6');paper.addColorStop(1,'#dc9247')
  c.fillStyle=paper;c.shadowColor='#06132d';c.shadowBlur=25;c.shadowOffsetY=7
  c.beginPath();c.moveTo(-83,-107);c.lineTo(85,-107);c.lineTo(85,100)
  for(let x=83;x>-85;x-=7)c.lineTo(x,104+Math.sin(x)*3)
  c.closePath();c.fill()
  c.shadowBlur=c.shadowOffsetY=0
  c.strokeStyle='#8e4d2a';c.lineWidth=1.5;c.strokeRect(-76,-99,152,193)
  c.strokeRect(-73,-96,146,187)
  c.textAlign='center';c.fillStyle='#613525'
  c.font='bold 12px "Songti SC",serif';c.fillText('唐 人 街　·　懸 賞',0,-74)
  c.font='bold 29px "Songti SC",serif';c.fillText('寻 物 启 事',0,-40)
  c.font='bold 16px "Songti SC",serif';c.fillText('遗失铜铃一枚',0,68)
  c.strokeStyle='#965429';c.beginPath();c.arc(0,10,35,0,2*Math.PI);c.stroke()
  c.save();c.translate(0,14);c.scale(2.15,2.15)
  c.strokeStyle='#873334';c.lineWidth=2;c.beginPath();c.arc(0,-10,3,0,2*Math.PI);c.stroke()
  drawBell(c);c.restore()
  for(const h of [-52,49]){
    c.beginPath();c.moveTo(-83,h)
    for(let i=-80;i<85;i+=5)c.lineTo(i,h+Math.sin(i*4+h)*3)
    c.strokeStyle='#84512d85';c.lineWidth=2;c.stroke()
    c.translate(0,1);c.strokeStyle='#fff6d2cc';c.lineWidth=1;c.stroke()
  }
  c.rotate(-.28);c.strokeStyle=c.fillStyle='#ae2c20';c.lineWidth=2
  c.strokeRect(14,76,52,25);c.font='bold 16px "Songti SC",serif';c.fillText('寻 回',40,94)
  c.restore()
}

function umbrella(c:CanvasRenderingContext2D,p:P,r:number) {
  c.save();c.translate(p.x,p.y);c.scale(r,r*.75)
  c.fillStyle='#14172b99';c.beginPath();c.ellipse(0,.4,1,.8,0,0,Math.PI*2);c.fill()
  c.translate(-.07,-.26)
  for(let i=0;i<12;i++){
    c.fillStyle=i%2?'#e04f43':'#982e46'
    const a=i*Math.PI/6, b=a+Math.PI/6
    c.beginPath();c.moveTo(0,0)
    for(const angle of [a,b])c.lineTo(.07+Math.cos(angle),.26+Math.sin(angle))
    c.closePath(); c.fill()
    c.strokeStyle='#ffc777';c.lineWidth=.025;c.stroke()
  }
  c.fillStyle='#ffe196';c.beginPath();c.arc(0,0,.085,0,Math.PI*2);c.fill()
  c.restore()
}

export function createChase(root:HTMLElement,image:HTMLImageElement,finish:()=>void,leave:()=>void,mirror=false) {
  const lanes:Lane[]=mirror?['west','north','east']:['east','north','west']
  const flip=mirror?-1:1
  const stage=document.createElement('div')
  stage.id='windChase'
  stage.innerHTML=`<style>${style}</style>
  <canvas aria-hidden="true"></canvas>
  <div class="byline"><small>唐人街　·　${mirror?'逆风再追':'夜雨'}</small><strong>跑错方向的悬赏</strong></div>
  <button id="chaseBack">‹ 回书局</button>
  ${roads.map(r=>`<button data-lane="${r.lane}" aria-label="截击 · ${r.name}" aria-keyshortcuts="${r.key}"><i>${r.arrow}</i>${r.name}</button>`).join('')}
  <div class="report"><div role="status"><b></b><span></span></div><button id="chaseNext" hidden></button></div>`
  root.append(stage)
  const canvas=stage.querySelector('canvas')!,c=canvas.getContext('2d')!
  const next=stage.querySelector<HTMLButtonElement>('#chaseNext')!
  const back=stage.querySelector<HTMLButtonElement>('#chaseBack')!
  const choices=Array.from(stage.querySelectorAll<HTMLButtonElement>('[data-lane]'))
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let round=0, state:State='ready', pick:Lane='north', age=0, time=0, dead=false
  const leg=()=>legs[round]!
  const targetLane=()=>lanes[round]!
  function enter(s:State){
    state=s;age=0
    stage.dataset.state=s
    stage.dataset.round=String(round+1)
    for(const b of choices)b.hidden=s!=='ready'
    back.hidden=s==='won'
    next.hidden=s!=='won'&&s!=='miss'
    next.textContent=s==='won'?'带铜铃回馆':'再追一次'
    const lost=roads.find(r=>r.lane===targetLane())!
    stage.querySelector('b')!.textContent=s==='won'?leg().fragment:
      s==='miss'?'扑了个空':s==='caught'?'接住了！':'悬赏碎片　'+round+' / 3'
    stage.querySelector('.report span')!.textContent=s==='won'?'追了三条街，失物竟系在寻物启事上。':
      s==='miss'?'纸片从'+lost.name+'飞走了。盯紧最后一阵风。':
      s==='caught'?leg().fragment:s==='dash'?'抢在风前面！':leg().clue
    if(!next.hidden)next.focus({preventScroll:true})
  }
  function take(lane:Lane) {
    if(dead||state!=='ready')return
    pick=lane;enter('dash');sfx('dash','alley')
  }
  function exit() {
    if(dead)return
    destroy()
    if(state==='won')finish()
    else leave()
  }
  back.onclick=exit
  next.onclick=()=>{
    if(state==='won')exit()
    else if(state==='miss'){enter('ready');choices[1]!.focus({preventScroll:true})}
  }
  for (const b of choices)b.onclick=()=>take(b.dataset.lane as Lane)
  function key(e:KeyboardEvent) {
    if(e.ctrlKey||e.altKey||e.metaKey)return
    const route=roads.find(r=>r.key===e.code)
    if(!route&&!['Escape','Space','Enter','NumpadEnter','KeyE'].includes(e.code))return
    e.stopImmediatePropagation();e.preventDefault()
    if(e.repeat)return
    if(e.code==='Escape')exit()
    else if(route)take(route.lane)
    else if(document.activeElement===back)back.click()
    else if(!next.hidden)next.click()
    else if(state==='ready'&&document.activeElement instanceof HTMLButtonElement&&choices.includes(document.activeElement))document.activeElement.click()
  }
  window.addEventListener('keydown',key,true)
  function destroy(){
    dead=true
    window.removeEventListener('keydown',key,true)
    stage.remove()
  }
  enter('ready')
  stage.tabIndex=-1;stage.focus({preventScroll:true})

  function update(dt:number) {
    if(dead)return
    age+=Math.min(dt,80); time+=Math.min(dt,80)*.001
    const calm=reduced.matches
    const duration=calm?360:1170
    if(state==='dash'&&age>=duration){
      if(pick!==targetLane()){enter('miss');sfx('flutter','alley')}
      else {enter(round===2?'won':'caught');sfx('pickup','alley')}
    }else if(state==='caught'&&age>1480){
      round++;enter('ready')
    }
    const w=stage.clientWidth,h=stage.clientHeight
    if(!w||!h)return
    const dpr=Math.min(devicePixelRatio,2)
    if(canvas.width!==Math.round(dpr*w)||canvas.height!==Math.round(dpr*h)){
      canvas.width=Math.round(dpr*w);canvas.height=Math.round(dpr*h)
    }
    c.setTransform(dpr,0,0,dpr,0,0)
    // Keep both neon storefronts in view on tall screens, with a dark apron for the HUD.
    const scale=Math.max(w/1536,Math.min(h/1024,Math.max(w/951,h/1750)))
    const fringe=Math.max(0,h*.5-512*scale)
    c.fillStyle='#07182a';c.fillRect(0,0,w,h)
    c.drawImage(image,w*.5-768*scale,h*.5-512*scale,1536*scale,1024*scale)
    if(fringe>0){
      const fade=c.createLinearGradient(0,0,0,h)
      fade.addColorStop(fringe/h,'#07182a');fade.addColorStop(fringe/h+.11,'#07182a00')
      fade.addColorStop(1-fringe/h-.11,'#07182a00');fade.addColorStop(1-fringe/h,'#07182a')
      c.fillStyle=fade;c.fillRect(0,0,w,h)
    }
    const shade=c.createLinearGradient(0,0,0,h)
    shade.addColorStop(0,'#041027eb');shade.addColorStop(.22,'#07163742')
    shade.addColorStop(.72,'#04123224');shade.addColorStop(1,'#03142bdf')
    c.fillStyle=shade;c.fillRect(0,0,w,h)
    const x=w/2,y=h*.5
    const size=Math.max(.50,Math.min(.98,w/622,h/705))
    const dx=Math.min(w*.355,452*scale),dy=Math.min(h*.26,309*scale)
    const end:Record<Lane,P>={west:{x:x-dx,y},east:{x:x+dx,y},north:{x,y:y-dy}}
    const start={x,y:y+Math.min(h*.205,205*scale)}
    for(const b of choices){
      const p=end[b.dataset.lane as Lane]
      b.style.left=p.x+'px';b.style.top=p.y-(p.y===y?0:Math.min(dy*.26,38)*size)+'px'
    }
    const src={x,y:y-31*size}
    const dest=end[targetLane()]
    const bend=round===1?{x:x-flip*dx*.41,y:src.y-10*size}:{x:x+flip*dx*.06,y:src.y-dy*.46}
    if(round&&state!=='won')umbrella(c,{x:bend.x+flip*(round===1?-31:13)*size,y:bend.y+(round===1?5:-31)*size},38*size)
    const path=(u:number)=>{
      const target={x:dest.x,y:dest.y-52*size}
      if(!round)return mix(src,target,u)
      return u<.4?mix(src,bend,u/.4):mix(bend,target,(u-.4)/.6)
    }
    const t=calm?0:time
    const caught=state==='caught'||state==='won'
    // Close the trail after the catch. Before commitment only the approaching
    // gust is visible, so the player must extrapolate the last stretch.
    const reach=state==='ready'?[.78,.71,.64][round]!:1
    for(let j=0;j<10&&!caught;j++){
      const u=reach*(((j+.32)/10+t*.55)%1)
      const a=path(u),b=path(u+.02)
      c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(b.y-a.y,b.x-a.x))
      c.scale(size,size);c.translate(0,Math.sin(t*5+j*5)*12)
      c.fillStyle=j%4?'#ffda78':'#fffad4';c.shadowBlur=6;c.shadowColor='#ffa329'
      c.beginPath();c.moveTo(-10,-4.5);c.quadraticCurveTo(1,-5,9,0);c.quadraticCurveTo(1,5,-10,4.5);c.lineTo(-4,0);c.fill()
      c.fillStyle='#be6f27';c.fillRect(-5,-.45,9,.9);c.restore()
    }
    const moving=state==='dash'
    const u=moving?cap(age/duration):state==='ready'?0:1
    const returning=state==='caught'&&!calm&&age>900
    const v=calm?Math.floor(u):returning?cap(1-(age-900)/580):cap(u*1.37)
    const corner={x,y:y+Math.min(dy*.3,70*scale)}
    const feet=pick==='north'?mix(start,end[pick],v):v<.33?mix(start,corner,v/.33):mix(corner,end[pick],(v-.33)/.67)
    c.save();c.translate(feet.x,feet.y);c.scale(size,size)
    c.fillStyle='#08162e94';c.beginPath();c.ellipse(0,0,33,9,0,0,Math.PI*2);c.fill()
    const vertical=pick==='north'||v<.33
    const dir=returning?(vertical?'down':pick==='west'?'right':'left'):
      caught?'down':vertical?'up':pick==='west'?'left':'right'
    const action=returning?'run':caught?'happy':v>0&&v<1?'run':v?'hold':'idle'
    drawVisitor(c,{who:'player',dir,action,age:calm?1:age/1000,time:t,phase:v*22})
    c.restore()
    if(caught&&!calm&&age<650){
      const k=age/650
      c.save();c.translate(dest.x,dest.y-62*size);c.scale(size,size)
      c.globalAlpha=1-k
      for(let i=0;i<19;i++){
        c.rotate(2.39)
        const r=19+(50+(i%5)*12)*(1-(1-k)**3)
        c.fillStyle=i%3?'#ffe185':'#a6fff2';c.fillRect(r,-1.5,13-8*k,3)
      }
      c.restore()
    }
    const paper=caught?{x:feet.x+(feet.x>x?-1:1)*48*size,y:feet.y-39*size}:path(calm?Math.floor(u):u)
    c.save();c.translate(paper.x,paper.y+(caught?0:Math.sin(t*4)*6))
    c.rotate(caught?.16:.24*Math.sin(t*4)+u*2*Math.PI);const zoom=size*(caught?.93:1.36)
    c.scale(zoom,zoom)
    c.shadowColor='#ffa647';c.shadowBlur=14;paintParcel(c,round===2,caught);c.restore()
    if(!calm){
      c.strokeStyle='#b1eaff4d';c.lineWidth=1;c.beginPath()
      for(let i=0;i<92;i++){
        const top=(h*i*.157+t*407)%h,left=(w*i*.414+t*66)%w
        c.moveTo(left,top);c.lineTo(left+2,top+13)
      }
      c.stroke()
    }
    if(state==='won')poster(c,{x,y},Math.min(1.25,h/390,w/350),calm?1:cap(age/260))
  }
  update(0)
  return {update,destroy}
}
