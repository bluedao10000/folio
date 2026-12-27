import type * as Phaser from 'phaser'
import { RainRun, along, clamp, length, mix, lamp, bowl, counter, traces, type Point } from './scene.ts'
import { RainArt } from './art.ts'
import { RainAudio } from './audio.ts'


type Portal = {leave:()=>void, replay:()=>boolean}

// The standalone preview and the library share this world, its inputs and its HUD.
export function createCourt(scene:Phaser.Scene,map:HTMLImageElement,atlas:HTMLImageElement,root:Document|ShadowRoot,port?:Portal){
  const $=<T extends HTMLElement=HTMLElement>(id:string)=>root.getElementById(id) as T
  let active=false
  const world=$('world'),dialog=$<HTMLDialogElement>('guide'),tip=$('tip'),where=$('where')
  const audio=new RainAudio()
  const low=matchMedia('(prefers-reduced-motion: reduce)')
  let run=new RainRun(), art:RainArt
  const view={x:0,y:0,w:0,h:0,z:1,start:true}
  const keys=new Set<string>()
  let finger:(Point & {id:number,kind:'floor'|'bird'|'stick'|'fly',moved:boolean})|undefined
  let stick={x:0,y:0}
  const screen=(p:Point)=>({x:(p.x-view.x)*view.z,y:(p.y-view.y)*view.z})
  const pick=(p:Point)=>({x:p.x/view.z+view.x,y:p.y/view.z+view.y})
  const coords=(e:PointerEvent)=>({x:e.clientX,y:e.clientY})
  const pos=(e:HTMLElement,p:Point)=>{e.style.left=Math.round(p.x)+'px';e.style.top=Math.round(p.y)+'px'}
  const text=(el:Element,line:string)=>{if(el.textContent!==line)el.textContent=line}
  function attach(){
    run.sound=(id,q,volume)=>audio.cue(id,clamp((q.x-run.player.x)/400,-1,1),volume)
    run.effect=(id,q,power)=>art.emit(id,q,power)
  }
  function release(){
    keys.clear();finger=undefined;stick={x:0,y:0}
    $('joystick').hidden=true;run.cancel()
  }
  function reset(){
    release();run=new RainRun((run.seedIndex+1)%traces.length);attach();view.start=true
    art.pulses=[];art.feathers=[]
  }
  function showGuide(){
    release();dialog.showModal()
  }
  function controls(){
    $('reset').onclick=$('again').onclick=reset
    $('help').onclick=showGuide
    for(const b of dialog.querySelectorAll('button'))b.onclick=()=>dialog.close()
    const sound=$<HTMLButtonElement>('sound')
    sound.onclick=async()=>{
      sound.disabled=true
      const on=await audio.set(!audio.enabled)
      sound.disabled=false
      sound.setAttribute('aria-pressed',String(on))
      sound.title=on?'关闭雨声和音效':'开启雨声和音效'
      sound.setAttribute('aria-label',sound.title)
      if(on)audio.cue('tap')
    }
    if(port){
      const back=$('back')
      back.hidden=false
      back.onclick=()=>port.leave()
      $('reset').hidden=true
      $('guideBack').hidden=false
      $('guideBack').onclick=()=>{ dialog.close();port.leave() }
      $('again').onclick=()=>{ if(port.replay())reset();else port.leave() }
      $('bookHelp').hidden=false
    }
    $('act').onclick=()=>run.action()
    tip.onclick=where.onclick=()=>{
      if(run.stage==='trace'||run.stage==='lure')run.moveTo(bowl)
      else if(run.stage!=='together')run.tap(run.focus)
    }
    window.addEventListener('keydown',e=>{
      if(!active||e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||dialog.open)return
      const k=e.code
      if(port&&k==='KeyB'&&!e.repeat){e.preventDefault();port.leave();return}
      if(k==='Escape'){e.preventDefault();showGuide();return}
      if(k==='KeyE'||k==='KeyF'){
        e.preventDefault()
        if(!e.repeat)k==='KeyE'?run.action():run.send()
      }
      if(['KeyW','KeyS','KeyA','KeyD','ShiftLeft','ShiftRight','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(k)){
        e.preventDefault();keys.add(k)
      }
    })
    window.addEventListener('keyup',e=>keys.delete(e.code))
    window.addEventListener('blur',()=>{if(active)release()})
    document.addEventListener('visibilitychange',()=>{if(active&&document.hidden)release()})
    const start=(e:PointerEvent,tool:boolean)=>{
      if(!active||finger||e.button!==0||dialog.open)return
      const p=coords(e),at=pick(p)
      const grabbed=length(at,run.bird)<Math.max(35,31/view.z)
      const spark=run.stage==='trace'&&run.clueAt(at,58)>=0||
        run.stage==='lure'&&(length(at,bowl)<59||length(at,run.seed)<58)
      const kind=tool?'fly':grabbed||spark?'bird':'floor'
      finger={...p,id:e.pointerId,kind,moved:false}
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      if(kind==='bird')run.aim(at)
    }
    world.onpointerdown=e=>start(e,false)
    $('fly').onpointerdown=e=>start(e,true)
    $('fly').onclick=e=>{if(e.detail===0)run.send()}
    window.addEventListener('pointermove',e=>{
      if(finger?.id!==e.pointerId)return
      const p=coords(e)
      if(!finger.moved&&length(p,finger)<8)return
      finger.moved=true
      if(finger.kind==='bird'||finger.kind==='fly'){
        run.aim(pick(p));return
      }
      finger.kind='stick'
      const dx=p.x-finger.x,dy=p.y-finger.y,r=Math.max(45,Math.hypot(dx,dy))
      stick={x:dx/r,y:dy/r}
      const joy=$('joystick')
      joy.hidden=false;pos(joy,finger)
      joy.querySelector('i')!.style.transform='translate('+stick.x*35+'px,'+stick.y*35+'px)'
    })
    window.addEventListener('pointerup',e=>{
      if(finger?.id!==e.pointerId)return
      const q=pick(coords(e)),{kind,moved}=finger
      finger=undefined;stick={x:0,y:0};$('joystick').hidden=true
      if(kind==='bird'||kind==='fly'&&moved){run.aim(q);run.release()}
      else if(kind==='fly')run.send()
      else if(kind==='floor')run.tap(q)
    })
    window.addEventListener('pointercancel',()=>{if(active)release()})
    world.addEventListener('contextmenu',e=>e.preventDefault())
  }
  function updateCamera(cam:Phaser.Cameras.Scene2D.Camera,w:number,h:number,dt:number){
    const p=run.player,s=run.stage,short=h<530, portrait=w<h*.83
    const close=s==='together'&&length(p,counter)<239
    const z0=Math.max(w/1536,h/1024,Math.min(w/1260,h/800),Math.min(.88,w/490,h/620))
    const z=close?z0*(portrait?1.08:1.17):z0
    const smooth=low.matches||view.start?1:1-Math.exp(-dt*8.8)
    const lock=(run.aiming||run.beam)&&!view.start
    if(!lock)view.z=mix(view.z,z,view.start?1:smooth*.6)
    const W=w/view.z,H=h/view.z
    let x=p.x, y=H>=787?H/2+Math.max(0,p.y-H*.77):p.y-H*.14
    if(s==='meet'){
      x=portrait?p.x+clamp((run.dog.x-p.x)*.2,-W*.2,W*.2):746+(p.x-645)*.66
      if(short)y=p.y-124
    }
    if(s==='borrow'){x+=clamp((lamp.x-x)*.39,-W*.24,W*.24);if(short)y=p.y-118}
    if(s==='trace'||s==='lure'){
      x+=clamp((763-x),-W*.37,W*.37)
      if(H<787)y=clamp(518,p.y-H*.29,p.y+H*.24)
    }
    if(s==='home'||s==='together'){
      x+=clamp((774-x),-W*.31,W*.31)
      y=clamp(close?461:498,p.y-H*.26,p.y+H*.17)
    }
    const tx=clamp(x-W/2,0,Math.max(0,1536-W)),ty=clamp(y-H/2,0,Math.max(0,1024-H))
    if(!lock){
      view.x=mix(view.x,tx,smooth);view.y=mix(view.y,ty,smooth)
      if(Math.abs(view.x-tx)<.21)view.x=tx
      if(Math.abs(view.y-ty)<.21)view.y=ty
    }
    view.w=w;view.h=h;view.start=false
    cam.setZoom(view.z).setScroll(view.x+W/2-w/2,view.y+H/2-h/2)
  }
  function label(id:string,icon:string,copy:string){
    const e=$(id)
    if(e.dataset.icon!==icon){e.dataset.icon=icon;e.querySelector('use')!.setAttribute('href','#'+icon)}
    text(e.querySelector('span')!,copy)
  }
  function hud(){
    const s=run.stage,end=s==='together',trace=s==='trace',pet=run.petting
    const home=s==='home',meet=s==='meet',borrow=s==='borrow',lure=s==='lure'
    const {w,h}=view
    text($('task'),meet?'摸摸小狗，帮猫猫找金籽':borrow?pet?'小狗闻到了金籽的气味':'点右边的灯笼，让纸鸟借光':
      trace?'看小狗往哪儿嗅，点水面的闪光':lure?'拖动纸鸟，把金籽引进青瓷碟':home?'点猫猫，把金籽还给她':run.rewarded?'点心给小狗啦 · 放飞纸鸟陪它玩':'金籽已归还 · 再和猫猫聊聊')
    $('ending').hidden=!(end&&!run.rewarded&&run.age>.74&&run.age<7&&length(run.player,counter)<252)
    $('again').hidden=!end||w<485
    if(port){
      const carrying=end&&!port.replay()
      $('back').classList.toggle('carrying',carrying)
      text($('back').querySelector('span')!,carrying?'带花笺回书局':'回书局')
      $('reset').hidden=!end||!port.replay()||w>=485
      $('again').hidden=!end||w<485
      text($('again'),carrying?'回书局':'再玩一次')
      text($('ending').querySelector('div')!,carrying?'✦  获得月露花笺  ✦':'✦  月下寻籽  ✦')
      text($('ending').querySelector('small')!,'点猫猫再说句话，或回书局找汐')
    }
    $('intro').hidden=!meet||run.time>10
    const useLamp=borrow&&run.nearLamp,near=run.close
    label('act',run.canGive?'spark':useLamp?'lamp':near?'paw':'call',run.canGive?'交给猫猫':useLamp?'借光':near?'摸摸它':'呼唤')
    label('fly','paper',trace?'照亮水面':lure?'引到碟里':end?'抛给小狗':'放飞纸鸟')
    $('act').classList.toggle('primary',run.canGive||useLamp||near&&!(trace||lure))
    $('fly').classList.toggle('primary',trace||lure)
    if((trace||lure)&&run.time-run.lastHint>5&&!run.aiming&&!run.beam){
      run.say(trace?'拖纸鸟去照亮点，或直接点一下':'也可以直接点一下发光的碟子',2.7)
      run.lastHint=run.time+6
    }
    const flash=$('flash')
    flash.hidden=run.time>=run.messageUntil
    if(!flash.hidden)text(flash,run.message)
    const q=run.focus,at=screen(q)
    const off=at.x<28||at.x>w-28||at.y<60||at.y>h-49
    const talk=$('talk'),mao=screen(run.maomao)
    const top=mao.y-158*view.z
    const beside=top<46&&mao.y>78
    talk.hidden=run.time>=run.talkUntil||mao.x<0||mao.x>w||mao.y<78||top>h-80||!flash.hidden
    if(!talk.hidden){
      text(talk.querySelector('span')!,run.speech)
      const half=talk.offsetWidth*.5
      const placeLeft=mao.x>w*.47
      const x=clamp(beside?mao.x+(placeLeft?-1:1)*(half+38):mao.x,half+9,w-half-9)
      talk.classList.toggle('beside',beside)
      talk.classList.toggle('left',placeLeft)
      pos(talk,{x,y:beside?Math.max(103,mao.y-28*view.z):top})
      talk.style.setProperty('--point',clamp(half+mao.x-x,17,2*half-17)+'px')
    }
    const y=at.y-(meet?102:borrow?92:home?170:65)*view.z
    tip.hidden=pet||end||trace||lure||run.path.length>0||run.aiming||off
    if(!tip.hidden){
      const bump=low.matches?0:Math.sin(run.time*3)*3
      const x=clamp(at.x,66,w-66)
      let ty=home&&!talk.hidden?at.y+46:y
      if(ty<62||x<285&&ty<130)ty=at.y+45
      tip.classList.toggle('below',ty>at.y)
      label('tip',meet?'paw':borrow?'lamp':'spark',meet?'摸摸它':borrow?'借灯火':'交给猫猫')
      pos(tip,{x,y:clamp(ty+bump,30,h-102)})
    }
    where.hidden=!off||end||pet||!!run.path.length
    if(!where.hidden){
      const a=Math.atan2(at.y-h*.5,at.x-w*.5)
      where.querySelector('i')!.style.transform='rotate('+a+'rad)'
      text(where.querySelector('span')!,meet?'小狗':borrow?'灯笼':trace?'水洼':lure?'碟子':'猫猫')
      pos(where,{x:clamp(at.x,55,w-55),y:clamp(at.y,131,h-105)})
    }
    const data=document.body.dataset
    const observed={stage:s,marks:run.marks,x:Math.round(run.player.x),y:Math.round(run.player.y),
      player:run.player.action,dog:run.dog.action,pets:run.pets}
    for(const [k,v] of Object.entries(observed))if(data[k]!==String(v))data[k]=String(v)
  }

  art=new RainArt(scene,map,atlas)
  controls()
  function enter(next:RainRun,enabled=false){
    run=next
    active=true
    attach();view.start=true
    art.pulses=[];art.feathers=[]
    art.visible(true)
    const sound=$<HTMLButtonElement>('sound')
    sound.disabled=false
    sound.setAttribute('aria-pressed',String(enabled))
    sound.title=enabled?'关闭雨声和音效':'开启雨声和音效'
    sound.setAttribute('aria-label',sound.title)
    if(enabled)void audio.set(true).then(on=>{if(active)sound.setAttribute('aria-pressed',String(on))})
  }
  function exit(){
    const enabled=audio.enabled
    active=false
    release()
    if(dialog.open)dialog.close()
    art.visible(false)
    audio.dispose()
    scene.cameras.main.setZoom(1).setScroll(0,0)
    return enabled
  }
  function update(delta:number){
    if(!active)return
    const dt=Math.min(.06,delta/1000)
    const w=scene.scale.width,h=scene.scale.height
    if(!w||!h||!dt)return
    const pressed=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
    if(!dialog.open){
      run.step(dt,{x:stick.x||pressed('KeyD','ArrowRight')-pressed('KeyA','ArrowLeft'),
        y:stick.y||pressed('KeyS','ArrowDown')-pressed('KeyW','ArrowUp'),
        sprint:!!pressed('ShiftLeft','ShiftRight'),beam:keys.has('Space')})
      audio.mix(run.player.x,run.player.y,run.joy,run.stage==='lure'?run.seed:undefined)
    }
    if(view.w!==w||view.h!==h)view.start=true
    updateCamera(scene.cameras.main,w,h,dt)
    art.paint(run,dialog.open?0:dt,low.matches)
    hud()
    $('loading').hidden=true
  }
  return {enter,exit,update,get run(){return run}}
}
