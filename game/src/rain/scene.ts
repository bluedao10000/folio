// Gameplay is independent of the renderer. All positions are feet in the 1536 × 1024 apothecary courtyard.
import { route, slide, type Point } from '../rpg/navigation.ts'
import type { ActorPose } from './cast.ts'
import type { DogPose } from './dog.ts'
import type { Cue } from './audio.ts'

export type { Point }
export type Stage = 'meet'|'borrow'|'trace'|'lure'|'home'|'together'
export type Effect = 'step'|'paw'|'heart'|'gold'|'shake'|'voice'|'touch'|'bark'|'spark'|'scoop'|'bump'
type Contact = 'dog'|'lamp'|'maomao'|'clue'
type Facing = ActorPose['dir']
export const lamp={x:1046,y:535}, wick={x:1046,y:436}, counter={x:764,y:420}
export const traces=[{x:927,y:641},{x:594,y:604},{x:743,y:518}]
export const bowl={x:764,y:694}
const seedBounds={left:527,right:983,top:471,bottom:786}
export const goal={x:668,y:462}
export const length=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y)
export const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
export const mix=(a:number,b:number,k:number)=>a+(b-a)*k
export const toward=(a:number,b:number,k:number)=>a+clamp(b-a,-k,k)
export const lerp=(a:Point,b:Point,f:number)=>({x:mix(a.x,b.x,f),y:mix(a.y,b.y,f)})
export const along=(p:Point,dx:number,dy:number)=>({x:p.x+dx,y:p.y+dy})
const unit=(x:number,y:number)=>{const m=Math.max(1,Math.hypot(x,y));return {x:x/m,y:y/m}}
function face(dx:number,dy:number):Facing{
  return Math.abs(dx)>Math.abs(dy)?dx<0?'left':'right':dy<0?'up':'down'
}
function direction(d:Facing){
  return {x:d==='right'?1:d==='left'?-1:0,y:d==='down'?1:d==='up'?-1:0}
}
export function road({x,y}:Point){
  if(y<397||y>955||x<148||x>1392)return false
  if(y>685&&(x<252||x>1290))return false
  if(y>834&&(x<389||x>1165))return false
  if(Math.abs(x-lamp.x)<29 && Math.abs(y-lamp.y)<19)return false
  return true
}
type Body = Point & {vx:number,vy:number,phase:number,dir:Facing,pace:number}
type Person = Body & {action:ActorPose['action'],age:number}
type Pup = Body & {action:DogPose['action'],age:number}
const body=(x:number,y:number,dir:Facing):Body=>({x,y,vx:0,vy:0,phase:0,dir,pace:0})
export type Input={x:number,y:number,sprint:boolean,beam:boolean}
export const quiet:Input={x:0,y:0,sprint:false,beam:false}
export class RainRun {
  stage:Stage='meet'
  time=0
  age=0
  idle=0
  player:Person={...body(645,615,'down'),action:'idle',age:0}
  dog:Pup={...body(452,554,'right'),action:'sniff',age:0}
  maomao:Person={...body(counter.x,counter.y,'down'),action:'idle',age:0}
  bird:Point={x:713,y:517}
  wing={x:0,y:0}
  fly:Point|null=null
  aiming=false
  beam=false
  perch=0
  glow=0
  marks=0
  shine=0
  seenAt:number[]=[]
  petUntil=0
  pets=0
  callUntil=0
  barkAt=-9
  lastCue=-8
  lastHint=-9
  message=''
  messageUntil=0
  dogLeap=0
  dogWet=-10
  joy=0
  private followUntil=0
  private leapt=false
  private lastTrot=0
  private dash=false
  private petSide=1
  private stop=0
  seed:Point={x:0,y:0}
  spin=0
  private seedV={x:0,y:0}
  studied=new Set<number>()
  private scanning=-1
  speech=greetings.meet
  rewarded=false
  treatAt=-10
  get treating(){return this.time-this.treatAt<2.7}
  talkUntil=5.6
  talkAge=0
  inspectUntil=0
  seedIndex:number
  constructor(seedIndex=1){this.seedIndex=clamp(Math.floor(seedIndex),0,2)}
  speak(line:string,stay=3.6){
    this.speech=line;this.talkUntil=this.time+stay;this.talkAge=0
  }
  private goal:Contact|null=null
  private pupGoal:Point={x:0,y:0}
  private pupPath:Point[]=[]
  private repath=0
  path:Point[]=[]
  marker:Point|null=null
  effect: (id:Effect,p:Point,strength:number)=>void=()=>{}
  sound: (id:Cue,p:Point,strength?:number)=>void=()=>{}
  get mark(){return traces[this.seedIndex]}
  get found(){return this.stage==='lure'||this.stage==='home'||this.stage==='together'}
  get canGive(){return this.stage==='home'&&length(this.player,this.maomao)<183}
  clueAt(p:Point,r=66){return traces.findIndex((q,i)=>!this.studied.has(i)&&length(p,q)<r)}
  get petting(){return this.time<this.petUntil}
  get called(){return this.time<this.followUntil}
  get warm(){return this.stage==='trace'||this.found}
  get close(){return length(this.player,this.dog)<112}
  get nearLamp(){return length(this.player,lamp)<186}
  get focus():Point{
    if(this.stage==='meet')return this.dog
    if(this.stage==='borrow')return wick
    if(this.stage==='trace')return this.mark!
    if(this.stage==='lure')return bowl
    return this.maomao
  }
  say(message:string,seconds=2){
    this.message=message;this.messageUntil=this.time+seconds
  }
  private change(stage:Stage) {
    this.age=0;this.stage=stage
    this.messageUntil=0;this.lastHint=this.time;this.followUntil=0
    this.pupPath=[];this.repath=0
  }
  private bark() {
    if(this.time-this.barkAt<1.6)return
    this.barkAt=this.time;this.effect('bark',this.dog,1);this.sound('bark',this.dog)
  }
  halt(){
    this.path=[];this.goal=null;this.marker=null
  }
  cancel(){
    this.halt();this.aiming=false;this.beam=false
    this.player.vx=this.player.vy=0
  }
  moveTo(q:Point,goal:Contact|null=null){
    const p=this.player
    this.halt()
    if(goal==='dog'&&this.close){this.pet();return}
    if(goal==='lamp'&&this.nearLamp){this.light();return}
    if(goal==='maomao'&&length(p,this.maomao)<171){this.greet();return}
    const r=goal==='dog'?74:goal==='lamp'?124:goal==='maomao'?(this.stage==='home'?6:97):goal==='clue'?165:0
    this.path=route(p,q,road,r)
    this.marker=this.path.at(-1)??null
    this.goal=this.path.length?goal:null
    if(this.marker){this.effect('touch',this.marker,1);this.sound('tap',p,.5)}
  }
  tap(q:Point) {
    const d=this.dog
    if(this.stage==='trace'){
      const i=this.clueAt(q)
      if(i>=0){this.illuminate(traces[i]!);return}
    }
    if(this.stage==='lure'&&length(q,bowl)<68){this.cast(bowl);return}
    if(length(q,along(d,0,-29))<58){this.moveTo(d,'dog');return}
    if(Math.abs(q.x-this.maomao.x)<56&&q.y>this.maomao.y-133&&q.y<this.maomao.y+20){
      if(this.stage==='home'){
        this.moveTo({x:868,y:481},'maomao')
      }else this.greet()
      return
    }
    if((Math.abs(q.x-lamp.x)<53 && q.y>lamp.y-157&&q.y<lamp.y+24)||length(q,{x:1343,y:239})<63){
      if(this.stage==='borrow')this.moveTo(lamp,'lamp')
      else if(this.stage==='meet'){this.speak('先问问那只鼻子灵的。');this.bark()}
      else this.cast(wick)
      return
    }
    if(this.stage==='lure'&&length(q,this.seed)<100){this.cast(q);return}
    this.moveTo(q)
  }
  action(){
    if(this.canGive){this.greet();return}
    if(this.stage==='borrow'&&this.nearLamp){this.light();return}
    if(this.close){this.pet();return}
    this.call()
  }
  call(){
    if(this.time<this.callUntil)return
    this.callUntil=this.time+.75;this.followUntil=this.time+3.4
    this.effect('voice',this.player,1);this.sound('whistle',this.player)
    this.pupPath=[];this.repath=0
    this.player.dir=face(this.dog.x-this.player.x,this.dog.y-this.player.y)
  }
  pet(){
    if(this.petting)return
    if(!this.close){this.moveTo(this.dog,'dog');return}
    this.halt()
    const p=this.player,d=this.dog
    this.petSide=d.x<p.x?-1:1
    if(!road(along(p,this.petSide*76,11)))this.petSide*=-1
    p.vx=p.vy=0
    p.dir=this.petSide<0?'left':'right'
    this.petUntil=this.time+1.58;this.pets++
    this.followUntil=0;this.callUntil=0
    this.pupPath=[];this.repath=0
    if(this.stage==='meet'){this.change('borrow');this.speak('它闻到了。借一点灯火来。')}
    this.sound('pet',d)
    this.effect('heart',along(p,32*this.petSide,-61),1)
  }
  private greet(){
    if(this.stage==='home'){
      if(!this.canGive){this.moveTo({x:868,y:481},'maomao');return}
      this.change('together');this.halt();this.fly=null
      this.player.dir=this.player.x>this.maomao.x?'left':'right'
      this.sound('home',this.maomao);this.effect('gold',along(this.maomao,0,-40),1)
      this.effect('heart',along(this.dog,0,-65),1)
      this.speak('算你眼尖。功劳嘛……它占七成。',4.4)
      this.bark();return
    }
    if(this.stage==='together'&&!this.rewarded){
      this.rewarded=true
      this.treatAt=this.time;this.followUntil=this.petUntil=0;this.fly=null
      this.speak('喏，给大功臣的。慢点吃。',3.2)
      this.sound('wing',this.maomao)
      return
    }
    const lines={meet:'小家伙守在那儿，准是闻到了。',borrow:'东边那盏灯。借一点光就够了。',trace:'会追着光跑的那粒，才是我要找的。',lure:'慢慢来，把光引到青瓷碟里。',together:'只剩碎屑了。你倒是很会讨人喜欢。'}
    this.inspectUntil=this.time+1.1;this.speak(lines[this.stage])
    this.sound('tap',this.maomao)
  }
  light(){
    if(this.stage!=='borrow')return
    if(!this.nearLamp){this.say('靠近右边的灯，再让纸鸟借光');return}
    this.halt();this.fly={...wick};this.perch=this.time+1.25
    this.sound('wing',this.bird);this.player.dir=face(wick.x-this.player.x,wick.y-this.player.y)
  }
  cast(q:Point){
    this.fly={x:clamp(q.x,18,1518),y:clamp(q.y,54,959)}
    this.perch=this.time+(this.stage==='lure'?3.2:this.stage==='trace'?2.6:1.65)
    if(this.time-this.lastCue>.38){this.lastCue=this.time;this.sound('wing',this.bird)}
  }
  aim(q:Point){
    this.aiming=true;this.cast(q)
  }
  release(){
    if(!this.aiming)return
    this.aiming=false
    if(!this.fly)return
    if(this.stage==='borrow'&&length(this.fly,wick)<83){
      if(this.nearLamp)this.light()
      else {this.moveTo(lamp,'lamp');this.say('和小狗一起靠近暖灯')}
     } else if(this.stage==='trace'){
      const i=this.clueAt(this.fly,79)
      if(i>=0)this.illuminate(traces[i]!)
      else if(this.shine<.04&&this.time-this.lastHint>2){this.speak('再照空地，我要收灯油钱了。');this.lastHint=this.time}
    } else if(this.stage==='lure'&&length(this.fly,bowl)<82)this.cast(bowl)
  }
  private illuminate(q:Point){
    if(length(q,this.player)>426)this.moveTo(q,'clue')
    this.cast(q)
  }
  send(){
    const p=this.player
    if(this.stage==='borrow'&&this.nearLamp){this.light();return}
    const v=direction(p.dir)
    const at=along(p,v.x*136,v.y*136)
    if(this.stage==='trace'){
      const open=traces.filter((_,i)=>!this.studied.has(i)).sort((a,b)=>length(a,at)-length(b,at))
      if(open[0])this.illuminate(open[0])
    }else if(this.stage==='lure')this.cast(bowl)
    else {this.cast(at);this.effect('touch',this.fly!,1)}
  }
  private flight(dt:number,input:Input){
    const p=this.player
    if(input.beam){
      if(!this.beam){this.beam=true;this.cast(this.bird)}
      const at=this.fly??this.bird
      this.fly={x:clamp(at.x+input.x*dt*295,14,1522),y:clamp(at.y+input.y*dt*295,45,975)}
      this.perch=this.time+1.6
    } else if(this.beam){this.beam=false;this.aiming=true;this.release()}
    if(!this.aiming&&!this.beam&&this.perch<this.time&&this.goal!=='clue')this.fly=null
    const drift=Math.sin(this.time*2.6)
    const resting=this.idle>3&&Math.sin(this.time*.7)>-.15&&!this.petting
    const aim=this.fly??along(p,(p.x>1150?-1:1)*(resting?42:68+drift*8),resting?-76:-111+drift*8)
    const k=this.fly?180:58,v=this.wing,b=this.bird
    const drag=Math.sqrt(k)*1.84
    v.x+=((aim.x-b.x)*k-v.x*drag)*dt
    v.y+=((aim.y-b.y)*k-v.y*drag)*dt
    const max=Math.max(1,Math.hypot(v.x,v.y)/1050)
    v.x/=max;v.y/=max;b.x+=v.x*dt;b.y+=v.y*dt
    if(this.stage==='borrow'&&this.fly&&length(b,wick)<51&&this.nearLamp){
      if(this.goal==='lamp')this.halt()
      this.change('trace');this.effect('scoop',wick,1);this.sound('glint',wick)
      this.say('借到灯火了',1.3);this.petUntil=0
    }
    this.glow=toward(this.glow,this.warm?1:0,dt*2.3)
    if(this.stage==='trace'&&this.fly){
      const i=this.clueAt(b,59)
      if(this.scanning!==i){this.shine=0;this.scanning=i}
      if(i<0)return
      const mark=traces[i]!
      if(length(p,mark)>440){
        if(this.time-this.lastHint>1.5){this.say('光快散了，再走近几步');this.lastHint=this.time}
        return
      }
      this.shine=clamp(this.shine+dt*1.88,0,1)
      if(this.shine>=1){
        this.studied.add(i);this.seenAt[i]=this.time;this.shine=0;this.marks++
        this.lastHint=this.time;this.inspectUntil=this.time+.68
        if(this.goal==='clue')this.halt()
        if(i===this.seedIndex){
          this.change('lure');this.bark()
          this.seed={...mark};this.sound('found',mark);this.effect('gold',mark,1)
          this.speak('找到了！嘘，它会跟着光走。')
        } else {
          this.sound('glint',mark,.55);this.effect('scoop',mark,.65)
          this.speak(i===0?'一颗琉璃珠。不会自己跑。':i===1?'桂花的碎瓣，倒是挺香。':'只是花萼。看，边上还有露水。')
        }
      }
    }
  }
  private followLight(dt:number){
    if(this.stage!=='lure')return
    const q=this.seed,v=this.seedV
    const target=this.fly?this.bird:q
    const dist=length(target,q)
    // At the dish the reflected light reaches every corner of the wet courtyard.
    const onDish=this.fly&&length(this.fly,bowl)<5&&length(this.bird,bowl)<24
    const active=(dist<259||onDish)&&!!this.fly
    const k=active?31:0
    const before={...q}
    v.x+=((target.x-q.x)*k-v.x*7.6)*dt
    v.y+=((target.y-q.y)*k-v.y*7.6)*dt
    const r=Math.max(1,Math.hypot(v.x,v.y)/218)
    v.x/=r;v.y/=r
    q.x=clamp(q.x+v.x*dt,seedBounds.left,seedBounds.right)
    q.y=clamp(q.y+v.y*dt,seedBounds.top,seedBounds.bottom)
    this.spin+=length(q,before)/16
    if(length(q,bowl)<30&&this.age>.32){
      this.change('home');this.sound('found',bowl);this.effect('gold',bowl,1)
      this.seed={...bowl};this.fly=null;this.aiming=false;this.petUntil=0
      this.inspectUntil=this.time+.95
      this.speak('别让它再溜了，拿来给我瞧瞧。')
    }
  }
  get examining(){return this.scanning}
  private stepBody(b:Body,dest:Point|undefined,velocity:Point,speed:number,dt:number,isDog:boolean){
    const len=Math.hypot(velocity.x,velocity.y)
    const n=Math.max(1,len)
    const u=velocity.x/n*speed,v=velocity.y/n*speed
    const accel=isDog?1820:len?2420:3360
    const delta=Math.max(1,Math.hypot(b.vx-u,b.vy-v)/(accel*dt))
    b.vx+=(u-b.vx)/delta;b.vy+=(v-b.vy)/delta
    const before={x:b.x,y:b.y}
    let dx=b.vx*dt,dy=b.vy*dt
    if(dest&&length(dest,b)<Math.max(2,Math.hypot(dx,dy)+.4)){dx=dest.x-b.x;dy=dest.y-b.y}
    const after=slide(before,{x:dx,y:dy},road)
    b.x=after.x;b.y=after.y
    const d=length(before,after)
    b.pace=d/dt
    if(d>.001){
      if(b.pace>22) b.dir=face(b.x-before.x,b.y-before.y)
      const step=isDog?30:b.pace>270?53:40
      const offset=Math.PI*.5
      const prev=Math.floor((b.phase+offset)/Math.PI)
      b.phase+=d*Math.PI/step
      const next=Math.floor((b.phase+offset)/Math.PI)
      if(next!==prev){
        const at=along(b,(next%2?1:-1)*(isDog?9:11),-1)
        this.effect(isDog?'paw':'step',at,.48+.52*Math.min(1,b.pace/280))
        this.sound(isDog?'paw':'step',at,isDog?.45:Math.min(1,.45+b.pace/580))
      }
    }
    if(dest&&length(b,dest)<1.3){b.vx=b.vy=0;return true}
    if(d<.001&&len){b.vx=b.vy=0}
    return false
  }
  private walk(dt:number,input:Input){
    const p=this.player
    const keys=!input.beam&&!!(input.x||input.y)
    if(keys){this.halt();this.petUntil=0}
    if(this.goal==='dog'&&this.close){this.pet();return}
    if(this.goal==='lamp'&&length(p,lamp)<141){this.light();return}
    const dest=this.path[0]
    const velocity=keys?input:dest?unit(dest.x-p.x,dest.y-p.y):{x:0,y:0}
    const running=input.sprint&&keys
    if(running&&!this.dash)this.sound('dash',p,.68)
    this.dash=running
    const was=p.pace
    if(this.stepBody(p,dest,velocity,running?348:206,dt,false)){
      this.path.shift()
      if(!this.path.length){
        const act=this.goal;this.halt()
        if(act==='dog')this.pet()
        if(act==='lamp')this.light()
        if(act==='maomao')this.greet()
        if(act==='clue'&&this.fly)this.perch=this.time+1.2
      }
    }
    if(was>50&&p.pace<=50)this.stop=this.time+.135
    this.idle=p.pace>12?0:this.idle+dt
    const action:ActorPose['action']=p.pace>260?'run':p.pace>25?'walk':this.petting?'pet':
      this.time<this.callUntil?'call':this.fly?'hold':this.stop>this.time?'brake':
      this.stage==='together'&&this.age<2?'happy':'idle'
    if(action!==p.action){p.age=0;p.action=action}
    else p.age+=dt
    if(p.action==='hold'&&this.fly)p.dir=face(this.fly.x-p.x,this.fly.y-p.y)
  }
  private puppy(dt:number){
    const d=this.dog,p=this.player,dist=length(p,d)
    const heel=along(p,p.x<770?-64:64,8)
    const settle=road(heel)?heel:p
    let q:Point=d,look:Point=p
    let action:DogPose['action']='idle',speed=230
    if(this.petting){
      q=along(p,this.petSide*76,11)
      action=this.petUntil-this.time>.55?'nuzzle':'shake'
      if(action==='shake'&&d.action!=='shake'){this.effect('shake',d,1);this.sound('shake',d)}
    } else if(this.called){
      q=settle;action='play';speed=318
      if(this.time-this.callUntil>-.22&&this.time-this.callUntil<-.19)this.bark()
    } else if(this.stage==='meet'){
      const cycle=this.time%7
      action=dist<154?'play':cycle<2.3?'sniff':cycle<4.6?'sit':cycle<5.4?'shake':'idle'
      if(action==='shake'&&d.action!=='shake'){this.effect('shake',d,.7);this.sound('shake',d,.5)}
    } else if(this.stage==='borrow'){
      const behind=d.x+28<p.x
      const forward={x:Math.min(931,Math.max(398,p.x+129)),y:515+Math.cos(p.x*.011)*40}
      q=dist>310||p.y<360||p.y>701?settle:forward
      if(this.idle>1.15&&!behind&&dist>90){q=d;action='sit'}
      if(this.idle>3.2&&dist<220)action='sniff'
      if(dist>194||behind)speed=328
      if(this.nearLamp){q={x:873,y:540};look=wick;action='play'}
    } else if(this.stage==='trace'){
      const mark=this.mark!
      q=along(mark,mark.x<670?74:-76,17);look=mark
      action=this.inspectUntil>this.time?'shake':this.shine>.1?'play':'sniff'
      if(dist>480)q=settle
      if(!this.leapt&&d.x<782&&d.pace>120){this.leapt=true;this.lastTrot=this.time}
      if(this.leapt){
        const t=(this.time-this.lastTrot)/.42
        this.dogLeap=t<1?Math.sin(t*Math.PI)*23:0
        if(t>=1&&t<1+dt/.42){this.effect('step',d,1);this.sound('step',d,.7)}
      }
    } else if(this.stage==='lure'){
      this.dogLeap=0
      q=along(this.seed,this.mark!.x<670?76:-76,12)
      look=this.seed;action='play';speed=275
    } else if(this.stage==='home'){
      q=goal;look=this.maomao;action='sit'
    } else {
      q=goal;look=this.maomao
      if(this.treating){
        const age=this.time-this.treatAt
        q=goal;action=age<.61?'play':age<1.73?'sniff':'happy'
        if(age>=1.73&&age<1.73+dt){
          this.effect('heart',along(d,0,-61),1);this.sound('pet',d)
        }
      } else if(this.fly&&road(this.fly)){q=this.fly;look=this.fly;action='play';speed=312}
      else action=this.age<2?'happy':Math.sin(this.time)>0?'happy':'sit'
    }
    if(q===d){this.pupPath=[];this.repath=0}
    else if(this.time>this.repath&&(!this.pupPath.length||length(this.pupGoal,q)>17)){
      this.pupGoal={x:q.x,y:q.y}
      this.pupPath=route(d,q,road,7)
      this.repath=this.time+.16
    }
    const node=this.pupPath[0]
    const u=node?unit(node.x-d.x,node.y-d.y):{x:0,y:0}
    if(this.stepBody(d,node,u,speed,dt,true))this.pupPath.shift()
    if(d.pace>33)action=d.pace>255?'run':'walk'
    else if(length(d,look)>2)d.dir=face(look.x-d.x,look.y-d.y)
    if(action!==d.action){d.action=action;d.age=0}else d.age+=dt
  }
  step(delta:number,input:Input) {
    for(let remaining=Math.min(.08,delta);remaining>1e-7;remaining-=1/120){
      const dt=Math.min(1/120,remaining)
      this.time+=dt;this.age+=dt
      this.walk(dt,input);this.flight(dt,input);this.puppy(dt)
      this.followLight(dt)
      this.talkAge+=dt
      const m=this.maomao
      const dx=counterTarget(this)-m.x
      const stride=toward(0,dx,dt*103)
      m.x+=stride;m.phase+=Math.abs(stride)*Math.PI/49
      const action=Math.abs(dx)>6?'walk':this.stage==='together'&&(this.age<1.4||this.time-this.treatAt<1.02)?'kneel':
        this.time<this.inspectUntil||this.talkAge<1.1?'call':'idle'
      m.dir=(action==='walk'?dx:(this.stage==='together'?this.dog.x:this.fly?.x??this.player.x)-m.x)<0?'left':'right'
      if(m.action!==action){m.action=action;m.age=0}else m.age+=dt
      this.joy=toward(this.joy,this.stage==='together'?1:0,dt*.69)
    }
  }
}

function counterTarget(run:RainRun){
  return run.stage==='borrow'?867:run.stage==='trace'?clamp(run.bird.x,641,896):
    run.stage==='lure'?clamp(run.seed.x,640,881):run.stage==='together'?748:counter.x
}

// A bookmark stores decisions and positions only. A cast, route or animation never resumes on its own.
type Footing=Point & {dir:Facing}
export type CourtSave={
  version:1
  stage:Stage
  seedIndex:number
  studied:number[]
  seed:Point
  pets:number
  rewarded:boolean
  player:Footing
  dog:Footing
}
export function saveCourt(run:RainRun):CourtSave {
  const feet=({x,y,dir}:Body):Footing=>({x,y,dir})
  return {
    version:1,stage:run.stage,seedIndex:run.seedIndex,studied:[...run.studied],
    seed:{...run.seed},pets:run.pets,rewarded:run.rewarded,
    player:feet(run.player),dog:feet(run.dog)
  }
}

const greetings:Record<Stage,string>={
  meet:'我没弄丢。是金籽自己跑了。',
  borrow:'小家伙闻到了。去东边借点灯火吧。',
  trace:'看看它在嗅哪儿。把那处照亮。',
  lure:'它还跟着光呢。往青瓷碟里引。',
  home:'收好了？拿来给我看看。',
  together:'金籽收好了。还有一位功臣没领赏呢。'
}
function restoreFeet(target:Body,feet:Footing|undefined){
  if(!feet||!Number.isFinite(feet.x)||!Number.isFinite(feet.y)||!road(feet))return
  target.x=feet.x;target.y=feet.y
  if(['up','down','left','right'].includes(feet.dir))target.dir=feet.dir
}
const validIndex=(index:unknown):index is number=>
  typeof index==='number'&&Number.isInteger(index)&&index>=0&&index<traces.length

export function loadCourt(data:unknown):RainRun {
  if(!data||typeof data!=='object')return new RainRun()
  const {version,stage,seedIndex,studied,seed,pets,rewarded,player,dog}=data as Partial<CourtSave>
  if(version!==1||typeof stage!=='string'||!Object.hasOwn(greetings,stage)||!validIndex(seedIndex)||
    !Array.isArray(studied)||studied.length>traces.length||![...studied].every(validIndex)||
    typeof pets!=='number'||!Number.isSafeInteger(pets)||pets<0||(pets===0)!==(stage==='meet')||
    typeof rewarded!=='boolean'||(rewarded&&stage!=='together'))return new RainRun()
  const run=new RainRun(seedIndex)
  run.stage=stage
  // The seed must still be searchable before discovery, and the final clue afterwards.
  run.studied=new Set(studied)
  if((!run.warm&&studied.length)||studied.length!==run.studied.size||
    run.studied.has(seedIndex)!==run.found||(run.found&&studied.at(-1)!==seedIndex))return new RainRun()
  run.marks=run.studied.size
  run.pets=pets
  run.rewarded=rewarded
  if(stage==='lure'){
    const {left,right,top,bottom}=seedBounds
    const valid=seed&&Number.isFinite(seed.x)&&Number.isFinite(seed.y)&&
      seed.x>=left&&seed.x<=right&&seed.y>=top&&seed.y<=bottom&&length(seed,bowl)>=30
    run.seed=valid?{x:seed.x,y:seed.y}:{...run.mark!}
  }else if(run.found){
    if(seed?.x!==bowl.x||seed.y!==bowl.y)return new RainRun()
    run.seed={...bowl}
  }
  restoreFeet(run.player,player)
  restoreFeet(run.dog,dog)
  run.bird=along(run.player,run.player.x>1150?-68:68,-111)
  run.maomao.x=counterTarget(run)
  run.glow=run.warm?1:0
  if(stage==='together'){
    run.age=8 // The handover and its banner have already played.
    run.joy=1
  }
  run.lastHint=0
  run.speak(rewarded?'它吃得连一点碎屑都没剩下。':greetings[stage],5.6)
  return run
}
