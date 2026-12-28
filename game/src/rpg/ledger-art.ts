// Local space is 840 × 550. Each leaf is measured outwards from the fixed spine.
type C=CanvasRenderingContext2D
type Paint=string|CanvasGradient
type Point={x:number,y:number}
const {PI,cos,sin,abs}=Math
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
const smooth=(x:number)=>{const t=clamp(x);return t*t*(3-2*t)}
function grad(g:CanvasGradient,...inks:string[]){
  inks.forEach((v,i)=>g.addColorStop(i/(inks.length-1),v))
  return g
}
function path(c:C,d:string,fill:Paint='',edge:Paint='',w=1){
  const p=new Path2D(d)
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke(p)}
  return p
}
function oval(c:C,x:number,y:number,w:number,h:number,ink:Paint,a=0){
  c.beginPath();c.ellipse(x,y,w,h,a,0,PI*2);c.fillStyle=ink;c.fill()
}
function gleam(c:C,x:number,y:number,r:number,color:Paint){
  c.save();c.translate(x,y);c.scale(r,r)
  path(c,'M0 -1.25Q.07 -.09 1 0Q.07 .09 0 1.25Q-.07 .09 -1 0Q-.07 -.09 0 -1.25',color)
  c.restore()
}

function grain(c:C,seed:number,leather=false){
  let state=seed
  const noise=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)
  for(let i=0;i<155;i++){
    const x=noise()*400,y=noise()*550,r=2+noise()*24
    oval(c,x,y,r,r*.71,noise()>.4?'#743a1406':'#fffffd09')
  }
  c.lineWidth=.56
  for(const color of leather?['#84d4a738','#031b1d79']:['#97603e22','#ffffef6a']){
    c.beginPath()
    for(let i=0;i<6800;i++){
      const x=noise()*400,y=noise()*550,t=noise()*PI,r=leather?1+noise()*2:1+noise()**3*7
      c.moveTo(x,y);c.lineTo(x+cos(t)*r,y+sin(t)*r*.72)
    }
    c.strokeStyle=color;c.stroke()
  }
}
function compass(c:C,x:number,y:number,r:number,gold:Paint){
  c.save();c.translate(x,y);c.scale(r/100,r/100)
  for(const a of [71,78,92]){
    c.beginPath();c.arc(0,0,a,0,2*PI);c.strokeStyle=gold;c.lineWidth=a===78?3:1.6;c.stroke()
  }
  for(let j=0;j<32;j++){
    if(j)c.rotate(PI/16)
    c.fillStyle=gold;c.fillRect(-1,-90,2,j%4?4:10)
    if(j%4) continue
    c.save()
    if(j%8)c.scale(.58,.58)
    path(c,'M0 -112L12 -12L0 0L-12 -12Z','#1a5a53',gold,2)
    path(c,'M0 -108V0L-12 -12Z',gold)
    c.restore()
  }
  oval(c,0,0,19,19,gold);oval(c,0,0,15,15,'#144644')
  gleam(c,0,0,12,'#ffecad')
  c.restore()
}

function board(c:C){
  const leather=grad(c.createLinearGradient(0,0,398,406),'#18493f','#196257','#063f40','#0e4140','#062927')
  const gold=grad(c.createLinearGradient(0,10,170,500),'#eeae57','#fff0a4','#b47133','#ffe786','#c98435','#ffdb82')
  c.save()
  const shape=path(c,'M0 58Q132 8 385 42Q398 44 398 58L398 491Q398 508 380 505Q102 489 0 523Z',leather,'#171828',3)
  c.clip(shape);grain(c,111,true)
  path(c,'M10 66Q148 16 387 53L387 492Q133 476 9 508Z','',gold,2)
  path(c,'M17 72Q152 25 380 61V485Q136 470 17 500Z','','#b3904b',1)
  c.setLineDash([3,5])
  path(c,'M17 60Q147 16 393 48V499Q123 484 17 515Z','','#ffdb89c9',1.4)
  c.setLineDash([])
  c.fillStyle=grad(c.createLinearGradient(0,0,43,0),'#071a21','#276559','#082d2f','#12463e00');c.fillRect(0,34,44,493)
  compass(c,205,271,106,gold)
  for(const i of [-1,1]){
    gleam(c,205,271+154*i,5,gold)
    path(c,'M96 '+(271+154*i)+'h97m24 0h97','',gold,1.3)
  }
  for(const sign of [-1,1]){
    c.save();c.translate(397,sign===1?43:502);c.scale(-1,sign)
    const metal=grad(c.createLinearGradient(0,0,32,28),'#995622','#fff4b1','#c5843a','#ffdf8f','#ae5e29')
    path(c,'M-1 -3H82L74 6Q51 8 42 21Q21 21 18 44Q6 53 6 74L-2 83Z',metal,'#6c391d',2)
    path(c,'M6 6H44Q15 11 6 45Z','#76421e')
    gleam(c,14,14,6,'#ffe292')
    for(const [x,y] of [[5,61],[60,4],[23,23]] as const){
      oval(c,x,y,3.3,3.3,'#562e1e');oval(c,x-.4,y-.7,2.4,2.4,'#ffdf90');oval(c,x-1,y-1.4,1,1,'#fffcec')
    }
    c.restore()
  }
  c.restore()
}
const leaf='M0 60C68 13 176 29 251 36Q316 44 361 49Q369 49 369 59L375 461Q376 472 365 470C233 458 93 435 0 485Z'
function frond(c:C,x:number,y:number,a:number){
  c.save();c.translate(x,y);c.rotate(a)
  const metal=grad(c.createLinearGradient(0,0,68,0),'#9e6b33','#c18c3f','#ccab72')
  path(c,'M0 0Q7 -10 23 -10T74 -4','',metal,1.1)
  for(let j=0;j<6;j++){
    const u=11+j*8,v=-10+Math.pow(j-2,2)*.55
    oval(c,u,v+(j%2?2:-2),5-j*.32,1.8,metal,j%2?.64:-.72)
  }
  gleam(c,66,-4,3,metal);c.restore()
}
function paper(c:C,seed:number){
  c.save()
  const edge=path(c,leaf,grad(c.createLinearGradient(0,20,0,478),'#e7c587','#fff3ce','#f5e6be','#ffefc9','#e0b980'),'#866438',1.4)
  c.clip(edge)
  grain(c,seed)
  c.fillStyle=grad(c.createLinearGradient(0,0,79,0),'#63301989','#b18a4663','#b3833023','#ffeca000')
  c.fillRect(0,0,80,504)
  c.fillStyle=grad(c.createLinearGradient(350,0,378,0),'#d88a2800','#ad773038','#85582588')
  c.fillRect(350,0,30,504)
  c.strokeStyle='#9255322f';c.lineWidth=.95
  for(let y=104;y<=437;y+=30){
    c.beginPath();c.moveTo(45,y+3);c.bezierCurveTo(90,y-4,200,y-1,335,y+2);c.stroke()
  }
  path(c,'M29 69Q96 29 347 66L354 452Q118 427 31 457Z','','#ad773871',1.25)
  path(c,'M26 66Q93 23 351 63L358 456Q118 433 28 461Z','','#97642446',.83)
  for(const i of [1,-1]){
    c.save();c.translate(i>0?347:354,i>0?66:452);c.scale(-1,i)
    frond(c,0,0,.015);c.scale(1,-1);frond(c,0,0,-PI*.49)
    c.restore()
  }
  for(const y of [64,452])gleam(c,35,y,6,'#bc8642')
  for(const y of [113,234,337,417]){
    oval(c,6,y,3,4,'#703e23')
    path(c,'M0 '+(y-3)+'q6 -2 7 4','','#874819',3)
    path(c,'M0 '+(y-4)+'q5 -1 6 3','','#ffdb87',1.3)
  }
  c.restore()
}
function block(c:C){
  for(let j=8;j>0;j--){
    c.save();c.translate(j*.98,j*2.5)
    path(c,leaf,grad(c.createLinearGradient(0,0,370,0),'#724526','#c49050','#f5d795','#d4a365','#a56930'),'#946235',.72)
    c.restore()
  }
}

function cache(draw:(c:C)=>void){
  const sheet=document.createElement('canvas')
  sheet.width=800;sheet.height=1100
  const ctx=sheet.getContext('2d')!
  ctx.scale(2,2);ctx.lineJoin='round';ctx.lineCap='round'
  draw(ctx)
  return sheet
}
function materials(){
  return {cover:cache(board),stack:cache(block),front:cache(c=>paper(c,89)),back:cache(c=>paper(c,177))}
}
let stock:ReturnType<typeof materials>|undefined

// Integrate tangent angle along the arc so the leaf flexes at the binding before its tip follows.
function turn(c:C,phase:number,lx:number){
  const bend=sin(phase*PI),count=26,width=373/count
  const cursor=[{x:0,lift:0,normal:0}]
  let bendAt=count
  for(let j=1;j<=count;j++){
    const a=PI*phase+.71*bend*cos(PI*(j-.5)/count)
    const normal=cos(a),p=cursor[j-1]!
    if(j>1&&p.normal*normal<0)bendAt=j-1
    cursor.push({x:p.x+width*normal,lift:p.lift-.092*width*sin(a),normal})
  }
  // Split at a silhouette tangent. A fold can turn over without a vanishing or inverted page.
  const arc=(j:number,v:number)=>{
    const p=cursor[j]!,u=j/count
    const hollow=1-Math.pow(1-u,5)
    const y=60+425*v-(40+7*v)*hollow+(32+3*v)*u+p.lift
    return [p.x,y] as const
  }
  c.save()
  c.globalAlpha*=smooth(phase/.065)*smooth((1-phase)/.063)
  for(const [a,b] of [[0,bendAt],[bendAt,count]] as const){
    if(a===b)continue
    const left=cursor[a]!.x,right=cursor[b]!.x
    if(abs(right-left)<.5)continue
    const dark=phase<.5?lx<0:lx>0
    const shade=grad(c.createLinearGradient(left,0,right,0),'#ad784a',dark?'#e3bf83':'#f6d59a','#fff4cf','#ffe9ad',dark?'#cb9f60':'#e4c17e')
    const face=new Path2D()
    face.moveTo(...arc(a,0))
    for(let j=a+1;j<=b;j++)face.lineTo(...arc(j,0))
    for(let j=b;j>=a;j--)face.lineTo(...arc(j,1))
    face.closePath();c.fillStyle=shade;c.fill(face)
    c.strokeStyle='#91613c';c.lineWidth=1.35;c.stroke(face)
    c.strokeStyle='#99582130';c.lineWidth=.86;c.beginPath()
    for(let i=0;i<12;i++){
      const v=.14+i*.069
      c.moveTo(...arc(a,v))
      for(let j=a+1;j<=b;j++)c.lineTo(...arc(j,v))
    }
    c.stroke()
    c.beginPath();c.moveTo(...arc(b,0));c.lineTo(...arc(b,1))
    c.strokeStyle='#ffeebe';c.lineWidth=1.5;c.stroke()
  }
  c.restore()
}

function silk(c:C,time:number,t:number){
  const d=sin(PI*t),end=8+sin(time*1.7)*1.1+d*14
  const color=grad(c.createLinearGradient(-10,500,end+9,499),'#661629','#f54b37','#cf2930','#7c1226')
  path(c,'M-11 478Q-8 512 '+(end-9)+' 529l9 -10 11 8Q8 506 9 478Z',color,'#5b1c20',1.2)
  path(c,'M-7 482Q-4 509 '+(end-7)+' 522M6 484Q6 504 '+(end+6)+' 518','','#ff955e',1)
  gleam(c,end*.4,507,4,'#ffe699')
}
function illuminate(c:C,lx:number,ly:number,side:number,open:number){
  c.save();c.scale(side,1)
  c.clip(new Path2D(leaf))
  const dx=lx*side
  const d=Math.hypot(dx-198,ly-269)
  const intensity=clamp(1-d/795)
  c.globalAlpha*=intensity
  const light=grad(c.createRadialGradient(dx,ly,2,dx,ly,350),'#fffdd7ae','#fffccd70','#ffcf6300')
  c.fillStyle=light;c.fillRect(0,20,380,479)
  const g=c.createLinearGradient(0,0,90,0)
  g.addColorStop(0,'#5f361848');g.addColorStop(.72,'#ffe69700');g.addColorStop(1,'#ffffff00')
  c.globalAlpha*=open*clamp((100-dx)/240)
  c.fillStyle=g;c.fillRect(0,20,95,480)
  c.restore()
}

export function drawLedger(c:C,time:number,open:number,light:Point,reduced:boolean):void {
  const m=stock??=materials()
  const t=clamp(open),theta=PI*smooth(t/.73)
  const lx=light.x-420,ly=light.y
  const side=cos(theta),height=sin(theta)
  const stamp=(image:HTMLCanvasElement,sign:number)=>{
    c.save();c.scale(sign,1);c.drawImage(image,0,0,400,550);c.restore()
  }
  c.save();c.translate(420,0)
  c.lineCap='round';c.lineJoin='round'
  const dx=-lx*.019,dy=(267-ly)*.025
  const shades=grad(c.createRadialGradient(dx,dy+469,22,dx,dy+469,408),'#231320ba','#20121866','#22122200')
  oval(c,dx+198*(1-t),dy+456,204+209*t,77,shades)
  stamp(m.cover,1);stamp(m.stack,1);stamp(m.front,1)
  illuminate(c,lx,ly,1,t)
  if(t<.73&&side>0){
    c.save();c.clip(new Path2D(leaf))
    c.fillStyle=grad(c.createLinearGradient(0,0,393*side+40,0),'#33212bbc','#39232e72','#43232a00')
    c.fillRect(0,18,393*side+40,480);c.restore()
  }
  function flutter(){
    if(t>.21&&t<1){
      for(const start of [.21,.30,.38]){
        const phase=smooth((t-start)/.62)
        if(phase>0&&phase<1)turn(c,phase,lx)
      }
    }
  }
  if(side>=0)flutter()
  if(abs(side)>.001){
    c.save();c.transform(side,-height*.085,0,1,0,0)
    c.drawImage(m.cover,0,0,400,550)
    c.restore()
  }
  if(side<0){
    c.save();c.transform(side,-height*.085,0,1,0,0)
    c.drawImage(m.stack,0,0,400,550);c.drawImage(m.back,0,0,400,550);c.restore()
  }
  if(t>=.73)illuminate(c,lx,ly,-1,t)
  if(side<0)flutter()
  if(t>.65){
    c.save();c.globalAlpha*=smooth((t-.65)/.23)
    silk(c,reduced?0:time,t);c.restore()
  }
  if(t>.75){
    c.save()
    c.globalAlpha*=smooth((t-.75)/.25)
    for(const x of [-390,390])for(const y of [56,490]){
      const spec=clamp(1-Math.hypot(lx-x,ly-y)/410)
      gleam(c,x,y,1+spec*7,'#ffffbd')
    }
    c.restore()
  }
  c.restore()
}
