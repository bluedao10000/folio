import { loadCourt, saveCourt } from '../rain/scene.ts'
import { createCourt } from '../rain/court.ts'
import { drawKeeper } from './keeper.ts'
declare const COURT_TEMPLATE:string
import { Courier } from './companion.ts'
import { setHallAudible, sfx, soundOn, switchSound } from './sound.ts'
import * as Phaser from 'phaser'
import { drawPerson, type Facing } from './actors.ts'
import { maps, distance, walkable, type Region, type Spot } from './maps.ts'
import { route, slide, type Point } from './navigation.ts'
import { paint, type Camera, type Pose } from './paint.ts'
import { resume, returnFromCourt, interact, objective, visibleSpots, type Reply } from './story.ts'
import type { Portal } from '../core/journey.ts'

declare const BOOKSHOP_PACKS: readonly Portal[]
declare const RPG_ASSETS: Record<string,string> | undefined
const inline = typeof RPG_ASSETS === 'undefined' ? undefined : RPG_ASSETS
const imagePath = (path:string) => inline?.[path] ?? path
const books = BOOKSHOP_PACKS
const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const world = $('world'), tags = $('targets')
const talk = $<HTMLDialogElement>('talk'), menu = $<HTMLDialogElement>('menu'), book = $<HTMLDialogElement>('book')
const inputText = $('use').querySelector('span')!
const paused = () => trip.inCourt || talk.open || menu.open || book.open
const store = 'folio.game.rpg.1'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (n:number,l:number,r:number) => Math.max(l,Math.min(n,r))
const sayDisabled = () => { $('saving').textContent='浏览器禁用了本地存储，本次进度只保留至刷新。' }
function read() {
  try { return localStorage.getItem(store) } catch { sayDisabled(); return null }
}
const raw=read()
const trip = resume(raw)
const bird=new Courier(toast)
try {
  const prev=JSON.parse(raw??'null')
  if(prev?.version===1 && Number.isInteger(prev.stars))bird.marks=prev.stars & 7
} catch { /* Invalid progress is ignored. */ }
bird.reset(trip.feet,trip.map)
const f = trip.flags
const backgrounds = {} as Record<Region, HTMLImageElement>
let alertTimer = 0
function toast(message:string) {
  clearTimeout(alertTimer)
  $('toast').textContent=message; $('toast').hidden=false
  alertTimer=window.setTimeout(()=>{ $('toast').hidden=true },2100)
}
function persist() {
  if(trip.inCourt&&court)trip.court=saveCourt(court.run)
  try {localStorage.setItem(store,JSON.stringify({version:1,...trip,stars:bird.marks}))} catch {sayDisabled()}
}
function turn(dx:number,dy:number):Facing {
  return Math.abs(dx)>Math.abs(dy) ? dx<0?'left':'right' : dy<0?'up':'down'
}
const keys = new Set<string>()
const cam:Camera = {x:0,y:0,scale:1}
const player:Pose = {...trip.feet, direction:'down', moving:false}
let dog:Pose = {...player, x:player.x-45, moving:false}
let trail:Point[] = []
let spots:Spot[] = [], buttons:HTMLButtonElement[]=[]
let first = true
let path:Point[] = []
let target:Spot|undefined
let near:Spot|undefined
let thumb:Point|undefined
let press:(Point & {id:number})|undefined
let lastSave = 0
let distanceSinceFoot = 0
let stride=0
let dashing=false
let moodUntil=0
let reaction=''
let lastNow=0
let still=0
let nearbyGreeting=''
let field:Phaser.Scene
let surface:Phaser.GameObjects.Image
let court:ReturnType<typeof createCourt>|undefined
const host=$('court')
const courtMap=new Image(),atlas=new Image()
function passage(heading:string,place:string){
  if(reduced.matches)return
  const fold=$('passage')
  fold.querySelector('span')!.textContent=heading
  fold.querySelector('strong')!.textContent=place
  fold.getAnimations().forEach(a=>a.cancel())
  fold.hidden=false
  const a=fold.animate([
    {opacity:1,clipPath:'inset(0% 0%)'},
    {opacity:.95,clipPath:'inset(0% 0%)',offset:.31},
    {opacity:0,clipPath:'inset(0% 49%)'}
  ],{duration:850,easing:'ease-in-out'})
  a.onfinish=()=>{fold.hidden=true}
}
function enterCourt(announce:boolean){
  idle()
  clearTimeout(alertTimer);$('toast').hidden=true
  $('hall').hidden=true
  host.hidden=false
  surface.setVisible(false)
  if(!court){
    const root=host.attachShadow({mode:'open'})
    root.innerHTML=COURT_TEMPLATE
    court=createCourt(field,courtMap,atlas,root,{leave:leaveCourt,replay:()=>f.seed})
  }
  document.body.dataset.map='pharmacy'
  document.title='月下寻籽 · 药屋少女的呢喃 | 潮汐书局'
  setHallAudible(false)
  court.enter(loadCourt(trip.court),soundOn())
  court.update(0)
  if(announce){sfx('page');passage('药屋少女的呢喃','月下寻籽')}
  persist()
  $('load').hidden=true
}
function leaveCourt(){
  if(!court||!trip.inCourt)return
  const earned=returnFromCourt(trip,court.run)
  const enabled=court.exit()
  if(enabled!==soundOn())void switchSound().then(updateSound)
  host.hidden=true
  for(const k of ['stage','marks','player','dog','pets'])delete document.body.dataset[k]
  $('hall').hidden=false
  surface.setVisible(true)
  idle();first=false;still=0;player.age=0;reaction='';nearbyGreeting='';$('bubble').hidden=true
  Object.assign(player,trip.feet,{direction:'down',phase:0})
  bird.reset(player,'library')
  bird.burst({x:player.x,y:player.y-48},36,'#ffee93')
  refresh()
  passage(earned?'带回月露花笺':'纸鸟归巢','潮汐书局')
  sfx(earned?'bloom':'page')
  if(earned){
    moodUntil=lastNow+2500;reaction='home'
    toast('获得月露花笺 · 交给馆主汐')
  }else if(!f.seed)toast('已折好书角，下次从这里继续')
  else toast('欢迎回到书局')
}
function updateSound(on:boolean){
  const b=$('sound')
  b.setAttribute('aria-pressed',String(on))
  b.title=on?'关闭声音':'开启声音'
  b.setAttribute('aria-label',b.title)
}

function launch() {
  if(paused())return
  const treasure = trip.map==='harbor'&&!f.shell?'bench':trip.map==='alley'&&!f.petal?'stall':
    trip.map==='library'&&bird.total===3?'chest':objective(trip)[0]
  const aim=spots.find(s=>s.id===treasure)!
  bird.scout({x:aim.x,y:aim.y-34})
  if(trip.map!=='library'){
    const direction = Math.abs(aim.x-player.x)>170 ? (aim.x<player.x?'西边':'东边') :
      Math.abs(aim.y-player.y)>150 ? (aim.y<player.y?'北边':'南边') : '附近'
    toast('纸鸟飞向了'+direction+'的'+aim.name)
  }
}
function starCount() {
  $('stars').textContent=bird.total+' / 3'
  document.body.dataset.stars=String(bird.total)
}
function pick(p:Point) {
  return {x:p.x/cam.scale+cam.x,y:p.y/cam.scale+cam.y}
}
const canWalk = (p:Point)=>walkable(trip.map,p)
const idle = () => {
  keys.clear(); path=[]; target=undefined; player.moving=false
  thumb=undefined; bird.aim=null; press=undefined; stride=0; dashing=false; $('stick').hidden=true
}
const resting = (s:Spot) => distance(player,s) <= (s.radius ?? 94)
function portal(s:Spot){return s.id==='pharmacy'||s.id==='harbor'||s.id==='alley'||s.id==='exit'}
function inReach() {
  return spots.filter(resting).sort((a,b)=>distance(player,a)-distance(player,b))[0]
}
function updateUse() {
  const spot = inReach()
  if(near === spot) return
  near=spot
  $('hint').hidden=!!spot; $('use').hidden=!spot
  if (spot) inputText.textContent=spot.id==='exit'?spot.name:(portal(spot)?'进入':spot.role?'交谈 · ':'查看 · ')+spot.name
}
function refresh() {
  setHallAudible(trip.map==='library')
  starCount()
  const room=maps[trip.map], [current,task]=objective(trip)
  const source = books.find(b=>b.work===(trip.map==='harbor'?'tidepost':'cowboy-bebop-tv'))
  $('title').textContent=room.title
  $('flytext').textContent=trip.map==='library'&&bird.total<3?'放飞点灯':'纸鸟探路'
  $('area').textContent=trip.map==='library' || !source?room.subtitle:source.title+' · '+(trip.map==='harbor'?source.chapterTitle:source.episode)
  document.title=trip.map==='library'?'潮汐书局 · 星月书厅':room.title+' · 潮汐书局'
  $('task').textContent=task
  $('count').textContent=(Number(f.sailed)+Number(f.found)+Number(f.seed))+' / 3'
  document.body.dataset.moon=f.bloom?'bloom':f.seed?'seed':trip.court?.stage??'new'
  document.body.dataset.done=f.done&&f.bloom?'yes':'no'
  document.body.dataset.map=trip.map
  spots=visibleSpots(trip)
  tags.replaceChildren()
  buttons=spots.map(spot=>{
    const b=document.createElement('button')
    const primary=spot.id===current && !(trip.map==='library'&&f.done&&f.bloom&&current==='keeper')
    const secret=['desk','chest','bench','stall'].includes(spot.id) && !primary
    b.dataset.spot=spot.id; b.title=spot.name; b.setAttribute('aria-label',spot.name)
    b.className='spot'+(portal(spot)?' gate':'')+(primary?' active':'')+(secret?' spark':'')
    const ico=document.createElement('i')
    ico.textContent=primary?'◆':portal(spot)?'✧':spot.role?'…':''
    b.append(ico,secret?'✦':spot.name)
    if(spot.id==='pharmacy'){
      const sub=document.createElement('small')
      sub.textContent=f.bloom?'月下寻籽 · 已开花':f.seed?'月下寻籽 · 已归还':trip.court?'月下寻籽 · 继续':'月下寻籽'
      b.append(sub)
    }
    b.onclick=()=>go(spot)
    tags.append(b)
    return b
  })
  near=undefined; $('hint').hidden=false; $('use').hidden=true
  updateUse()
  persist()
}
function moveLabels(w:number,h:number) {
  buttons.forEach((b,i)=>{
    const s=spots[i]!
    const sx=(s.x-cam.x)*cam.scale, sy=(s.y-cam.y)*cam.scale
    let x=sx,y=sy-(s.id==='pharmacy'?168:s.role?(s.role==='dog'?62:s.role==='keeper'?171:108):portal(s)?(s.id==='exit'?46:134):s.id==='ticket'?48:24)*cam.scale
    const important = portal(s) || b.classList.contains('active')
    const left=x<50, right=x>w-50
    const edge=left||right||y<15||y>h-18
    const hide=edge&&!important&&!(s.id==='keeper'&&sx>24&&sx<w-24)
    if (b.hidden!==hide) b.hidden=hide
    if(hide) return
    const entering=b.classList.contains('edge')!==edge
    if(entering || edge && b.dataset.edge!==(left?'L':right?'R':y<15?'U':'D')) {
      b.dataset.edge=left?'L':right?'R':y<15?'U':'D'
      b.classList.toggle('edge',edge)
      b.querySelector('i')!.textContent=edge?(left?'◀':right?'▶':y<15?'▲':'▼'):b.classList.contains('active')?'◆':portal(s)?'✧':s.role?'…':''
    }
    if(trip.map==='library'){
      if(s.id==='keeper'&&w<650)y=sy+33
      if((s.id==='harbor'||s.id==='alley')&&(edge||w<635))y=clamp(sy-49*cam.scale,w<365?210:230,h-124)
      if(s.id==='pharmacy')y=Math.max(y,h<520?72:w<620?156:127)
    }
    if(edge && (left||right) && s.id==='exit') y=h-108
    if(edge && !portal(s)) y=clamp(y,Math.min(196,h*.48),h-170)
    x=clamp(x,b.offsetWidth/2+10,w-b.offsetWidth/2-10)
    y=clamp(y, (x<333 && y<190)?(h<520?114:w<690?142:184):x>w-155?110:30, h-((w<690||Math.abs(x-w/2)<175)?97:36))
    b.style.transform='translate3d('+Math.round(x-b.offsetWidth/2)+'px,'+Math.round(y-b.offsetHeight/2)+'px,0)'
  })
}

function show(s:Spot,reply:Reply) {
  $('speaker').textContent=reply.title
  $('line').textContent=reply.archive&&inline?'账本上写着两样失物，末班船的票根和带着雨水的铜铃。页脚落着一枚小小的爪印。':reply.text
  $('reward').textContent=reply.reward ?? ''
  $('archive').hidden=!reply.archive || !!inline
  const portrait=$<HTMLImageElement>('portrait')
  const slug=s.id==='traveler'?'spike':s.id==='dog'?'ein':s.id
  const person=books.flatMap(b=>b.actors).find(a=>a.slug===slug)
  portrait.hidden=!person && !s.role
  if(person) portrait.src=imagePath(person.portrait)
  else if(s.role) {
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=100
    const c=canvas.getContext('2d')!
    if(s.id==='keeper'){
      c.fillStyle='#224345';c.fillRect(0,0,100,100)
      drawKeeper(c,50,157,1.2,0,f.bloom?'gift':'welcome')
    }else drawPerson(c,s.role,50,92,'down',false,1000)
    portrait.src=canvas.toDataURL()
  }
  talk.showModal()
  $('dismiss').focus()
}
function activate(s:Spot) {
  if(paused()||!spots.includes(s)||!resting(s))return
  idle(); first=false
  player.direction=turn(s.x-player.x,s.y-player.y)
  player.age=0
  const before=trip.map
  const reply=interact(trip,s.id)
  if(trip.inCourt){ enterCourt(true);return }
  if(before!==trip.map){
    Object.assign(player,trip.feet,{direction:trip.map==='library'?'down':'up'})
    bird.reset(player,trip.map)
    bird.burst({x:player.x,y:player.y-42},40,'#85f4ef')
    sfx('warp',trip.map)
    trail=[]
    dog={...player,x:player.x-48,moving:false}
    if(!reduced.matches) world.animate([{opacity:.32},{opacity:1}],{duration:370})
    toast(maps[trip.map].title+'  ·  '+maps[trip.map].subtitle)
  } else if(reply) {
    if(s.id==='dog') {
      dog={x:s.x,y:s.y,moving:false,direction:'right'}
      trail=[{...trip.feet}]
    }
    sfx(s.id==='dog'?'bark':s.id==='lamp'?'lamp':s.id==='chest'&&reply.reward?'chest':reply.reward?'pickup':'talk',trip.map)
    if(reply.reward) bird.burst({x:player.x,y:player.y-55},29)
    if(s.id==='keeper'&&reply.reward&&f.bloom)sfx('bloom')
    moodUntil=lastNow+(s.id==='keeper'?2650:1200)
    reaction=s.id
    $('toast').hidden=true
    show(s,reply)
  }
  refresh()
}
function go(s:Spot) {
  if(paused()) return
  idle(); first=false
  if(resting(s)) return activate(s)
  path=route(player,s,canWalk,Math.min(s.radius??94,76))
  target=path.length?s:undefined
  if(!target) toast('试试从另一边靠近')
}
function guide() {
  const s=spots.find(s=>s.id===objective(trip)[0])
  if(s)go(s)
}
function tap(p:Point) {
  if(paused())return
  const s=spots.find(s=>{
    if(s.id==='pharmacy')return Math.abs(s.x-p.x)<167&&p.y>=248&&p.y<=407
    if(s.id==='desk'&&p.x<194&&p.y>346&&p.y<548)return true
    if(s.id==='chest'&&p.x>1320&&p.y>821)return true
    const wide=s.id==='harbor'||s.id==='alley'
    return Math.abs(s.x-p.x)<(wide?130:s.role?43:51) && p.y<s.y+38 && p.y>s.y-(wide?267:s.id==='keeper'?145:s.role?94:62)
  })
  if(s) return go(s)
  if(bird.nearLight(p)) { bird.send(p); return }
  if(trip.map==='alley'&&Math.abs(p.x-1045)<46&&Math.abs(p.y-715)<61) return go(spots.find(s=>s.id==='lamp')!)
  if(trip.map==='harbor'&&Math.abs(p.x-1350)<70&&Math.abs(p.y-441)<54) return go(spots.find(s=>s.id==='bench')!)
  sfx('tap',trip.map)
  path=route(player,p,canWalk)
  target=undefined;first=false
}

function notes() {
  idle()
  const root=$('notes')
  root.replaceChildren()
  const write=(tag:string,line:string)=>{
    const node=document.createElement(tag); node.textContent=line; root.append(node)
  }
  write('h3','药屋少女的呢喃 · 月下寻籽')
  const at=trip.court?.stage
  write('p',f.bloom?'✓ 月露花印 · 月窗下开了花，猫猫和小狗还在药院。':
    f.seed?'✓ 月露花笺 · 回书厅把花笺交给汐。':
    at==='home'?'金籽已入碟，回到药屋交给猫猫。':at==='lure'?'让纸鸟把金籽引进青瓷碟。':
    at==='trace'?'已经借到灯火，留意小狗在嗅的水洼。':at==='borrow'?'带小狗到药院右边借光。':'月窗下的绿皮书通往药院。小狗也许知道金籽去了哪里。')
  write('h3','潮汐邮局 · 末班渡船')
  write('p',f.sailed?'✓ 票根 · 末班船没有落下任何人。':f.ticket?'船票在背包里，送往东面的舷梯。':'去金色书架内的白帆港，找夜班邮差阿澪。')
  write('h3','星际牛仔 · 唐人街的追逐')
  write('p',f.found?'✓ 铜铃 · 爱因和斯派克重逢了。':f.dog?'带爱因沿着巷灯照出的脚印往北走。':'蓝色书架通往雨巷，西边面摊附近有只小狗。')
  write('h3','书局星灯  ·  '+bird.total+' / 3')
  write('p',bird.total===3?'✓ 归航星图 · 星光在书厅地毯上连成了航线。':'把纸鸟拖到蓝色星灯上，或轻点星灯。点亮三盏，唤醒星图。')
  write('h3','背包')
  const items=[f.bloom?'月露花印':f.seed?'月露花笺':'',f.sailed?'末班船票根':f.ticket?'末班船票':'',f.found?'雨巷铜铃':'',f.shell?'星贝':'',f.petal?'雨樱':'',f.chest?'星砂':'',f.done?'潮汐书局馆印':''].filter(Boolean)
  write('p',items.join(' · ') || '还没有物品。留意路边闪光的地方。')
  if(f.done&&f.bloom)write('p','主线已完成。星砂箱的两件信物藏在港口长椅和唐人街面摊。')
  if(trip.map!=='library'){
    const back=document.createElement('button')
    back.textContent='走向返回书局的光圈'
    back.onclick=()=>{book.close();go(spots.find(s=>s.id==='exit')!)}
    root.append(back)
  }
  book.showModal()
}

function listen() {
  $('bag').onclick=notes
  $('fly').onclick=launch
  const sound=$<HTMLButtonElement>('sound')
  sound.onclick=async()=>{
    sound.disabled=true
    const on=await switchSound()
    sound.disabled=false
    updateSound(on)
    if(on)sfx('flutter',trip.map)
    toast(on?'音效已开启':'音效已关闭')
  }
  $('guide').onclick=guide
  $('help').onclick=()=>{idle();menu.showModal()}
  $('dismiss').onclick=()=>talk.close()
  $('continue').onclick=()=>menu.close()
  $('use').onclick=()=>{ if(near) activate(near) }
  for(const d of [book,menu]) d.querySelector<HTMLButtonElement>('.x')!.onclick=()=>d.close()
  const directions=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight']
  window.addEventListener('keydown',e=>{
    if(trip.inCourt||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return
    if(paused()){
      if(talk.open && ['KeyE','Space','Enter'].includes(e.code) && !e.repeat && document.activeElement?.tagName!=='A') {
        e.preventDefault(); talk.close()
      }
      return
    }
    if(directions.includes(e.code)){
      if(e.repeat&&!keys.has(e.code))return
      e.preventDefault(); keys.add(e.code)
      if(!e.code.startsWith('Shift')) {target=undefined;path=[];first=false}
      return
    }
    if(e.repeat)return
    if(e.code==='KeyF'){launch();return}
    if(e.code==='KeyE'||e.code==='Space'){
      e.preventDefault()
      const s=inReach()
      if(s)activate(s)
      else toast('走近人物和光点再按 E，或直接点击它')
    }else if(e.code==='KeyJ')notes()
    else if(e.code==='Escape'){ e.preventDefault(); idle(); menu.showModal() }
  })
  window.addEventListener('keyup',e=>keys.delete(e.code))
  window.addEventListener('blur',()=>{idle();persist()})
  window.addEventListener('pagehide',persist)
  document.addEventListener('visibilitychange',()=>{if(document.hidden){idle();persist()}})
  world.addEventListener('pointerdown',e=>{
    if(e.button!==0 || paused()||press) return
    idle()
    press={x:e.clientX,y:e.clientY,id:e.pointerId}
    if(distance(pick(press),bird.pos)<44/cam.scale)bird.aim={...bird.pos}
    world.setPointerCapture(e.pointerId)
  })
  world.addEventListener('pointermove',e=>{
    if(press?.id!==e.pointerId)return
    if (bird.aim) {
      bird.aim=pick({x:e.clientX,y:e.clientY})
      return
    }
    const dx=e.clientX-press.x,dy=e.clientY-press.y, n=Math.hypot(dx,dy)
    if(!thumb&&n<10)return
    first=false
    thumb={x:dx/Math.max(36,n),y:dy/Math.max(36,n)}
    const stick=$('stick')
    stick.hidden=false; stick.style.left=press.x-47+'px'; stick.style.top=press.y-47+'px'
    stick.firstElementChild!.setAttribute('style','transform:translate('+thumb.x*33+'px,'+thumb.y*33+'px)')
  })
  world.addEventListener('pointerup',e=>{
    if(press?.id!==e.pointerId)return
    if(bird.aim) {
      const end=pick({x:e.clientX,y:e.clientY})
      press=undefined;bird.aim=null
      if(distance(end,bird.pos)<23) launch()
      else bird.send(end)
      return
    }
    const drag=!!thumb
    press=undefined;thumb=undefined;$('stick').hidden=true
    if(!drag) tap({x:e.clientX/cam.scale+cam.x,y:e.clientY/cam.scale+cam.y})
  })
  world.addEventListener('pointercancel',idle)
}

function step(ms:number, dt:number) {
  if(paused()) return
  const down=(a:string,b:string)=>Number(keys.has(a)||keys.has(b))
  const dx=thumb?.x??(down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'))
  const dy=thumb?.y??(down('KeyS','ArrowDown')-down('KeyW','ArrowUp'))
  const length=Math.max(1,Math.hypot(dx,dy))
  const running=!!down('ShiftLeft','ShiftRight') && !!(dx||dy)
  if(running&&!dashing) { sfx('dash',trip.map); bird.burst(player,9) }
  dashing=running
  stride=(dx||dy||path.length)?Math.min(1,stride+dt/85):0
  const pace=(running?390:245)*dt/1000*(.38+.62*stride)
  let dest:Point=player
  if(dx||dy) dest=slide(player,{x:dx/length*pace,y:dy/length*pace},canWalk)
  else if(path.length){
    const p=path[0]!, d=distance(p,player)
    if(d<=pace) {dest=p;path.shift()}
    else dest={x:player.x+(p.x-player.x)*pace/d,y:player.y+(p.y-player.y)*pace/d}
    if(!canWalk(dest)){path=[];target=undefined;dest=player}
  }
  const wasMoving=player.moving
  player.age=(player.age??0)+dt/1000
  player.moving=distance(dest,player)>.001
  if(player.moving) {
    still=0
    const moved=distance(dest,player)
    player.phase=(player.phase??0)+moved*Math.PI/(running?53:40)
    distanceSinceFoot+=moved
    if(distanceSinceFoot>=(running?53:40)) {
      distanceSinceFoot=0; sfx('foot',trip.map)
      if(!reduced.matches)bird.burst(player, running?4:2,trip.map==='alley'?'#93defe':'#e6bd70')
    }
    player.direction=turn(dest.x-player.x,dest.y-player.y)
    player.x=dest.x;player.y=dest.y
    trip.feet={x:player.x,y:player.y}
    if(ms-lastSave>800){persist();lastSave=ms}
    updateUse()
  } else {
    if(wasMoving)persist()
    still+=dt
  }
  if(player.moving!==wasMoving)player.age=0
  if(trip.map==='alley' && f.dog && !f.found) {
    if(!trail.length||distance(trail.at(-1)!,player)>9) trail.push({...trip.feet})
    dog.moving=false
    const p=trail[0]
    if(p && (trail.length>5||distance(dog,player)>76)) {
      const span=distance(p,dog)
      const amount=Math.min(1,pace*1.28/Math.max(.001,span))
      dog.direction=turn(p.x-dog.x,p.y-dog.y)
      dog.x+=(p.x-dog.x)*amount;dog.y+=(p.y-dog.y)*amount
      dog.moving=true
      if(amount===1)trail.shift()
    }
  }
  if(target && resting(target))activate(target)
  else if(target && !path.length)target=undefined
  else if(near && portal(near) && !target && distance(player,near)<43 && player.moving) activate(near)
}

class Field extends Phaser.Scene {
  private surface!: Phaser.Textures.CanvasTexture
  private screen!: Phaser.GameObjects.Image
  private lastRegion?:Region
  create() {
    this.surface=this.textures.createCanvas('field',this.scale.width,this.scale.height)!
    this.screen=this.add.image(0,0,'field').setOrigin(0)
    field=this;surface=this.screen
    listen()
    if(trip.inCourt)enterCourt(false)
    else refresh()
  }
  update(ms:number,dt:number) {
    if(trip.inCourt&&court){
      this.lastRegion=undefined
      const run=court.run,stage=run.stage,marks=run.marks,given=run.rewarded
      court.update(dt)
      if(stage!==run.stage||marks!==run.marks||given!==run.rewarded||ms-lastSave>850){
        lastSave=ms;persist()
      }
      return
    }
    const w=this.scale.width, h=this.scale.height
    if(!w || !h)return
    if(this.surface.width!==w || this.surface.height!==h){
      this.surface.setSize(w,h); this.screen.setDisplaySize(w,h)
    }
    lastNow=ms
    const msStep=Math.min(dt,64)
    step(ms,msStep)
    if(trip.inCourt)return
    const stars=bird.marks
    bird.update(player,msStep/1000,player.moving,reduced.matches)
    if(bird.marks!==stars) { starCount(); persist(); if(bird.total===3)$('flytext').textContent='纸鸟探路' }
    if(f.found)dog={x:894,y:214,direction:'left',moving:false}
    const hall=trip.map==='library'
    const scale=Math.max(w/1536,h/1024,Math.min(w/1360,h/850),Math.min(.88,w/510,h/(hall?660:440)))
    const W=w/scale, H=h/scale
    const edge=hall?clamp((player.x-768)*.8,-W*.095,W*.095):0
    const targetX=clamp(player.x-edge-W*.5,0,1536-W)
    const targetY=clamp(player.y-H*(trip.map==='harbor'?.70:hall?.735:.67),0,1024-H)
    const snap=this.lastRegion!==trip.map||Math.abs(cam.scale-scale)>.001||!hall||reduced.matches
    const follow=snap?1:1-Math.exp(-msStep/84)
    cam.scale=scale
    if(!bird.aim||snap){
      cam.x+=(targetX-cam.x)*follow;cam.y+=(targetY-cam.y)*follow
      if(Math.abs(cam.x-targetX)<.15)cam.x=targetX
      if(Math.abs(cam.y-targetY)<.15)cam.y=targetY
    }
    this.lastRegion=trip.map
    const ctx=this.surface.getContext()
    paint(ctx,backgrounds[trip.map],trip,cam,player,dog,spots,ms,path,first,reduced.matches,bird,
      dashing,ms<moodUntil?reaction:'',still)
    const hint=$('bubble')
    const voice=still>1850 && !paused() && !reduced.matches && near?.role && still%11500<4950 ? near : null
    const intro=first && !paused() && !bird.aim && !bird.goal && trip.map==='library' && still>3700 && still<8300 && bird.total<3
    const text=voice ? ({keeper:f.seed&&!f.bloom?'你带回了什么？':'来，跟我打个招呼。',mio:'那张票被风吹跑了…',captain:'准备好上船了吗？',traveler:'你也在等雨停吗？',dog:'汪！',player:''}[voice.role!]) : intro ? (f.seed?'拖我去点亮星灯！':'月窗下的书在发光！') : ''
    if(nearbyGreeting!==text){ nearbyGreeting=text;hint.textContent=text;hint.hidden=!text }
    if(text) {
      const q=voice??bird.pos
      hint.style.left=clamp((q.x-cam.x)*cam.scale,96,w-96)+'px'
      hint.style.top=clamp((q.y-cam.y-(voice?.id==='keeper'?225:voice?172:56))*cam.scale,140,h-150)+'px'
    }
    moveLabels(w,h)
    const x=String(Math.round(player.x)), y=String(Math.round(player.y))
    if(document.body.dataset.x!==x)document.body.dataset.x=x
    if(document.body.dataset.y!==y)document.body.dataset.y=y
    if(!$('load').hidden)$('load').hidden=true
  }
}

async function boot() {
  courtMap.src=imagePath('art/court.png')
  atlas.src=imagePath('art/maomao.png')
  await Promise.all([courtMap.decode(),atlas.decode()])
  await Promise.all((['library','harbor','alley'] as Region[]).map(async id=>{
    const picture=new Image()
    picture.src=imagePath('art/'+id+'.png')
    await picture.decode()
    backgrounds[id]=picture
  }))
  new Phaser.Game({
    type:Phaser.CANVAS, parent:world, scene:Field, banner:false,
    scale:{mode:Phaser.Scale.RESIZE,width:world.clientWidth,height:world.clientHeight},
    audio:{noAudio:true}, input:false, backgroundColor:'#08182a',fps:{target:60,smoothStep:false}
  })
}
boot().catch(()=>{ $('load').textContent='地图未能载入，请从完整的 bookshop 文件夹重新打开。' })
