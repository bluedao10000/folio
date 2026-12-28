import type { Point } from './navigation.ts'
import { distance, type Region } from './maps.ts'
import { sfx } from './sound.ts'

type C = CanvasRenderingContext2D
const circle = Math.PI * 2
const teal = '#7fffff', honey = '#ffe5a0'
type Spark = Point & { vx:number, vy:number, life:number, age:number, color:string }
const lights = [{x:434,y:705},{x:1040,y:477},{x:944,y:742}]
const range = (x:number,a:number,b:number)=>Math.max(a,Math.min(b,x))

function dot(c:C,x:number,y:number,r:number,ink:string) {
  c.fillStyle=ink;c.beginPath();c.arc(x,y,r,0,circle);c.fill()
}
function aura(c:C,x:number,y:number,r:number,ink:string) {
  const g=c.createRadialGradient(x,y,1,x,y,r)
  g.addColorStop(0,ink+'94');g.addColorStop(.43,ink+'31');g.addColorStop(1,ink+'00')
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r)
}
function fold(c:C,ink:string,...coords:number[]) {
  c.fillStyle=ink
  c.beginPath();c.moveTo(coords[0]!,coords[1]!)
  for(let i=2;i<coords.length;i+=2)c.lineTo(coords[i]!,coords[i+1]!)
  c.closePath();c.fill()
}
function drawLight(c:C,p:Point,lit:boolean,now:number,selected:boolean) {
  c.save();c.translate(p.x,p.y)
  c.fillStyle='#180e1f6e';c.beginPath();c.ellipse(0,25,24,7,0,0,circle);c.fill()
  c.translate(0,Math.sin(now*.0025+p.x)*3)
  aura(c,0,0,lit?92:52,lit?'#ffd045':'#50dfeb')
  if (selected) { c.strokeStyle=honey;c.lineWidth=2;c.beginPath();c.arc(0,0,32,0,circle);c.stroke() }
  const flame = lit?'#fff7a0':'#86edff'
  fold(c,'#372237',-18,-14,0,-26,18,-14,15,12,0,23,-15,12)
  fold(c,'#e9ac4a',-16,-13,0,-24,16,-13,13,11,0,20,-13,11)
  fold(c,lit?'#c85417':'#053248',-13,-11,0,-19,13,-11,10,9,0,16,-10,9)
  fold(c,flame,0,-15,3,-4,11,-2,3,1,0,12,-3,1,-11,-2,-3,-4)
  dot(c,0,-2,3.1,'#fffad5')
  c.fillStyle='#5e3337';c.fillRect(-13,15,26,6)
  c.fillStyle='#f0b85c';c.fillRect(-11,14,22,3)
  if(lit)for(let j=0;j<5;j++){
    c.globalAlpha=.8*(1-(now*.0008+j*.23)%1)
    dot(c,Math.sin(j*43+now*.002)*14,-16-((now*.028+j*43)%40),2,flame)
  }
  c.restore()
}

// A folded courier flies through the space above the walkable plane, including over furniture.
export class Courier {
  pos:Point = {x:0,y:0}
  velocity = {x:0,y:0}
  aim:Point|null = null
  goal:Point|null = null
  facing = 1
  marks = 0
  private age = 0
  private linger = 0
  private hush = 0
  private sparks:Spark[]=[]
  private trail:Point[]=[]
  private cooldown = 0
  private release = 0
  private room:Region='library'
  private notify:(s:string)=>void
  constructor(report:(s:string)=>void) {
    this.notify=report
  }
  reset(p:Point,room:Region) {
    this.room=room;this.pos={x:p.x+85,y:p.y-100};this.velocity={x:0,y:0}
    this.goal=this.aim=null;this.age=0;this.linger=0;this.sparks=[];this.trail=[]
    this.release=0;this.cooldown=0;this.hush=9
  }
  get total(){return lights.filter((_,i)=>this.marks&(1<<i)).length}
  burst(p:Point, count=16, col=honey) {
    for(let j=0;j<count;j++){
      const a=j*2.4+this.age, speed=35+Math.random()*105
      this.sparks.push({x:p.x,y:p.y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed-65,life:.45+Math.random()*.5,age:0,color:col})
    }
    if(this.sparks.length>120)this.sparks.splice(0,this.sparks.length-120)
  }
  nearLight(p:Point) {
    return this.room==='library' && lights.some(l=>distance(p,l)<42)
  }
  send(dest:Point) {
    const lamp = this.room==='library' && lights.find(l=>distance(l,dest)<64)
    this.goal=lamp || {x:range(dest.x,34,1502),y:range(dest.y,53,960)}
    this.aim=null;this.linger=0;this.hush=4;this.release=0
    this.burst(this.pos,8);sfx('flutter',this.room)
  }
  scout(fallback:Point) {
    const next = lights.filter((l,i)=>!(this.marks&(1<<i))).sort((a,b)=>distance(a,this.pos)-distance(b,this.pos))[0]
    this.send(this.room==='library'&&next?next:fallback)
  }
  update(player:Point,delta:number,moving:boolean,calm:boolean) {
    this.age+=delta;this.hush-=delta;this.cooldown-=delta
    if(moving)this.hush=Math.max(this.hush,1.3)
    const p=this.pos, v=this.velocity, goal=this.goal
    this.sparks=this.sparks.filter(s=>{
      s.age+=delta; s.x+=s.vx*delta; s.vy+=delta*190; s.y+=s.vy*delta
      return s.age<s.life && !calm
    })
    if(this.aim) return
    // Idle changes between following a shoulder, exploring a nearby light and perching.
    const nearKeeper=this.room==='library'&&Math.abs(player.x-608)<162&&Math.abs(player.y-524)<130
    const side=player.x>1170||nearKeeper&&player.x<608?-1:1
    const float=calm?0:Math.sin(this.age*2.7)*8
    const curious=!moving && this.hush<=0 && this.room==='library' && !calm &&
      lights.find((l,i)=>!(this.marks&(1<<i))&&distance(l,player)<260)
    const perch = !moving && this.age%12>8.7
    const dest=goal || (curious?{x:curious.x+34,y:curious.y-47+float}:
      {x:player.x+side*(perch?40:83+float*1.4),y:player.y-(perch?62:101)+float})
    // Integrate the damped flight at small fixed-size substeps so a slow frame cannot overshoot a lamp.
    for(let d=delta;d>0;d-=1/120){
      const step=Math.min(1/120,d)
      const dx=dest.x-p.x,dy=dest.y-p.y
      const k=goal?105:moving?51:24
      const drag=goal?16:Math.sqrt(k)*1.84
      v.x+=(dx*k-drag*v.x)*step; v.y+=(dy*k-drag*v.y)*step
      const ratio=Math.max(1,Math.hypot(v.x,v.y)/(goal?730:525))
      v.x/=ratio;v.y/=ratio
      p.x+=v.x*step;p.y+=v.y*step
    }
    if(Math.abs(v.x)>24)this.facing=Math.sign(v.x)
    else if(!goal)this.facing=-side
    if(!calm && Math.hypot(v.x,v.y)>90 && this.cooldown<=0) {
      this.cooldown=.021;this.trail.push({...p})
      if(this.trail.length>14)this.trail.shift()
    } else if(this.trail.length && Math.hypot(v.x,v.y)<90)this.trail.shift()
    if(!goal)return
    this.release+=delta
    if(distance(p,goal)<12 || this.release>3.6) {
      if(!this.linger){
        this.burst(goal,22)
        const i=lights.findIndex(l=>distance(goal,l)<38)
        if(this.room==='library'&&i>=0&&!(this.marks&(1<<i))){
          this.marks|=1<<i; sfx('lamp',this.room)
          this.notify(this.total===3?'三盏星灯亮了 · 地毯上浮现归航星图':'星灯点亮  '+this.total+' / 3')
        }
      }
      this.linger+=delta
      if(this.linger>.85)this.goal=null
    }
  }
  lamps(c:C,now:number) {
    if(this.room!=='library')return
    if(this.total===3) {
      c.save();c.globalAlpha=.56+.24*Math.sin(now*.002)
      c.strokeStyle='#ffe089';c.lineWidth=1.6
      const vertices=[0,3,6,2,5,1,4].map(i=>({
        x:770+Math.sin(i/7*circle)*179,y:545-Math.cos(i/7*circle)*118
      }))
      c.beginPath()
      for(const {x,y} of vertices)c.lineTo(x,y)
      c.closePath();c.stroke()
      for(const {x,y} of vertices){aura(c,x,y,18,'#ffd341');dot(c,x,y,4,'#ffeda8')}
      c.restore()
    }
    lights.forEach((l,i)=> drawLight(c,l,!!(this.marks&(1<<i)),now,!!this.aim&&distance(this.aim,l)<64))
  }
  draw(c:C,now:number,calm:boolean) {
    const p=this.pos
    if(this.aim){
      c.save();c.strokeStyle=golden; c.lineWidth=2.5;c.setLineDash([5,10])
      c.beginPath();c.moveTo(p.x,p.y);c.quadraticCurveTo((this.aim.x+p.x)/2,Math.min(p.y,this.aim.y)-50,this.aim.x,this.aim.y);c.stroke()
      c.setLineDash([]);c.beginPath();c.arc(this.aim.x,this.aim.y,17,0,circle);c.stroke();c.restore()
    }
    for(const [i,k] of this.trail.entries()){
      c.globalAlpha=(i+1)/this.trail.length*.68;dot(c,k.x,k.y,1.2+i*.21,i%3?golden:teal)
    }
    for(const s of this.sparks){
      c.globalAlpha=1-s.age/s.life;c.fillStyle=s.color;c.fillRect(s.x,s.y,3,4)
    }
    c.globalAlpha=1
    c.save();c.translate(p.x,p.y)
    const beat=calm?.2:Math.sin(now*(this.goal?.024:.012))
    c.scale(this.facing,1)
    c.rotate(clampAngle(this.velocity.y/770))
    aura(c,0,0,55,'#ffc442')
    // Tail, far wing, folded belly, near wing, beak and the tiny wax seal.
    fold(c,'#623537',-7,2,-39,-8,-28,9,-36,19,5,10)
    fold(c,'#26c5b6',-10,2,-35,-5,-25,9,-32,16,-6,8)
    fold(c,'#ffac3e',0,0,7+beat*6,-30+beat*19,18,-6)
    fold(c,'#864521',-26,-3,8,-10,17,-18,25,-11,32,-6,23,-3,10,11,-10,11)
    fold(c,'#fff3b1',-23,-2,8,-8,17,-16,24,-10,23,-4,9,9,-9,9)
    fold(c,'#eba737',-20,0,9,9,0,3,15,-6)
    fold(c,'#ff833a',23,-10,31,-6,23,-5)
    const y=-26+beat*24, x=-20-beat*10
    fold(c,'#8a4a24',4,3,x-2,y-3,-17,1,-6,9)
    fold(c,'#fff9d6',4,2,x,y,-15,1,-6,7)
    fold(c,'#ffcf64',3,2,x,y,-7,3)
    dot(c,2,4,3.7,'#c84927')
    if(!calm&&now%3400<135)c.fillRect(15,-9,5,1.6)
    else {dot(c,17,-9,2.4,'#282037');dot(c,17.5,-9.7,.7,'#fff')}
    c.restore()
  }
}
const golden='#ffdc7b'
const clampAngle=(x:number)=>range(x,-.38,.38)
