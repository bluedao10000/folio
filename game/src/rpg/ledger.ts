import { drawLedger } from './ledger-art.ts'
import { balance, bind, choices, expose, lineCount, lines, revealed, type Binding, type Night } from './night.ts'
import { sfx } from './sound.ts'
type C=CanvasRenderingContext2D
const serif='"Songti SC","Noto Serif CJK SC",serif'
const lineInk='#4c3229'
const tau=2*Math.PI
function label(c:C,text:string,x:number,y:number,size:number,color=lineInk,weight=600){
  c.fillStyle=color;c.font=weight+' '+size+'px '+serif
  c.textAlign='center';c.textBaseline='middle';c.fillText(text,x,y)
}
function pageContents(c:C,n:Night,t:number,light:{x:number,y:number}){
  label(c,'潮 汐 书 局',231,108,18,'#985325')
  label(c,'借 阅 簿',231,165,39)
  c.save();c.translate(231,243)
  for(let i=0;i<3;i++){
    c.beginPath()
    for(let j=-82;j<83;j++)c.lineTo(j,21+i*7+Math.sin(j/9+i)*2)
    c.strokeStyle='#477875';c.lineWidth=1.5;c.stroke()
  }
  c.fillStyle='#305958';c.beginPath();c.moveTo(-56,-4);c.lineTo(54,-4);c.lineTo(32,15);c.lineTo(-29,15);c.closePath();c.fill()
  c.beginPath();c.moveTo(-3,-10);c.lineTo(-3,-51);c.lineTo(-36,-10);c.closePath();c.fill()
  c.beginPath();c.moveTo(3,-10);c.lineTo(3,-44);c.lineTo(27,-10);c.closePath();c.fillStyle='#b45735';c.fill()
  c.restore()
  label(c,'前六页 · 同一笔迹',229,331,19,'#845535')
  label(c,'明天再问。',229,371,26,'#785039')
  label(c,'归还期　　空白',229,433,18,'#755239')
  label(c,'第 七 页',609,96,21,'#935531')
  if(c.canvas.width<1000)label(c,'前六页 · 同一笔迹',610,130,16,'#915531')
  for(const [i,p] of lines.entries()){
    const show=n.ink&(1<<i)
    if(show){
      label(c,p.text,609,p.y,24,'#164c48')
      continue
    }
    const pulse=2*Math.sin(t*3+i*2)
    const bright=Math.max(0,1-Math.hypot(p.x-light.x,p.y-light.y)/180)
    const g=c.createRadialGradient(p.x,p.y,2,p.x,p.y,41+pulse)
    g.addColorStop(0,'#fff4b2');g.addColorStop(1,'#b7753400')
    c.fillStyle=g;c.fillRect(p.x-45,p.y-45,90,90)
    c.strokeStyle='#277a70';c.lineWidth=1.5+bright
    for(const r of [15,22+pulse]){
      c.beginPath();c.arc(p.x,p.y,r,0,tau);c.stroke()
    }
    label(c,'✦',p.x,p.y,24+pulse,'#195d53')
  }
  if(revealed(n)){
    c.save();c.translate(660,435);c.rotate(-.06)
    label(c,'借书人　汐',0,0,24,'#9f4029')
    c.strokeStyle='#a74833';c.lineWidth=2;c.strokeRect(21,-18,37,35)
    c.restore()
    return
  }
  const g=c.createRadialGradient(light.x,light.y,0,light.x,light.y,91)
  g.addColorStop(0,'#fffadd88');g.addColorStop(1,'#ffe69700')
  c.save();c.globalCompositeOperation='screen';c.fillStyle=g;c.fillRect(light.x-92,light.y-92,184,184);c.restore()
  c.save();c.translate(light.x+21,light.y+25);c.rotate(.26+.07*Math.sin(t*2))
  c.shadowColor='#75462570';c.shadowBlur=9;c.shadowOffsetY=4
  c.fillStyle='#207568';c.fillRect(-16,-25,32,50)
  c.shadowColor='transparent';c.fillStyle='#ffd784';c.fillRect(-14,-23,28,46)
  c.fillStyle='#bb423b';c.fillRect(-3,18,6,18)
  for(let i=0;i<5;i++){
    c.rotate(tau/5);c.beginPath();c.ellipse(0,-6,3.5,6,0,0,tau);c.fill()
  }
  c.fillStyle='#fff7aa';c.beginPath();c.arc(0,0,3,0,tau);c.fill();c.restore()
}

export function createLedger(n:Night,save:()=>void,next:(way:Binding)=>void){
  const root=document.getElementById('ledger') as HTMLDialogElement
  const $=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector(s) as T
  const canvas=document.createElement('canvas'),c=canvas.getContext('2d')!
  canvas.setAttribute('aria-label','月露花笺 · 拖到水印处，或按 E 逐行揭开')
  const light={x:486,y:254,vx:0,vy:0},aim={x:486,y:254}
  const hint=$('#ledgerHint'),commit=$<HTMLButtonElement>('#bind'),options=$('#bindings')
  let selected:Binding|null=null,openedAt=0,crop=0,pointer:number|undefined
  let active=false
  function update(){
    const ready=revealed(n)
    root.dataset.ink=String(n.ink)
    options.hidden=!ready||!!n.binding
    $('#account').hidden=!n.binding
    $('#fromPage').hidden=n.photo===undefined
    $('#nightTitle').textContent=n.binding?'第七页 · '+choices[n.binding].title:'打烊以后，还有船吗？'
    if(n.binding){
      const plan=choices[n.binding]
      $('#account').textContent=(n.shared?'汐借走了今晚。':n.sent?'船在等你们。':plan.detail)+'　结余 '+balance(n)+' 币'
    }
    hint.textContent=n.binding?'《潮汐表》 · 借书人的笔迹':ready?'阿澪来借最后一本《潮汐表》。怎么借？':
      '拖动花笺，或点水印显字　'+lineCount(n)+' / 3'
    $('#nextInk').hidden=ready
    commit.hidden=!selected||!!n.binding
    for(const way of ['loan','keep'] as const){
      const plan=choices[way],button=$('[data-bind='+way+']')
      button.setAttribute('aria-pressed',String(way===selected))
      button.querySelector('b')!.textContent=plan.title+' · 收 '+plan.gain+' 币'
      button.querySelector('span')!.textContent=plan.detail
    }
    $('#total').textContent=selected?'现有 2 ＋ 收入 '+choices[selected].gain+' − 灯油 2 ＝ 余 '+choices[selected].gain+' 币':'现有 2 币　今夜灯油 2 币'
    $('#written').textContent=lines.filter((_,i)=>n.ink&(1<<i)).map(l=>l.text).join('')+(ready?' 借书人 汐':'')
  }
  function inspect(p:{x:number,y:number}){
    if(n.binding||revealed(n))return
    aim.x=p.x;aim.y=p.y
    if(expose(n,p)){sfx(revealed(n)?'bloom':'pickup');save();update()}
  }
  function seek(){
    const p=lines.find((_,i)=>!(n.ink&(1<<i)))
    if(p)inspect(p)
  }
  function drag(e:PointerEvent){
    const r=canvas.getBoundingClientRect()
    const x=crop+(e.clientX-r.x)/r.width*(840-crop),y=(e.clientY-r.y)/r.height*550
    inspect({x:Math.max(51,Math.min(787,x)),y:Math.max(48,Math.min(493,y))})
  }
  canvas.onpointerdown=e=>{
    if(pointer!==undefined||e.button!==0)return
    pointer=e.pointerId;canvas.setPointerCapture(pointer);drag(e)
  }
  canvas.onpointermove=e=>{if(e.pointerId===pointer)drag(e)}
  canvas.onlostpointercapture=()=>{pointer=undefined}
  $('#nextInk').onclick=seek
  $('#ledgerClose').onclick=()=>root.close()
  root.addEventListener('keydown',e=>{
    if(e.code==='KeyE'&&!e.repeat){e.preventDefault();seek()}
  })
  for(const way of ['loan','keep'] as const)$('[data-bind='+way+']').onclick=()=>{
    selected=way;sfx('tap');update()
  }
  commit.onclick=()=>{
    if(!selected||!bind(n,selected))return
    root.close();next(selected)
  }
  root.onclose=()=>{active=false;pointer=undefined;canvas.remove()}
  return {
    show(){
      selected=null;openedAt=performance.now();active=true
      Object.assign(aim,{x:486,y:254});Object.assign(light,aim,{vx:0,vy:0})
      $('.writing').append(canvas);update();root.showModal();sfx('page')
    },
    get open(){return root.open},
    draw(dt:number,calm:boolean){
      if(!root.open||!active)return
      const side=(window.innerWidth<610&&window.innerHeight>window.innerWidth)?403:0
      if(canvas.width!==(840-side)*2||crop!==side){
        crop=side;canvas.width=(840-crop)*2;canvas.height=1100
        root.classList.toggle('single',crop!==0)
      }
      const time=(performance.now()-openedAt)/1000
      // Damped bookmark motion, independent of the browser refresh interval.
      for(let left=dt;left>0;left-=1/120){
        const h=Math.min(left,1/120)
        light.vx+=((aim.x-light.x)*327-31*light.vx)*h
        light.vy+=((aim.y-light.y)*327-31*light.vy)*h
        light.x+=light.vx*h;light.y+=light.vy*h
      }
      const t=calm?1:time
      const flip=calm||crop?1:Math.min(1,t/.84)
      c.setTransform(2,0,0,2,-crop*2,0);c.clearRect(crop,0,840-crop,550)
      drawLedger(c,t,flip,calm?aim:light,calm)
      if(flip>.9){
        c.save();c.globalAlpha=Math.min(1,(flip-.9)*10)
        pageContents(c,n,t,calm?aim:light);c.restore()
      }
    }
  }
}
