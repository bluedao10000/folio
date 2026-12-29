import { createWorlds } from './worlds.ts'
import { campaignStore } from './bookmark.ts'
import { createPostcard } from './postcard.ts'
import { createLedger } from './ledger.ts'
import { nightLog, balance } from './night.ts'
import { Signal } from './signal.ts'
import { bowl, loadCourt, saveCourt } from '../rain/scene.ts'
import { createCourt } from '../rain/court.ts'
import { drawKeeper } from './keeper.ts'
declare const COURT_TEMPLATE:string
import { Courier } from './companion.ts'
import { setHallAudible, sfx, soundOn, switchSound } from './sound.ts'
import * as Phaser from 'phaser'
import { drawPerson, type Facing } from './actors.ts'
import { maps, distance, type Region, type Spot } from './maps.ts'
import type { Point } from './navigation.ts'
import { initNavigation, navigation } from '../navigation/runtime.ts'
import { paint, type Camera, type Pose } from './paint.ts'
import { resume, returnFromCourt, interact, mioLine, objective, visibleSpots, type Reply } from './story.ts'
import type { Portal } from '../core/journey.ts'

declare const WORLD_DEMO:boolean
declare const BOOKSHOP_PACKS: readonly Portal[]
declare const RPG_ASSETS: Record<string,string> | undefined
const inline = typeof RPG_ASSETS === 'undefined' ? undefined : RPG_ASSETS
const imagePath = (path:string) => inline?.[path] ?? path
const books = BOOKSHOP_PACKS
const $ = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T
const world = $('world'), tags = $('targets')
const talk = $<HTMLDialogElement>('talk'), menu = $<HTMLDialogElement>('menu'), book = $<HTMLDialogElement>('book')
const inputText = $('use').querySelector('span')!
const paused = () => !!edition?.scene || trip.inCourt || talk.open || menu.open || book.open || ledger.open || postcard.open
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const clamp = (n:number,l:number,r:number) => Math.max(l,Math.min(n,r))
const sayDisabled = () => { $('saving').textContent='浏览器禁用了本地存储，本次进度只保留至刷新。' }
const bookmark = campaignStore(sayDisabled, WORLD_DEMO?'folio.game.worlds.1':undefined)
// An opt-in chapter preview can be replayed without reading or writing the campaign.
const preview=!WORLD_DEMO&&new URLSearchParams(location.search).get('preview')==='page7'
const raw=preview?null:bookmark.read()
const trip = resume(raw)
const edition=WORLD_DEMO?createWorlds(trip,raw):undefined
const goal=()=>edition?.objective()??objective(trip)
if(preview){
  trip.inCourt=true
  returnFromCourt(trip,loadCourt({version:1,stage:'together',seed:bowl,seedIndex:1,studied:[0,1],pets:1,rewarded:true}))
  $('saving').textContent='第七页试读 · 从交还花笺开始，刷新可重新选择。试读不读写主线存档。'
}
const bird=new Courier(toast)
try {
  const prev=JSON.parse(raw??'null')
  if(prev?.version===1 && Number.isInteger(prev.stars))bird.marks=prev.stars & 7
} catch { /* Invalid progress is ignored. */ }
bird.reset(trip.feet,trip.map)
const f = trip.flags
const night=trip.night
const signal=new Signal()
if(night.sent){signal.strike(1);signal.update(10,0)}
let signAt=-1
const ledger=createLedger(night,persist,way=>{
  idle();sfx('page');refresh()
  passage((way==='loan'?'外借给阿澪':'窗边阅览')+' · 余 '+balance(night)+' 币','第二夜 · 末班渡船')
})
const backgrounds = {} as Record<Region, HTMLImageElement>
const postcard=createPostcard(night,()=>backgrounds.harbor,persist)
function shore(){
  idle();$('coda').hidden=true
  if(book.open)book.close()
  if(ledger.open)$<HTMLDialogElement>('ledger').close()
  sfx('page');postcard.show()
}
let alertTimer = 0
function toast(message:string) {
  clearTimeout(alertTimer)
  $('toast').textContent=message; $('toast').hidden=false
  alertTimer=window.setTimeout(()=>{ $('toast').hidden=true },2100)
}
function persist() {
  if(preview)return
  if(trip.inCourt&&court)trip.court=saveCourt(court.run)
  bookmark.write({version:1,...trip,stars:bird.marks,ferry:edition?.ferry})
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
let target:{spot:Spot,interact:boolean}|undefined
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
  if(earned&&edition)f.bloom=true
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
  if(earned&&edition){toast('月露花笺 · 月窗下开花了');return}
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
  const treasure = edition ? edition.scout() :
    trip.map==='harbor'&&!f.shell?'bench':trip.map==='alley'&&!f.petal?'stall':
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
const canWalk = (p:Point)=>navigation.walkable(trip.map,p)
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
  const room=maps[trip.map], [current,task]=goal()
  const source = books.find(b=>b.work===(trip.map==='harbor'?'tidepost':'cowboy-bebop-tv'))
  $('title').textContent=room.title
  $('flytext').textContent=trip.map==='library'&&bird.total<3?'放飞点灯':'纸鸟探路'
  document.body.dataset.night=!f.bloom?'waiting':night.shared?'shared':night.promised?'promised':night.sent?'sent':night.binding??'page'
  $('area').textContent=trip.map==='library'&&f.bloom&&!night.shared?(night.binding?'第二夜 · 末班渡船':'第一夜 · 第七页'):trip.map==='library' || !source?room.subtitle:source.title+' · '+(trip.map==='harbor'?source.chapterTitle:source.episode)
  if(preview&&trip.map==='library')$('area').textContent=night.binding?'试读 · 第二夜':'试读 · 刷新重玩'
  document.title=trip.map==='library'?'潮汐书局 · 星月书厅':room.title+' · 潮汐书局'
  if(edition){
    $('area').textContent=trip.map==='library'?'作品之夜':edition.ferry.sailed?'末班渡船 · 6:48':'末班渡船 · 6:47'
    document.title=$('title').textContent+' · '+$('area').textContent
    // Decode Mio's local portrait while the player crosses the quay.
    if(trip.map==='harbor' && document.body.dataset.map!=='harbor'){
      const mio=source?.actors.find(a=>a.slug==='mio')
      if(mio){
        const portrait=$<HTMLImageElement>('portrait')
        portrait.src=imagePath(mio.portrait)
        void portrait.decode().catch(()=>{}) // A later dialogue can retry a failed load.
      }
    }
  }
  $('task').textContent=task
  $('count').textContent=(Number(f.sailed)+Number(f.found)+Number(f.seed))+' / 3'
  document.body.dataset.moon=f.bloom?'bloom':f.seed?'seed':trip.court?.stage??'new'
  document.body.dataset.done=f.done&&f.bloom?'yes':'no'
  document.body.dataset.map=trip.map
  spots=edition?.spots()??visibleSpots(trip)
  tags.replaceChildren()
  buttons=spots.map(spot=>{
    const b=document.createElement('button')
    const primary=spot.id===current && !(edition&&trip.map==='library') && !(trip.map==='library'&&f.done&&night.shared&&current==='keeper')
    const secret=!(edition&&spot.id==='bench')&&['desk','chest','bench','stall'].includes(spot.id) && !primary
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
    if(edition?.sub(spot.id)){
      const label=document.createElement('small')
      label.textContent=edition.sub(spot.id)
      b.append(label)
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
    let x=sx,y=sy-(s.id==='signal'?(night.binding==='loan'?175:75):s.id==='sign'?143:s.id==='desk'&&f.bloom?70:s.id==='pharmacy'?168:s.role?(s.role==='dog'?62:s.role==='keeper'?171:108):portal(s)?(s.id==='exit'?46:134):s.id==='ticket'?48:24)*cam.scale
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
    // Across the east bench the offscreen pier and the captain share a bearing.
    if(edition&&s.id==='lamp'&&(left||right))y=Math.min(h*.64,h-175)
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
  if(person) {
    const src=imagePath(person.portrait)
    if(!portrait.naturalWidth||portrait.getAttribute('src')!==src)portrait.src=src
  }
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
  if(s.id==='desk'&&f.bloom){ledger.show();return}
  const before=trip.map
  const reply=edition?edition.reply(s,backgrounds.alley,persist,()=>{
    idle();refresh();sfx('page',trip.map)
    buttons.find(b=>b.dataset.spot===s.id)?.focus({preventScroll:true})
  }):interact(trip,s.id)
  if(edition?.scene){setHallAudible(false);$('toast').hidden=$('bubble').hidden=true;nearbyGreeting='';persist();return}
  if(trip.inCourt){ enterCourt(true);return }
  if(s.id==='signal'){
    const lamp=night.binding==='loan'
    signal.strike(s.x-player.x)
    sfx(lamp?'lamp':'page',trip.map)
    bird.burst({x:s.x+(lamp?47:0),y:s.y-(lamp?82:15)},20,lamp?'#ffd686':'#a4fffa')
    toast(lamp?'灯亮了。对岸也亮了一盏。':'纸船绕过桥墩，向书局漂去了。')
  }else if(s.id==='sign'){
    signAt=lastNow
    sfx('page');bird.burst({x:s.x,y:s.y-77},28,'#ffe896')
    const coda=$('coda')
    coda.querySelector('small')!.textContent='第一章 · 打烊以后，还有船吗？'
    coda.querySelector('strong')!.textContent='「走吧。今天轮到我借你一晚上。」'
    coda.querySelector('span')!.textContent=night.binding==='loan'?'阿澪接过钥匙。窗外的两盏灯，一明一暗。':'窗外，一只纸船正轻轻地敲着玻璃。'
    coda.hidden=false
    if(!reduced.matches)coda.animate([{opacity:0,offset:0},{opacity:0,offset:.24},{opacity:1}],{duration:850})
  }else if(before!==trip.map){
    $('coda').hidden=true
    Object.assign(player,trip.feet,{direction:trip.map==='library'?'down':'up'})
    bird.reset(player,trip.map)
    bird.burst({x:player.x,y:player.y-42},40,'#85f4ef')
    sfx('warp',trip.map)
    trail=[]
    dog={...player,x:player.x-48,moving:false}
    if(!reduced.matches) world.animate([{opacity:.32},{opacity:1}],{duration:370})
    toast(edition&&trip.map==='harbor'?(f.sailed?'末班渡船已离港':'第三声汽笛响过，钟还停在 6:47。'):maps[trip.map].title+'  ·  '+maps[trip.map].subtitle)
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
function go(s:Spot,interact=true) {
  if(paused()) return
  idle(); first=false
  if(resting(s)){
    if(interact)activate(s)
    else toast('已到达 · 点'+s.name+'互动')
    return
  }
  path=navigation.route(trip.map,player,s,Math.min(s.radius??94,s.id==='signal'?111:76))
  target=path.length?{spot:s,interact}:undefined
  if(!target) toast('试试从另一边靠近')
}
function guide() {
  const s=spots.find(s=>s.id===goal()[0])
  if(!s||paused())return
  if(!edition){go(s);return}
  if(trip.map==='library'&&f.sailed&&f.found){notes();return}
  go(s,false)
}
function tap(p:Point) {
  if(paused())return
  const s=spots.find(s=>{
    if(s.id==='pharmacy')return Math.abs(s.x-p.x)<167&&p.y>=248&&p.y<=407
    if(s.id==='signal')return Math.abs(s.x+(night.binding==='loan'?28:0)-p.x)<68 && p.y>s.y-(night.binding==='loan'?165:66) && p.y<s.y+30
    if(s.id==='sign')return Math.abs(p.x-s.x)<72 && p.y>s.y-129 && p.y<s.y+20
    if(s.id==='desk'&&p.x<194&&p.y>346&&p.y<548)return true
    if(s.id==='chest'&&p.x>1320&&p.y>821)return true
    const wide=s.id==='harbor'||s.id==='alley'
    return Math.abs(s.x-p.x)<(wide?130:s.role?43:51) && p.y<s.y+38 && p.y>s.y-(wide?267:s.id==='keeper'?145:s.role?94:62)
  })
  if(s) return go(s)
  if(bird.nearLight(p)) { bird.send(p); return }
  if(trip.map==='alley'&&Math.abs(p.x-1045)<46&&Math.abs(p.y-715)<61) return go(spots.find(s=>s.id==='lamp')!)
  if(trip.map==='harbor'&&Math.abs(p.x-1350)<70&&Math.abs(p.y-441)<54) {
    const bench=spots.find(s=>s.id==='bench')
    if(bench)return go(bench)
  }
  sfx('tap',trip.map)
  path=navigation.route(trip.map,player,p)
  target=undefined;first=false
}

function notes() {
  idle()
  const root=$('notes')
  root.replaceChildren()
  const write=(tag:string,line:string)=>{
    const node=document.createElement(tag); node.textContent=line; root.append(node)
  }
  if(edition){
    edition.notes(root)
    if(trip.map==='harbor'){
      const back=document.createElement('button')
      back.textContent='沿光圈返回书局'
      back.onclick=()=>{book.close();go(spots.find(s=>s.id==='exit')!)}
      root.append(back)
    }
    book.showModal()
    return
  }
  if(f.bloom){
    write('h3',(night.shared?'✓ ':'')+'第一章 · 打烊以后，还有船吗？')
    write('p',nightLog(night))
    const link=(id:string,name:string,open:()=>void)=>{
      const action=document.createElement('button')
      action.id=id;action.textContent=name;action.onclick=open;root.append(action)
    }
    if(night.shared)link('souvenir',night.photo!==undefined?'翻看白帆港合照':'和汐去看海',shore)
    if(trip.map==='library')link('toDesk','走到柜台 · 翻开第七页',()=>{
      book.close();go(spots.find(s=>s.id==='desk')!)
    })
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
  const items=[night.shared?(night.binding==='loan'?'汐的船票':'窗边的纸船'):'',f.bloom?'月露花印':f.seed?'月露花笺':'',f.sailed?'末班船票根':f.ticket?'末班船票':'',f.found?'雨巷铜铃':'',f.shell?'星贝':'',f.petal?'雨樱':'',f.chest?'星砂':'',f.done?'潮汐书局馆印':''].filter(Boolean)
  write('p',items.join(' · ') || '还没有物品。留意路边闪光的地方。')
  if(f.done&&f.bloom)write('p','三界已连通。星砂箱的两件信物藏在港口长椅和唐人街面摊。')
  if(trip.map!=='library'){
    const back=document.createElement('button')
    back.textContent='走向返回书局的光圈'
    back.onclick=()=>{book.close();go(spots.find(s=>s.id==='exit')!)}
    root.append(back)
  }
  book.showModal()
}

function listen() {
  $('shore').onclick=shore
  $('fromPage').onclick=shore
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
    if(edition?.scene||trip.inCourt||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return
    // A held key can otherwise activate the button that gains focus after an interaction.
    if(e.repeat&&e.target instanceof HTMLButtonElement&&['Enter','NumpadEnter','Space'].includes(e.code)){
      e.preventDefault()
      return
    }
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
  if(dx||dy) dest=navigation.slide(trip.map,player,{x:dx/length*pace,y:dy/length*pace})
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
    $('coda').hidden=true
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
  if(target && resting(target.spot)){
    if(target.interact)activate(target.spot)
    else {idle();persist()}
  }
  else if(target && !path.length)target=undefined
  else if(near && portal(near) && !(edition&&near.id==='exit') && !target && distance(player,near)<43 && player.moving) activate(near)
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
    if(edition?.scene){edition.scene.update(Math.min(dt,64));return}
    if(trip.inCourt&&court){
      this.lastRegion=undefined
      const run=court.run,stage=run.stage,marks=run.marks,given=run.rewarded
      court.update(dt)
      if(stage!==run.stage||marks!==run.marks||given!==run.rewarded||ms-lastSave>850){
        lastSave=ms;persist()
      }
      return
    }
    if(postcard.open){postcard.draw(Math.min(dt,64)/1000,reduced.matches);return}
    if(ledger.open){ledger.draw(Math.min(dt,64)/1000,reduced.matches);return}
    const w=this.scale.width, h=this.scale.height
    if(!w || !h)return
    if(this.surface.width!==w || this.surface.height!==h){
      this.surface.setSize(w,h); this.screen.setDisplaySize(w,h)
    }
    lastNow=ms
    const msStep=Math.min(dt,64)
    step(ms,msStep)
    if(trip.inCourt||edition?.scene)return
    if(trip.map==='harbor'&&night.binding)signal.update(msStep/1000,.51*Math.sin(ms*.001))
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
      dashing,ms<moodUntil?reaction:'',still,signal,
      night.shared?(signAt<0||reduced.matches?99:(ms-signAt)/1000):-1)
    edition?.souvenirs(ctx,cam,reduced.matches?0:ms)
    const hint=$('bubble')
    const voice=$('coda').hidden && still>1850 && !paused() && !reduced.matches && near?.role && still%11500<4950 ? near : null
    const intro=!edition && first && !paused() && !bird.aim && !bird.goal && trip.map==='library' && still>3700 && still<8300 && bird.total<3
    const text=voice ? ({keeper:f.seed&&!f.bloom?'你带回了什么？':'来，跟我打个招呼。',mio:edition?.message()??mioLine(trip,'idle'),captain:edition?(f.sailed?'总算到齐了。':'还差一位。'):f.sailed?'我会等。':'准备好上船了吗？',traveler:'你也在等雨停吗？',dog:'汪！',player:''}[voice.role!]) : intro ? (f.seed?'拖我去点亮星灯！':'月窗下的书在发光！') : ''
    if(nearbyGreeting!==text){ nearbyGreeting=text;hint.textContent=text;hint.hidden=!text }
    if(text) {
      const q=voice??bird.pos, x=(q.x-cam.x)*cam.scale, y=(q.y-cam.y)*cam.scale
      // Returning from the nets puts the player directly above Mio.
      const beside=voice?.id==='mio' && player.y<q.y-32
      hint.classList.toggle('east',beside && x<=w/2)
      hint.classList.toggle('west',beside && x>w/2)
      hint.style.left=(beside ? x+(x<=w/2?36:-36) : clamp(x,96,w-96))+'px'
      const above=voice?.id==='keeper'?225:voice?172:56
      hint.style.top=(beside ? clamp(y-51*cam.scale,110,h-86) : clamp(y-above*cam.scale,140,h-150))+'px'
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
  await Promise.all([courtMap.decode(),atlas.decode(),initNavigation()])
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
