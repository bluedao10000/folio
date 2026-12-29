import { portObject } from './night.ts'
import { drawSignal, type Signal } from './signal.ts'
import { drawSign } from './sign.ts'
import { drawVisitor } from '../rain/visitor.ts'
import { drawKeeper } from './keeper.ts'
import { hallLight, moonShelf } from './hall.ts'
import type { Courier } from './companion.ts'
import { drawPerson, type Facing } from './actors.ts'
import { distance, type Spot } from './maps.ts'
import type { Point } from './navigation.ts'
import type { Trip } from './story.ts'

type C = CanvasRenderingContext2D
export type Pose = Point & { direction:Facing, moving:boolean, phase?:number, age?:number }
export type Camera = Point & { scale:number }
const tau = 2 * Math.PI
const gold = '#ffe4a3', mint = '#7dfff5'
function glow(c:C,x:number,y:number,r:number,color:string) {
  const g = c.createRadialGradient(x,y,1,x,y,r)
  g.addColorStop(0,color); g.addColorStop(1, color.slice(0,7)+'00')
  c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2)
}
function oval(c:C,x:number,y:number,rx:number,ry:number,color:string,width=2) {
  c.lineWidth=width; c.strokeStyle=color
  c.beginPath(); c.ellipse(x,y,rx,ry,0,0,tau); c.stroke()
}
function sparkle(c:C,x:number,y:number,r:number,color:string) {
  c.fillStyle=color
  c.beginPath()
  c.moveTo(x,y-r*1.45); c.lineTo(x+r*.23,y-r*.22); c.lineTo(x+r,y)
  c.lineTo(x+r*.23,y+r*.22); c.lineTo(x,y+r*1.45)
  c.lineTo(x-r*.23,y+r*.22); c.lineTo(x-r,y); c.lineTo(x-r*.23,y-r*.22)
  c.fill()
}
function paw(c:C,x:number,y:number,angle:number) {
  c.save(); c.translate(x,y); c.rotate(angle)
  c.fillStyle='#49280aaf'; c.beginPath(); c.ellipse(0,2,11,10,0,0,tau); c.fill()
  c.fillStyle='#ffe395'; c.beginPath(); c.ellipse(0,3,6.3,5,0,0,tau); c.fill()
  for (let k=0;k<3;k++) { c.beginPath(); c.arc((k-1)*6,-5+(k===1?-2:0),2.6,0,tau); c.fill() }
  c.restore()
}
function crate(c:C,x:number,y:number,w:number,h:number) {
  c.save()
  c.translate(x,y)
  c.fillStyle='#120d23a1'; c.fillRect(-5,-4,w+14,h+10)
  c.fillStyle='#341b24'; c.fillRect(0,-24,w,h+24)
  c.fillStyle='#94502b'; c.fillRect(3,1,w-6,h-4)
  for(let j=6;j<h-6;j+=8) {
    c.fillStyle='#643021'; c.fillRect(4,j,w-8,3)
    c.fillStyle='#ba6c3b'; c.fillRect(4,j+3,w-8,1)
  }
  c.fillStyle='#d9944c'; c.fillRect(3,-21,w-6,20)
  for(let j=4;j<w-4;j+=10) { c.fillStyle='#8e4f2c'; c.fillRect(j,-21,2,20) }
  c.strokeStyle='#4c2421'; c.lineWidth=9
  c.beginPath(); c.moveTo(5,h-4); c.lineTo(w-5,2); c.stroke()
  c.lineWidth=5; c.strokeStyle='#d69146'; c.stroke()
  for(const i of [4,w-11]) {
    c.fillStyle='#513032'; c.fillRect(i,-23,8,h+23)
    c.fillStyle='#d39953'; c.fillRect(i+1,-23,4,h+21)
    for(const j of [0,h-10]) { c.fillStyle='#27313f'; c.fillRect(i-3,j,14,8); c.fillStyle=gold; c.fillRect(i+2,j+2,3,3) }
  }
  c.restore()
}
function portal(c:C,x:number,y:number,shade:string,ms:number,wide:boolean) {
  const pulse = (1+Math.sin(ms/440))/2
  c.save(); c.globalCompositeOperation='lighter'
  glow(c,x,y,wide ? 116:80,shade+'55')
  for (let i=0;i<3;i++) {
    c.globalAlpha=.8-.24*i
    oval(c,x,y,(wide?83:47)+8*i+pulse*5,12+4*i+pulse*3,shade, i===0?2.6:1.3)
  }
  for(let j=0;j<19;j++) {
    c.globalAlpha=.46+.39*Math.sin(j*13+ms/480)
    const f=((j*.337+ms*.00018)%1)
    sparkle(c,x+Math.cos(j*124.7+f*.67)*(wide?87:42),y-f*(wide?142:65),2.5+(j%4),shade)
  }
  c.restore()
}
function ticket(c:C,x:number,y:number,t:number) {
  c.save(); c.translate(x+Math.sin(t/400)*6,y+Math.sin(t/260)*3); c.rotate(-.25)
  glow(c,0,0,48,'#ffeb4caa')
  c.fillStyle='#4c2519'; c.fillRect(-23,-13,46,27)
  c.fillStyle='#fff2b0'; c.fillRect(-21,-11,42,22)
  c.fillStyle='#c45428'; c.fillRect(9,-11,2,22); c.fillRect(-15,-5,18,3); c.fillRect(-15,2,13,3)
  c.restore()
}
function bookshelf(c:C,x:number,shade:string,p:Point,ms:number) {
  const near = Math.max(0,1-distance(p,{x,y:358})/266)
  portal(c,x,358,shade,ms,true)
  // A breeze lifts loose sheets out of the book as the reader approaches.
  c.save()
  c.translate(x,310+Math.sin(ms*.0026)*4)
  glow(c,0,0,44+near*94,shade+(near>.38?'70':'38'))
  c.scale(.84+near*.75,.84+near*.75)
  for(const side of [-1,1]){
    c.save();c.scale(side,1)
    c.fillStyle='#352333';c.fillRect(0,-9,27,19)
    c.fillStyle=shade;c.fillRect(0,7,26,2)
    c.fillStyle=side>0?'#ffe8b6':'#fff8de'
    c.beginPath();c.moveTo(0,-7);c.quadraticCurveTo(11,-14,23,-12);c.lineTo(23,4)
    c.quadraticCurveTo(11,2,0,8);c.fill()
    c.fillStyle='#b77843'
    for(let i=0;i<3;i++) c.fillRect(5,-7+4*i,i===2?7:13,1)
    c.restore()
  }
  c.save()
  const turn=Math.cos(ms*.003)
  c.scale(turn,1);c.beginPath();c.moveTo(0,7);c.lineTo(0,-7)
  c.lineTo(21,-12-12*(1-Math.abs(turn)));c.lineTo(21,3-11*(1-Math.abs(turn)))
  c.fillStyle='#fff8d8';c.fill();c.restore()
  c.restore()
  if(!near)return
  for(let j=0;j<10;j++){
    const age=(ms*.00068+j*.1)%1
    c.save()
    c.globalAlpha=Math.sin(age*Math.PI)*near
    c.translate(x+(j%2?1:-1)*(18+89*age)+Math.sin(age*8)*7,308-age*142)
    c.rotate(age*6+j);c.fillStyle=shade;c.fillRect(-6,-8,12*Math.cos(age*9),16)
    c.restore()
  }
}

function rainRings(c:C,player:Pose,dog:Pose|undefined,ms:number) {
  c.save()
  for(let i=0;i<30;i++){
    const age=(ms*.0016+i*.37)%1
    const x=275+(i*199.17)%1000, y=389+(i*113.97)%245
    c.globalAlpha=(1-age)*.42
    oval(c,x,y,age*15+1,age*6+1,'#cdedff',1.3)
  }
  for(const p of [player,dog]){
    if(!p?.moving)continue
    const size=p===player?27:15
    const age=ms*.0048%1
    c.globalAlpha=(1-age)*.88
    oval(c,p.x,p.y-2,size*(.6+age),size*(.2+age*.35),'#b3edff',2)
    for(const side of [-1,1]){
      c.fillStyle='#b3edff'
      c.fillRect(p.x+side*size*age,p.y-Math.sin(age*Math.PI)*14,3,4)
    }
  }
  c.restore()
}
function floor(c:C,t:Trip,ms:number,player:Pose,spots:Spot[]) {
  const f = t.flags
  if (t.map === 'library') {
    hallLight(c,ms/1000)
    bookshelf(c,353,gold,player,ms); bookshelf(c,1192,mint,player,ms)
    moonShelf(c,player,ms/1000,f.bloom)
    if (f.sailed && spots.some(s=>s.id==='desk')) {
      ticket(c,177,410,0)
      for(let j=0;j<4;j++) oval(c,337+21*j,390+j*7,34-j*4,6,'#a2f5fdae')
    }
    if(f.found && spots.some(s=>s.id==='desk')) for(let i=0;i<8;i++) paw(c,1190-34*i,408+i*15+i%2*10,-2)
    c.globalAlpha=1
  } else {
    const x=t.map==='harbor'?737:769, y=t.map==='harbor'?939:949
    portal(c,x,y,mint,ms,false)
    if (t.map==='harbor') {
      if (spots.some(s=>s.id==='ticket')) ticket(c,424,298,ms)
      for(let i=0;i<34;i++) {
        const xx=515+(i*115.71)%435, yy=14+(i*32.78)%212
        c.globalAlpha=.4+.38*Math.cos(ms*.003+i*24)
        c.fillStyle='#a1fff6'; c.fillRect(xx+Math.sin(ms*.002+i)*5,yy,7+i%4*3,2)
      }
      c.globalAlpha=1
      if (f.sailed) glow(c,1188,118,98,'#ffdd7599')
    } else {
      if(!f.lit) {
        c.fillStyle='#35233c'; c.fillRect(1034,700,24,32)
        c.fillStyle='#725877'; c.fillRect(1037,703,18,24)
        c.fillStyle='#35233c'; c.fillRect(1044,701,3,29); c.fillRect(1035,716,21,2)
      } else {
        glow(c,1046,716,126,'#ffb628b0')
        for(let i=0;i<7;i++) paw(c,1010-i*39,617-i*18+i%2*11,-.98)
        for(let i=0;i<7;i++) paw(c,784+i%2*13,468-35*i,0)
      }
    }
  }
}

export function paint(c:C, background:HTMLImageElement, t:Trip, cam:Camera, player:Pose, dog:Pose,
  spots:Spot[], ms:number, path:Point[], first:boolean, calm:boolean,bird:Courier,dashing:boolean,reaction:string,still:number,signal:Signal,signAge:number) {
  c.save()
  c.imageSmoothingEnabled = true
  c.scale(cam.scale,cam.scale)
  c.translate(-cam.x,-cam.y)
  c.drawImage(background,0,0,1536,1024)
  c.imageSmoothingEnabled = t.map==='library'
  const tick = calm? 380 : ms
  floor(c,t,tick,player,spots)
  if(t.map==='alley'&&!calm)rainRings(c,player,t.flags.dog?dog:undefined,ms)
  bird.lamps(c,tick)
  if(!calm&&t.map==='library'){
    for(let i=0;i<19;i++){
      const age=(ms*.00021+i*.173)%1
      const x=768+(i%2?-1:1)*(75+age*208),y=159+age*110+Math.sin(ms*.001+i)*19
      c.globalAlpha=Math.sin(age*Math.PI)*.62
      sparkle(c,x,y,4+i%3,i%3?'#cdffff':gold)
    }
    c.globalAlpha=1
  }
  if (path.length) {
    c.save(); c.strokeStyle='#fff5bfab'; c.lineWidth=3; c.lineCap='round'; c.setLineDash([2,14])
    c.beginPath(); c.moveTo(player.x,player.y)
    for (const p of path) c.lineTo(p.x,p.y)
    c.stroke(); c.restore()
    const end=path.at(-1)!
    oval(c,end.x,end.y,19,8,gold)
  }
  const draws:{depth:number, run:()=>void}[]=[]
  if(t.map==='library'&&t.night.promised){
    draws.push({depth:614,run:()=>drawSign(c,334,614,tick/1000,signAge,t.night.binding==='loan')})
  }
  if (t.map==='harbor') {
    const prop=portObject(t.night)
    if(prop&&t.flags.sailed) {
      draws.push({depth:prop.y,run:()=>drawSignal(c,prop.type,prop.x,prop.y,signal,tick/1000,calm)})
      if(t.night.sent&&prop.type==='lamp'){
        glow(c,793,106,42,'#ffc658ae')
        sparkle(c,793,106,6+Math.sin(tick/330),'#fff5be')
      }
    }
    draws.push({depth:551,run:()=>{crate(c,581,504,67,47);crate(c,640,499,48,52);crate(c,614,463,51,39)}})
    draws.push({depth:671,run:()=>{crate(c,968,627,77,44);crate(c,976,586,48,45)}})
  } else if (t.map==='alley') {
    draws.push({depth:554,run:()=>{
      crate(c,658,506,63,48)
      for(let i=0;i<8;i++){c.fillStyle=i%2?'#db5121':'#fda533';c.fillRect(669+i*5,481-Math.sin(i*.5)*4,9,10)}
    }})
    if(t.flags.dog)draws.push({depth:dog.y,run:()=>drawPerson(c,'dog',dog.x,dog.y,dog.direction,dog.moving,tick,reaction==='dog'||reaction==='traveler'?'happy':!dog.moving&&tick%5200<2070?'sniff':'idle')})
  }
  for (const s of spots) {
    if(s.id==='keeper'){
      const d=distance(player,s)
      const dir=Math.abs(player.x-s.x)<35?0:player.x<s.x?-1:1
      draws.push({depth:s.y,run:()=>drawKeeper(c,s.x,s.y,tick/1000,d<228?dir:0,
        reaction==='keeper'&&t.flags.bloom?'gift':reaction==='home'||(d<196&&still<1870)||tick%12200<1780?'welcome':'read')})
    }else if(s.role) {
      const close=distance(player,s)<150
      const dir:Facing=close && Math.abs(player.x-s.x)>45 ? (player.x>s.x?'right':'left')
        : close && s.id==='mio' && player.y<s.y ? 'up' : 'down'
      draws.push({depth:s.y,run:()=>drawPerson(c,s.role!,s.x,s.y,dir,false,tick,reaction===s.id?'happy':s.role==='dog'?'sniff':
        (distance(player,s)<152 && still<1900 || (tick+s.x*17)%7600<1500)?'wave':'idle')})
    }
    if(['bench','stall','chest','desk'].includes(s.id)) {
      if (s.id==='bench' && t.flags.shell || s.id==='stall' && t.flags.petal || s.id==='chest' && t.flags.chest) continue
      const x = s.x, y = s.y - (s.id==='bench'?12:25)
      glow(c,x,y,26,'#ffdf9177')
      sparkle(c,x,y,6+Math.sin(tick/265)*2,gold)
    }
  }
  draws.push({depth:player.y,run:()=>{
    if(t.map!=='alley'){
      c.save();c.translate(player.x,player.y)
      c.fillStyle='#1d132e80';c.beginPath();c.ellipse(0,-1,32,10,0,0,tau);c.fill()
      const action=player.moving?dashing?'run':'walk':still<150&&!first?'brake':
        bird.aim||bird.goal?'hold':reaction==='home'||reaction==='keeper'?'happy':'idle'
      const shade=distance(bird.pos,{x:player.x,y:player.y-60})
      if(shade<195)glow(c,0,-46,87,'#fff8a92b')
      drawVisitor(c,{who:'player',dir:player.direction,action,time:(player.moving?ms:tick)/1000,
        age:action==='brake'?still/1000:(player.age??0),phase:player.phase??0})
      c.restore()
    }else{
      oval(c,player.x,player.y-3,29,10,'#ffe99abb',2)
      drawPerson(c,'player',player.x,player.y,player.direction,player.moving,player.moving?ms:tick,
        reaction&&!player.moving?'happy':dashing?'dash':'idle')
    }
    if(t.flags.seed&&!t.flags.bloom&&t.map==='library'){
      const x=player.x-51,y=player.y-73+Math.sin(tick/390)*4
      glow(c,x,y,52,'#ffdd6ba1')
      c.save();c.translate(x,y);c.rotate(-.21)
      c.fillStyle='#497455';c.fillRect(-10,-16,20,32)
      c.fillStyle='#ffe79e';c.fillRect(-8,-14,16,28)
      c.fillStyle='#ba3b31';c.fillRect(-3,11,6,10)
      for(let j=0;j<5;j++){
        c.rotate(tau/5);c.fillStyle='#e87869';c.beginPath();c.ellipse(0,-4,2.5,4,0,0,tau);c.fill()
      }
      sparkle(c,0,0,3,'#fffbce');c.restore()
    }
    if(t.flags.chest)for(let i=0;i<7;i++)sparkle(c,player.x+32*Math.sin(i*2+tick/580),player.y-(i*23+tick/25)%64,3,gold)
  }})
  draws.sort((a,b)=>a.depth-b.depth).forEach(d=>d.run())
  bird.draw(c,tick,calm)
  if (t.map==='alley'&&!calm) {
    c.lineWidth=1.35; c.strokeStyle='#bbe8ff55'; c.beginPath()
    for(let i=0;i<240;i++) {
      const x=(i*219.97-ms*.10%1536+1536)%1536, y=(i*163.1+ms*.55)%1024
      c.moveTo(x,y);c.lineTo(x-3,y+14)
    }
    c.stroke()
  }
  c.restore()
}
