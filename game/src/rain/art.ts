import type * as Phaser from 'phaser'
import { drawVisitor } from './visitor.ts'
import { drawPuppy } from './puppy.ts'
import { along, clamp, length, bowl, traces, wick, lamp, type Point, type RainRun, type Effect } from './scene.ts'

type C=CanvasRenderingContext2D
const tau=Math.PI*2
const gold='#ffed9b', sun='#ffbb48', blue='#80eaff', white='#fff8e2'
const ink='#22132c'
const frac=(v:number)=>v-Math.floor(v)
const rand=(n:number)=>frac(Math.sin(n*81.27)*43316.18)
function light(c:C,x:number,y:number,r:number,color:string,intensity:number,ratio=1){
  if(intensity<=0||r<=0)return
  c.save();c.translate(x,y);c.scale(1,ratio)
  c.globalAlpha*=Math.min(1,intensity)
  const a=c.createRadialGradient(0,0,0,0,0,r)
  a.addColorStop(0,color);a.addColorStop(.34,color+'7c');a.addColorStop(.68,color+'26');a.addColorStop(1,color+'00')
  c.fillStyle=a;c.fillRect(-r,-r,r*2,r*2);c.restore()
}
function oval(c:C,x:number,y:number,w:number,h:number,color:string,line=0) {
  c.beginPath();c.ellipse(x,y,w,h,0,0,tau)
  if(line){c.strokeStyle=color;c.lineWidth=line;c.stroke()}else{c.fillStyle=color;c.fill()}
}
function shine(c:C,x:number,y:number,r:number,col:string){
  c.fillStyle=col;c.beginPath()
  c.moveTo(x,y-r*1.36);c.lineTo(x+.19*r,y-.22*r);c.lineTo(x+r,y)
  c.lineTo(x+r*.19,y+.22*r);c.lineTo(x,y+r*1.36)
  c.lineTo(x-r*.19,y+.22*r);c.lineTo(x-r,y);c.lineTo(x-.19*r,y-.22*r)
  c.fill()
}
function paw(c:C,p:Point,angle:number,size:number,color:string,shadow=true){
  c.save();c.translate(p.x,p.y);c.rotate(angle);c.scale(size,size)
  const pad=(offset:number,col:string)=>{
    oval(c,0,4+offset,6.2,5,col);oval(c,-4,6+offset,3.9,3.6,col);oval(c,4,6+offset,3.9,3.6,col)
    for(let i=0;i<4;i++)oval(c,(i-1.5)*5.5,-6+Math.abs(i-1.5)*3+offset,2.45,3.25,col)
  }
  if(shadow)pad(2,'#31172ac2')
  pad(0,color);c.restore()
}
function heart(c:C,x:number,y:number,s:number){
  c.save();c.translate(Math.round(x),Math.round(y));c.scale(s,s)
  const stamp=['  ##   ##  ',' #oo# #oo# ','#oWWo#oooo#','#oWooooooo#','#ooooooooo#',' #oooooob# ','  #oooob#  ','   #oob#   ','    #b#    ','     #     ']
  stamp.forEach((row,j)=>row.split('').forEach((ch,i)=>{
    if(ch===' ')return
    c.fillStyle=ch==='#'?'#5b193c':ch==='o'?'#ff557a':ch==='b'?'#dc234c':white
    c.fillRect(i-5,j-5,1,1)
  }))
  c.restore()
}
function folded(c:C,color:string,...points:number[]){
  c.fillStyle=color;c.beginPath();c.moveTo(points[0]!,points[1]!)
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i]!,points[i+1]!)
  c.closePath();c.fill()
}
function bird(c:C,g:RainRun,t:number){
  const b=g.bird, w=g.glow, angle=clamp(g.wing.y/930,-.35,.35)
  const side=Math.abs(g.wing.x)>60?Math.sign(g.wing.x):b.x>g.player.x?-1:1
  c.save();c.translate(b.x,b.y);c.scale(side,1);c.rotate(angle)
  const lift=Math.sin(t*(g.fly?22:10))
  light(c,0,0,53,w>.4?'#ffc850':'#60eeff',.56)
  const wing1=w>.4?'#e2932d':'#3cabc0',wing2=w>.4?'#ffd469':'#a5f6f0'
  folded(c,ink,-6,4,-40,10,-32,-1,-40,-10,6,-4)
  folded(c,wing1,-6,2,-36,8,-28,-1,-36,-7,6,-3)
  folded(c,wing2,-9,2,-28,-1,-36,-7,7,-2)
  folded(c,wing1,0,3,9+lift*4,-23+lift*12,16,-6)
  folded(c,ink,-24,-6,9,-9,18,-17,26,-9,34,-4,23,-2,6,13,-17,8)
  folded(c,white,-22,-4,10,-7,18,-14,23,-9,22,-3,5,10,-16,7)
  folded(c,wing2,-21,-4,6,10,1,3,18,-8,3,-4)
  folded(c,'#ff9746',23,-9,30,-5,23,-4)
  const h=-18+lift*26,x=-23-lift*9
  folded(c,'#563039',6,3,x-3,h,-13,6,-6,10)
  folded(c,white,4,2,x,h,-13,5,-5,8)
  folded(c,wing2,4,2,x,h,-8,2)
  oval(c,18,-8,2.4,2.4,ink);oval(c,18.4,-8.6,.9,.9,'#fff')
  oval(c,1,4,4,4,'#a92542');oval(c,1,3,3,3,'#ef6447');oval(c,0,2,1.3,1.3,gold)
  c.restore()
}
function lantern(c:C,x:number,y:number,t:number,red:boolean){
  c.save();c.translate(x,y);c.rotate(Math.sin(t*1.65+x)*.038+.02)
  const trim=red?'#de302a':'#ee9732'
  c.fillStyle=ink;c.fillRect(-16,-6,32,8);c.fillRect(-3,42,6,20)
  c.fillStyle='#ed9f36';c.fillRect(-13,-4,26,5);c.fillRect(-2,43,4,20)
  for(let i=-1;i<=1;i++){c.fillStyle=i===0?'#ffbb41':'#dd353b';c.fillRect(i*4-2,60,4,14-Math.abs(i)*2)}
  oval(c,0,23,26,26,ink);oval(c,0,23,24,24,trim);oval(c,0,23,19,23,red?'#ff5a22':'#ffd762')
  oval(c,-2,22,12,22,red?'#ff9c22':'#ffef8b')
  for(let i=0;i<5;i++){c.fillStyle='#8d272f88';const w=23-Math.abs(i-2)*3;c.fillRect(-w,i*9+5,w*2,1.5)}
  c.fillStyle=ink;c.fillRect(-16,44,32,7);c.fillStyle='#e89830';c.fillRect(-14,44,28,4)
  c.fillStyle='#fff7af';c.fillRect(-10,10,4,17);c.fillRect(-8,8,5,5)
  c.globalCompositeOperation='lighter';light(c,0,23,78,red?'#ff6226':'#ffb62a',.38+Math.sin(t*3+x)*.055)
  c.restore()
}
function streetlight(c:C,g:RainRun,t:number){
  c.save();c.translate(lamp.x,lamp.y)
  const brass='#e8b65f',edge='#412332'
  const path=(d:string,fill:string|CanvasGradient,stroke='',w=1.6)=>{
    const p=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.lineWidth=w;c.strokeStyle=stroke;c.stroke(p)}
  }
  const wood=c.createLinearGradient(-10,0,9,0)
  for(const [x,col] of [[0,'#69332a'],[.25,'#c3773e'],[.39,'#8e4933'],[1,'#472332']] as const)wood.addColorStop(x,col)
  path('M-24 -1Q-23 -8 -13 -13L-9 -22H9L13 -13Q23 -8 24 -1Q0 7 -24 -1',wood,edge,2)
  oval(c,0,-4,20,4,'#f9bc61',1.7)
  path('M-9 -16L-6 -66L-16 -73H16L6 -66L9 -16Z',wood,edge,2)
  for(const y of [-65,-59,-22,-16]){
    oval(c,0,y,10,2.6,edge);oval(c,0,y-1,10,1.6,brass)
  }
  path('M-29 -79L-19 -68H19L29 -79Z',wood,edge)
  path('M-26 -76H26M-19 -71H19','',brass,1.6)
  const silk=c.createRadialGradient(-3,-103,0,0,-101,35)
  silk.addColorStop(0,'#fffdd9');silk.addColorStop(.5,'#ffde80');silk.addColorStop(1,'#e66623')
  path('M-24 -132H24L26 -79H-26Z',silk,edge,2.4)
  path('M-24 -131H24M-25 -80H25M-16 -132L-16 -78M16 -132L16 -78','','#773427',2.5)
  path('M-25 -125H25M-25 -86H25M-24 -119L-18 -125M24 -119L18 -125M-24 -92L-18 -86M24 -92L18 -86','','#a34729',1.2)
  // Inked plum blossoms on paper, with a warm translucent core.
  path('M-15 -85Q-11 -98 3 -105L13 -116M-6 -99L-8 -110M3 -105L10 -104','','#ab5331',1.7)
  for(const [x,y] of [[-7,-108],[7,-109],[9,-103],[-4,-98]] as const){
    for(let j=0;j<5;j++)oval(c,x+Math.cos(j*1.26)*2,y+Math.sin(j*1.26)*2,1.6,1.6,'#d76239')
    oval(c,x,y,1.15,1.15,'#ffe885')
  }
  path('M-36 -139Q-25 -132 -6 -153H6Q25 -132 36 -139L30 -130Q0 -126 -30 -130Z','#19343d',edge,2.2)
  path('M-34 -138Q-20 -128 -6 -152H6Q20 -128 34 -138Q-1 -131 -34 -138','#497467')
  path('M-36 -139Q-33 -130 0 -131Q33 -130 36 -139M-4 -152Q-6 -141 -19 -136M4 -152Q6 -141 19 -136','',brass,1.5)
  oval(c,0,-153,10,3,edge);oval(c,0,-154,9,2,brass)
  path('M0 -167Q-11 -158 0 -154Q11 -158 0 -167','#e49b3c',edge)
  oval(c,-1,-161,1.7,1.7,'#fff7be')
  for(const side of [-1,1]){
    c.save();c.translate(side*31,-131);c.rotate(Math.sin(t*2.7+side)*.08-.06)
    path('M0 0V17','',edge,1.8)
    oval(c,0,9,3,4,'#b3382b');oval(c,0,13,3,1.4,brass)
    path('M0 14Q-5 21 -3 33L0 31L3 33Q5 21 0 14','#c33b2a','#7f2e2a',1)
    c.restore()
  }
  c.globalCompositeOperation='lighter'
  light(c,0,-102,86+Math.sin(t*2)*5,'#ffb32d',.25+.05*Math.sin(t*6))
  if(g.stage==='borrow')for(let i=0;i<15;i++){
    const a=frac(t*.35+i*.314)
    c.globalAlpha=Math.sin(a*Math.PI)
    shine(c,Math.sin(i*7+a)*37,-81-a*89,2+(i%4),gold)
  }
  c.restore()
}
function drawMao(c:C,atlas:HTMLImageElement,g:RainRun,t:number){
  const m=g.maomao
  const breath=Math.sin(t*2.3)
  const walking=m.action==='walk', blink=t%3.7
  let index=blink<1.34?0:blink<2.5?1:blink<2.61?2:3
  if(walking)index=4+Math.floor(m.phase/tau*8)%8
  else if(m.action==='kneel')index=m.age<.22?16:m.age<.91?17:16
  else if(m.action==='call')index=12+(m.age<.22?0:m.age<.44?1:m.age<.88?2:3)
  else if(g.stage==='together'&&g.age<3.1)index=g.age<2.7?14:15
  c.save()
  c.scale(m.dir==='left'?-1:1,1)
  const h=158
  const bob=walking?-Math.abs(Math.sin(m.phase))*3.1:breath*1.1
  c.drawImage(atlas,256*(index%8),Math.floor(index/8)*256,256,256,-h/2,-h*248/256+bob,h,h)
  c.restore()
}
function seed(c:C,p:Point,t:number,spin:number,scale:number){
  c.save();c.translate(p.x,p.y)
  const hop=3+Math.abs(Math.sin(t*4))*8
  light(c,0,2,52,'#ffb329',.64,.42)
  oval(c,0,4,17,5,'#61332988')
  c.translate(0,-hop-15);c.scale(scale,scale)
  light(c,0,0,53,'#ffbe25',.72)
  c.rotate(.21*Math.sin(spin))
  oval(c,0,0,16,16,'#98391f');oval(c,0,-1,15,15,'#fff3a6')
  const a=c.createRadialGradient(-4,-9,1,-2,-3,18)
  a.addColorStop(0,'#fff6c4');a.addColorStop(.56,'#ffcf43');a.addColorStop(1,'#f17917')
  c.fillStyle=a;c.beginPath();c.arc(0,-1,13.6,0,tau);c.fill()
  c.fillStyle='#55301d'
  for(const x of [-5,5])oval(c,x,0,1.4,2.9,'#673220')
  c.beginPath();c.arc(0,3,2.6,.26,Math.PI-.26)
  c.lineWidth=1.5;c.strokeStyle='#a54820';c.stroke()
  oval(c,-7,-8,3,1.8,'#fffce0')
  c.rotate(Math.sin(t*4.5)*.12)
  folded(c,'#3c854d',0,-14,-12,-17,-14,-25,-4,-23,0,-19,4,-26,12,-27,10,-20)
  folded(c,'#b3e36c',0,-15,-13,-24,-5,-22,0,-17,5,-24,12,-26)
  c.restore()
}
function tray(c:C,t:number,g:RainRun) {
  const {x,y}=bowl
  c.save();c.translate(x,y)
  light(c,0,0,101,'#56ffe6',.32+.08*Math.sin(t*4),.5)
  oval(c,0,9,55,18,'#1e2431a0')
  oval(c,0,-1,49,23,'#143d3e');oval(c,0,0,46,20,'#507c71')
  oval(c,0,-8,48,19,'#ffcf6f');oval(c,0,-9,44,16,'#c1ecd1')
  oval(c,0,-9,40,14,'#285952');oval(c,0,-7,37,11,'#4d9683')
  oval(c,0,-6,31,8,'#79c6a2')
  for(let i=-2;i<=2;i++)shine(c,i*13,13-Math.abs(i)*1.7,i===0?4:2,'#ffe5a0')
  if(g.stage==='lure'){
    for(let j=0;j<6;j++)shine(c,Math.cos(t+j*1.05)*51,Math.sin(t+j*1.05)*21-8,3+j%3,gold)
  }
  c.restore()
}
function threads(c:C,g:RainRun,t:number) {
  if(g.stage==='trace'||g.found){
    for(const [i,p] of traces.entries()){
      if(g.studied.has(i)&&i!==g.seedIndex){
        if(i===0){
          oval(c,p.x,p.y,9,9,'#133344');oval(c,p.x,p.y-1,8,8,'#e4f8ee')
          oval(c,p.x+2,p.y+1,6,5,'#6e99a2');oval(c,p.x-3,p.y-4,3,2,white)
        } else {
          for(let k=0;k<5;k++)oval(c,p.x+Math.cos(k*1.26)*9,p.y+Math.sin(k*1.26)*7,7,5,'#ffc0af')
          oval(c,p.x,p.y,4,4,gold)
        }
        continue
      }
      if(g.found)continue
      const z=i===g.seedIndex?1:0
      const pulse=.5+.5*Math.sin(t*3+i)
      const wobble=z*Math.sin(t*4)*4
      c.save()
      light(c,p.x,p.y,64,'#38fdf7',.56,.71)
      oval(c,p.x,p.y,35+pulse*8,21+pulse*5,'#affcf0ba',1.8)
      oval(c,p.x,p.y,29+pulse*4,17+pulse*2,'#e3fffa75',1.4)
      for(let j=0;j<5;j++)shine(c,p.x+35*Math.sin(j*72+t),p.y+21*Math.cos(j*72+t),2.6+j%3,'#defffb')
      shine(c,p.x+wobble,p.y,12+pulse*3,white)
      if(z&&pulse>.7)shine(c,p.x+8,p.y-12,6,gold)
      if(g.examining===i&&g.shine>0){
        c.beginPath();c.ellipse(p.x,p.y,41,25,0,-Math.PI/2,tau*g.shine-Math.PI/2)
        c.strokeStyle='#ffe590';c.lineWidth=4;c.stroke()
      }
      c.restore()
    }
  }
  if(g.found)tray(c,t,g)
}
const litWindows=[[174,111,106],[575,99,124],[953,111,137],[1343,228,141],[1461,134,110],[1412,831,104],[148,828,109]] as const
function weather(c:C,t:number,joy:number){
  c.save()
  c.globalCompositeOperation='lighter'
  for(const [x,y,r] of litWindows){
    light(c,x,y,r,'#ff841e',.23+Math.sin(x+t*3)*.045)
    light(c,x,y+238,r*.9,'#ff7412',.12+Math.sin(t*4+x)*.04,1.9)
  }
  for(let i=0;i<23;i++){
    const v=frac(t*.29+i*.38)
    c.globalAlpha=Math.sin(v*Math.PI)*.25
    light(c,1217+Math.sin(i*24+v*5)*(9+v*27)-v*25,244-v*92,13+v*25,'#ffdabb',.91)
  }
  c.globalAlpha=1
  light(c,774,81,146,'#ffcb55',.18+Math.sin(t*2)*.027)
  light(c,255,271,145,'#ffae4e',.17+Math.sin(t*2)*.015)
  for(let i=0;i<94;i++){
    const x=i<42?557+rand(i)*83:922+rand(i)*78
    const y=384+rand(130+i)*139
    c.globalAlpha=.13+Math.sin(t*4+i)*.12
    c.fillStyle=i%3?'#ffb65f':'#ffecb5';c.fillRect(x+Math.sin(t*3+i)*5,y,i%5*3+4,2)
  }
  c.restore()
  c.save()
  for(let i=0;i<114;i++){
    const age=frac(t*(.65+rand(i)*.85)+i*.213),vert=i%3===0
    const x=(vert?591:0)+rand(i*11+16)*(vert?370:1536)
    const y=391+rand(i*43+76)*(vert?615:288)
    const size=3+age*(9+rand(i)*13)
    c.globalAlpha=(1-age)*(.54-.35*joy)
    oval(c,x,y,size,size*.35,i%3?'#acdafa':'#ffce81',1.25)
    if(age<.17)oval(c,x,y-Math.sin(age*18)*5,1.8,2.5,white)
  }
  c.restore()
}
function puddles(c:C,t:number){
  for(const [x,y,rx,ry] of [[594,604,92,36],[927,641,105,38],[743,518,80,34],[432,537,87,31]] as const){
    c.save()
    light(c,x,y,rx*1.52,'#032c37',.4,ry/rx)
    c.beginPath()
    for(let i=0;i<86;i++){
      const a=tau*i/85,s=1+.1*Math.sin(a*6+y)+.07*Math.sin(a*11+x)
      c.lineTo(x+Math.cos(a)*rx*s,y+Math.sin(a)*ry*s)
    }
    c.closePath();c.fillStyle='#03263465';c.fill();c.clip()
    light(c,x-31,y,rx,'#57bfc4',.25,1.2)
    c.globalCompositeOperation='lighter'
    for(let i=0;i<45;i++){
      c.globalAlpha=.07+Math.sin(t*3+i)*.06
      c.fillStyle=i%5?'#92c6ff':gold
      c.fillRect(x+(rand(i)-.5)*rx*2+Math.sin(i+t*4)*5,y+(rand(i+41)-.5)*ry*2,i%7*5+4,1+i%2)
    }
    c.restore()
  }
}

function layer(scene:Phaser.Scene,key:string,w=1536,h=1024){
  const sheet=scene.textures.createCanvas('rain-'+key,w,h)!
  const c=sheet.getContext()
  const sprite=scene.add.image(0,0,sheet).setOrigin(0)
  return {sprite,c,clear(){c.clearRect(0,0,w,h)}}
}
type Sheet=ReturnType<typeof layer>
type Figure='dog'|'player'|'maomao'|'lamp'
type Pulse=Point & {age:number,id:Effect,power:number}
function reflect(c:C,image:HTMLCanvasElement,x:number,y:number,h:number,t:number){
  c.save()
  c.translate(x,y);c.scale(1,-.63)
  for(let j=0;j<h;j+=5) {
    c.globalAlpha=.32*(1-j/h)
    const wave=2*Math.sin(t*5+j*.18)+Math.sin(t*4+j*8)*2.2
    c.drawImage(image,0,187-j,240,5,wave-120,-j-5,240,5)
  }
  c.restore()
}
function actor(s:Sheet,f:Figure,g:RainRun,c:C,t:number,atlas:HTMLImageElement){
  const p=f==='lamp'?lamp:g[f]
  const top=f==='dog'?g.dogLeap:0
  const x=Math.round(p.x),y=Math.round(p.y-top)
  s.clear();s.sprite.setPosition(x-120,y-192).setDepth(p.y+(f==='dog'?1:0))
  const a=s.c
  a.save();a.translate(120,192)
  if(f==='lamp'){a.translate(-lamp.x,-lamp.y);streetlight(a,g,t)}
  else if(f==='dog')drawPuppy(a,{...g.dog,time:t})
  else if(f==='maomao') drawMao(a,atlas,g,t)
  else drawVisitor(a,{...g.player,who:'player',time:t})
  a.restore()
  const weight=clamp(1-length(g.bird,along(p,0,-41))/234,0,1)
  const warm=clamp(1-length(wick,p)/222,0,1)+g.joy*.4
  if(f!=='lamp'){
    a.save()
    a.globalCompositeOperation='source-atop'
    const side=g.bird.x>p.x?1:-1
    const hue=a.createLinearGradient(120+side*46,121,120-side*22,151)
    hue.addColorStop(0,g.warm?'#ffde76':'#a6f8ff');hue.addColorStop(1,'#ffdea200')
    a.globalAlpha=weight*.49;a.fillStyle=hue;a.fillRect(0,0,240,200)
    a.globalAlpha=warm*.19;a.fillStyle='#ffbf4e';a.fillRect(0,0,240,200)
    a.restore()
  }
  const small=f==='dog',h=small?68:f==='player'?109:161
  reflect(c,a.canvas,x,p.y+top*.27,h,t)
  oval(c,x,p.y,small?35:32,10,'#0d092d78')
  light(c,x,p.y,small?53:59,'#090627',.61,.29)
  if(f!=='lamp'&&weight>.05){
    c.save()
    c.translate(x,p.y);c.transform(1,0,(g.bird.x-p.x)*.004,-.33,0,0)
    c.globalAlpha=.28*weight;c.drawImage(a.canvas,-120,-192)
    c.globalCompositeOperation='source-atop'
    c.restore()
  }
}
function weatherFront(c:C,g:RainRun,t:number,low:boolean){
  const a=g.joy
  c.save()
  if(!low){
    const n=Math.floor(410-a*255)
    for(let i=0;i<n;i++){
      const v=rand(i+4),z=.6+v*.9,s=t*(510+v*318)
      const x=frac(rand(i+501)-s/1536*.19+Math.sin(t*.5+v)*.004)*1536
      const y=frac(rand(i+213)+s/1024)*1024
      if(y<342&&x>57&&x<1470)continue
      const under=(x-g.bird.x)**2+(y-g.bird.y)**2<20000
      const warm=(x-wick.x)**2+(y-wick.y)**2<22800||a>.3&&x>575&&x<1000&&y<545
      c.strokeStyle=under?g.warm?'#fff4ac':'#d0ffff':warm?'#ffcd82':'#b8ddff'
      c.globalAlpha=.085+v*.23+(under?.23:0)+(warm?.12:0)
      c.beginPath();c.lineWidth=z;c.moveTo(x,y);c.lineTo(x-3.6*z,y+18*z);c.stroke()
    }
  }
  for(let i=0;i<40;i++){
    const age=frac(t*(.069+rand(i)*.044)+i*.277),v=i*12
    const x=frac(rand(i-561)+age*.25)*1536+Math.sin(age*8+v)*33
    const y=age*1038
    c.save();c.translate(x,y);c.rotate(t*1.36+v)
    c.globalAlpha=Math.sin(age*Math.PI)*.88
    c.fillStyle=i%2?'#ff9dcf':'#ffecb1';c.fillRect(-4,-2,8,4)
    c.fillStyle='#ff668b';c.fillRect(-5,0,4,3);c.restore()
  }
  c.restore()
}
function drawPulse(c:C,p:Pulse){
  const u=p.age,x=p.x,y=p.y,id=p.id
  c.save();c.globalAlpha=clamp((1-u)*1.8,0,1)
  if(id==='heart'){
    heart(c,x+Math.sin(7*u)*6,y-44*u,Math.min(2.6,u*24))
  } else if(id==='voice'||id==='bark'){
    c.translate(x+(id==='voice'?0:6),y-(id==='voice'?104:74))
    for(let k=-1;k<2;k++){
      c.save();c.rotate(.58*k)
      c.fillStyle=gold;c.fillRect(-2,-22*u-14,4,11*(1-u));c.restore()
    }
  } else {
    const water=id==='step'||id==='paw'||id==='shake'
    const w=(id==='paw'?21:36)*p.power
    if(water||id==='touch'){
      oval(c,x,y,4+u*w,2+u*w*.45,id==='touch'?gold:'#a7ebffaf',1.8)
      if(id==='touch')shine(c,x,y,8-6*u,gold)
    }
    if(id!=='touch'){
      const n=id==='paw'?4:id==='step'?8:25
      for(let i=0;i<n;i++){
        const a=i*2.4,r=(water?id==='shake'?80:35:77)*Math.sin(u*1.7)*(.3+rand(i))
        const xx=x+r*Math.sin(a),yy=y+r*.36*Math.cos(a)-Math.sin(u*Math.PI)*(water?22:58)*rand(i+28)-(id==='shake'?42:0)
        if(water){c.fillStyle=i%2?blue:white;c.fillRect(xx,yy,2+i%3,2+i%4)}
        else shine(c,xx,yy,(1-u)*(i%4+3),i%2?gold:white)
      }
    }
  }
  c.restore()
}
function garland(c:C,t:number,p:Point){
  c.save();c.translate(0,122)
  // A real foreground plane along the courtyard threshold. Fade locally as the player passes under it.
  c.save()
  c.globalAlpha=1-clamp(1-length(p,{x:749,y:924})/246,0,.78)
  c.strokeStyle='#181529';c.lineWidth=5;c.beginPath()
  c.moveTo(372,682);c.quadraticCurveTo(749,861,1144,656);c.stroke()
  c.strokeStyle='#74404a';c.lineWidth=1.5;c.stroke()
  for(const u of [.06,.21,.36,.65,.79,.94]){
    const x=372*(1-u)**2+1498*u*(1-u)+1144*u*u
    const y=682*(1-u)**2+1722*u*(1-u)+656*u*u
    c.fillStyle='#161930';c.fillRect(x-2,y,4,19)
    lantern(c,x,y+17,t,u!==.36&&u!==.65)
  }
  c.restore();c.restore()
}

export class RainArt {
  private backdrop:Phaser.GameObjects.Image
  ground:Sheet
  front:Sheet
  figures:Record<Figure,Sheet>
  pulses:Pulse[]=[]
  feathers:Point[]=[]
  atlas:HTMLImageElement
  constructor(scene:Phaser.Scene,map:HTMLImageElement,atlas:HTMLImageElement){
    this.atlas=atlas
    scene.textures.addImage('courtyard',map)
    this.backdrop=scene.add.image(0,0,'courtyard').setOrigin(0).setDepth(-100)
    this.ground=layer(scene,'ground')
    this.front=layer(scene,'rain')
    this.front.sprite.setDepth(2000)
    this.figures={dog:layer(scene,'dog',240,208),player:layer(scene,'player',240,208),
      maomao:layer(scene,'maomao',240,208),lamp:layer(scene,'lamp',240,208)}
  }
  visible(on:boolean){
    this.backdrop.setVisible(on)
    for(const sheet of [this.ground,this.front,...Object.values(this.figures)])sheet.sprite.setVisible(on)
  }
  emit(id:Effect,p:Point,power=1) {
    this.pulses.push({id,x:p.x,y:p.y,power,age:0})
    if(this.pulses.length>64)this.pulses.shift()
  }
  paint(g:RainRun,dt:number,low:boolean){
    const t=low?1.86:g.time
    this.ground.clear();this.front.clear()
    const c=this.ground.c,f=this.front.c
    c.fillStyle='#09293425';c.fillRect(0,0,1536,1024)
    weather(c,t,g.joy);puddles(c,t)
    c.save();c.globalCompositeOperation='lighter'
    light(c,wick.x,wick.y+78,191,'#ff912d',.52,.85)
    light(c,g.maomao.x,421,182+130*g.joy,'#ffac34',.27+.36*g.joy,.79)
    const b=g.bird
    const color=g.warm?'#ffd150':'#52cdff'
    const r=g.fly?157:113
    light(c,b.x,b.y+27,r,color,g.fly?.76:.35,.88)
    light(c,b.x,b.y+55,59,color,.33,.37)
    for(let i=0;i<13;i++){
      const y=b.y+62+i*5
      c.globalAlpha=(1-i/13)*.45;c.fillStyle=color;c.fillRect(b.x+Math.sin(t*4+i)*12-13,y,18+Math.sin(i*7+t)*14,2)
    }
    c.restore()
    threads(c,g,t)
    if(g.path.length&&g.marker){
      c.save();c.strokeStyle='#ffe693aa';c.lineWidth=2.7;c.lineCap='round';c.setLineDash([1,16])
      c.beginPath();c.moveTo(g.player.x,g.player.y)
      for(const p of g.path)c.lineTo(p.x,p.y)
      c.stroke();c.restore()
      oval(c,g.marker.x,g.marker.y,16,7,gold,1.7)
    }
    if(g.stage==='meet'){
      light(c,g.dog.x,g.dog.y,99,'#ffb34d',.38,.48)
      oval(c,g.dog.x,g.dog.y,48+3*Math.sin(t*3),16,gold+'99',1.8)
    }
    for(const name of ['dog','player','lamp','maomao'] as const)actor(this.figures[name],name,g,c,t,this.atlas)
    if(g.petting||g.stage==='together')light(f,g.dog.x,g.dog.y-53,58,sun,.16)
    for(const p of this.pulses){
      p.age+=dt/(p.id==='step'?.47:p.id==='paw'?.34:p.id==='heart'?1.22:p.id==='gold'?1.25:.67)
      if(p.age<1)drawPulse(f,p)
    }
    this.pulses=this.pulses.filter(p=>p.age<1)
    if(!low&&Math.hypot(g.wing.x,g.wing.y)>119)this.feathers.push({...b})
    else this.feathers.shift()
    if(this.feathers.length>19)this.feathers.shift()
    f.save()
    this.feathers.forEach((p,i)=>{
      const k=(i+1)/this.feathers.length
      f.globalAlpha=k*.8;shine(f,p.x,p.y+9*(1-k),2+4*k,color)
    })
    f.restore()
    if(g.fly&&(g.aiming||g.beam)){
      oval(f,g.fly.x,g.fly.y,32,21,white+'bb',2)
      f.save();f.setLineDash([1,10]);f.strokeStyle=gold+'b5';f.lineWidth=2.35
      f.beginPath();f.moveTo(g.player.x,g.player.y-55)
      f.quadraticCurveTo((b.x+g.player.x)*.5,Math.min(b.y,g.player.y)-76,b.x,b.y);f.stroke();f.restore()
    }
    if(g.stage==='lure'||g.stage==='home'){
      const spot=g.stage==='home'?along(g.player,-42,-57):g.seed
      seed(f,spot,t,g.spin,g.stage==='home'?.78:1)
    }
    if(g.stage==='together'&&g.age<1.8){
      const a=Math.min(1,g.age*1.75)
      const b=along(g.maomao,0,-54)
      const p=along(g.player,-42,-57)
      f.save();f.globalAlpha=clamp((1.8-g.age)*2,0,1)
      seed(f,{x:p.x+(b.x-p.x)*a,y:p.y+(b.y-p.y)*a-44*Math.sin(Math.PI*a)},t,g.spin,.7)
      f.restore()
    }
    if(g.treating){
      const u=Math.min(1,(g.time-g.treatAt)/.66)
      const end=along(g.dog,27,-14)
      const x=g.maomao.x-23+(end.x-g.maomao.x+23)*u
      const y=g.maomao.y-58+(end.y-g.maomao.y+58)*u-42*Math.sin(u*Math.PI)
      f.save();f.translate(x,y);f.rotate(4.7*u)
      const s=clamp(1.85-(g.time-g.treatAt),0,1)
      f.scale(s,s)
      oval(f,0,0,11,12,'#703520');oval(f,0,0,9,10,'#fcb459')
      for(const d of [0,1,2,3,4,5])oval(f,Math.sin(d*1.05)*5,Math.cos(d*1.05)*6,1.4,1.4,'#ac5323')
      shine(f,0,0,3,white);f.restore()
    }
    bird(f,g,t)
    garland(f,t,g.player)
    weatherFront(f,g,t,low)
  }
}
