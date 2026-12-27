import type { ActorPose } from './cast.ts'

type Color = string | CanvasGradient
const paths = new Map<string,Path2D>()
const ink='#26192a', brown='#78352b', gold='#f8b447', cream='#fff2c8'
const skin='#ffdbb1', cheek='#f59475', dark='#18334a', coat='#1d686d', scarlet='#df2136'
const {sin,cos,PI,abs}=Math
const ease=(f:number)=>1-(1-Math.min(1,Math.max(0,f)))**3
const mix=(a:number,b:number,t:number)=>a+(b-a)*t

// A cel is made of reusable outlines. Animated strokes are never cached.
function art(c:CanvasRenderingContext2D) {
  function paint(p:Path2D,fill?:Color,stroke?:Color,w=1.4) {
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke(p)}
  }
  function shape(d:string,fill:Color,stroke:Color|undefined=ink,w=1.5) {
    let p=paths.get(d)
    if(!p){p=new Path2D(d);paths.set(d,p)}
    paint(p,fill,stroke,w)
  }
  const flat=(d:string,fill:Color)=>shape(d,fill,'')
  const line=(d:string,color:Color,w=1)=>shape(d,'',color,w)
  function oval(x:number,y:number,rx:number,ry:number,color:Color,edge?:Color,w=1.3,a=0) {
    const p=new Path2D()
    p.ellipse(x,y,rx,ry,a,0,2*PI);paint(p,color,edge,w)
  }
  function layer(x:number,y:number,draw:()=>void,angle=0,sx=1,sy=1) {
    c.save();c.translate(x,y);if(angle)c.rotate(angle);c.scale(sx,sy);draw();c.restore()
  }
  function grad(y:number,z:number,...colors:string[]){
    const g=c.createLinearGradient(0,y,0,z)
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col))
    return g
  }
  return {paint,shape,flat,line,oval,layer,grad}
}

type Studio=ReturnType<typeof art>
function lens({oval,line,flat,grad}:Studio) {
  oval(0,0,10.1,8.7,grad(-8,9,'#fff0a1','#d77f24','#913328','#f5b448'),ink,1.7)
  oval(.25,-.1,7.5,6.5,grad(-6,7,'#101936','#255277','#206f88','#6bdfdb'),'#73432d',1.3)
  flat('M-6 2 Q-5-6 4-5 L-3 3 Z','#83dae6a8')
  flat('M-2 4 L5-4 L6-3 L0 4Z','#c3f3f091')
  oval(-3,-3,2.3,1.15,'#f9ffff',undefined,1,-.4)
  oval(3,2,.85,.85,cream)
  line('M-8-3 Q-3-10 4-7',cream,1.15)
  line('M2 7 Q6 6 7 4','#ffce58',.9)
}
function face(a:Studio,pose:ActorPose,side:boolean,back:boolean) {
  const {shape,flat,line,oval,layer,grad}=a
  const {time:t,action,age}=pose
  const pet=action==='pet'||action==='kneel',happy=action==='happy'
  const wind=action==='run'?1:action==='walk'?.6:0
  const hair=grad(-27,23,'#d06b3b','#87372f','#422034')
  const hairlight=grad(-28,12,'#ffb85b','#ce6232','#84352f')
  shape('M-18 17 Q-25 15-29 8 L-25 8 Q-31 5-31-6 L-27-3 Q-27-24-8-25 C1-30 23-23 25-11 Q32-8 27 8 L25 5 Q26 14 16 19 L17 16 Q5 25-7 22 L-5 19 Q-13 24-22 20 L-17 19 Q-24 18-26 14Z',hair,ink,1.8)
  // Backlit flyaways and the slow counter-motion of the cowlick.
  layer(-6,-20,()=>{
    shape('M-3 2 Q-15-3-13-12 Q-8-6-1-7 Q6-16 15-13 Q8-10 8-2',hairlight)
    flat('M-4-3 Q-12-5-12-10 Q-8-6-2-6 L4-1Z','#ac4829')
    line('M0-5 Q5-11 11-12','#ffd790',1)
  },.11*sin(t*4.7)-wind*.2)
  shape('M-27-6 Q-31-11-29-19 Q-26-13-20-16 Q-23-20-19-25 Q-15-21-9-23 Q-7-21-1-23 Q10-28 18-22 L14-22 Q24-21 28-14 L24-15 Q31-7 27-3',hair)
  flat('M-22-16 Q-18-11-13-14 L-15-16 Q1-24 12-18 L9-21 Q14-22 21-17 Q11-27-2-22 L-12-22 Q-20-20-22-16',hairlight)
  flat('M-20-13 L-14-18 L-15-15 L-8-19 L-9-17 Q-6-19-2-18 L-9-13Z','#ffbd6757')
  line('M-26-8 Q-29-11-29-16 M-21-16 Q-18-20-13-20 M1-23 Q8-25 13-22','#ffc679',1.15)
  if(!back) {
    if(side) {
      shape('M-3-6 C-3-21 20-17 24-6 Q26 0 25 5 L27 8 L25 9 Q26 18 18 21 Q11 24 2 20 Q-5 18-10 10Z',grad(-13,22,'#d78865','#ffdfaf','#ffebcf'))
      flat('M-7 9 Q-2 16 2 17 Q10 22 18 21 Q12 25 3 20 Q-7 17-7 9','#db8464')
    } else {
      shape('M-21-5 C-21-22 21-22 22-5 L21 8 Q21 18 7 22 Q1 25-6 22 Q-19 19-21 9Z',grad(-14,24,'#cc764f','#ffdcaf','#ffebd3'))
      flat('M-20 9 Q-18 15-5 20 Q9 24 18 13 Q14 21 3 23 Q-15 22-20 9','#f7b48c')
    }
    const closed=happy||pet&&age>.22&&age%1.8<1.25||(t+.83)%4.15<.105
    for(const j of side?[1]:[-1,1]){
      layer(side?17:10*j,7,()=>{
        oval(side?-6:1,6.2,5.1,1.8,'#fa8c775d')
        line(side?'M-8 6l-1 1 M-5 6l-1 1':'M1 6l-1 1 M4 6l-1 1',cheek,1)
        line('M-5-8 Q-1-11 4-8','#63332a',1.15)
        if(closed) {
          line(happy||pet?'M-5 1 Q-1-4 4 0 L6-1':'M-5 0 Q0 2 6-1',ink,1.7)
        }else{
          oval(0,0,5.1,5.4,'#fff7e4')
          oval(.4,0,4.2,5.9,grad(-5,6,'#171127','#174559','#2e887d','#b3f0a5'),ink,.7)
          oval(.5,-.3,2,3.6,'#151c34')
          oval(-1.6,-2.7,1.75,1.65,'#fff')
          oval(2.5,2.1,.9,.9,'#faffe3')
          line('M-5-2 Q-2-7 4-4 L6-5 Q5-3 5-2',ink,1.85)
          line('M1 6 Q4 5 5 4','#9a5547',.75)
        }
      },0,side?.87:j,1)
    }
    layer(side?21:0,16,()=>{
      if(happy||action==='call'){
        shape('M-3-1 Q0 0 3-1 Q2 4 0 4 Q-2 4-3-1Z','#943439','#71342c',.9)
        oval(0,2,1.6,.95,'#ff9a90')
      }else line('M-2 0 Q0 2 2.7-.4','#9a4b42',1.15)
    })
    for(const j of side?[-1]:[-1,1])layer(side?-2:j*21,9,()=>{
      shape('M-1-4 C5-8 7 2 2 5 Q0 6-2 4',skin,'#6e332e',1.2)
      line('M0 1 Q3-2 3 2 M0 2L1 3','#c77658',.85)
      oval(1,5,1.6,1.6,gold,'#65342d',.6);oval(.6,4.4,.55,.55,cream)
    },0,j,1)
    const fringe=side?
      'M-12-10 Q-5 0-4 12 Q-1 9 0 5 L5 11 Q6 6 5 1 Q10 5 11-4 Q17 1 19-5 Q22-1 28 0 L23-13Z':
      'M-24-11 Q-25 2-18 11 L-16-3 Q-11 1-9-4 Q-8-1-4 1 L-3-5 Q3 0 0 5 Q8 1 8-4 L12 0 L13-4 Q20 1 19 10 Q25 3 24-11Z'
    shape(fringe,hair,'#45202a',1.3)
    line(side?'M-7-7 Q-1-2-2 5 M3-6 Q8-2 8 0 M13-6 L15-4':'M-19-6 Q-19-2-18 1 M-13-7 L-11-4 M1-6 Q4-1 3 1 M14-7 Q19-4 20 0','#d45f38',1.45)
    if(side){
      flat('M-24-9 Q-15-4-12-5 Q-10 1-16 4 L-16 1 Q-22 4-25-1Z',hairlight)
      line('M-18 11 Q-15 16-10 15 L-13 11','#713030',1.2)
      flat('M-23 0 Q-20 5-15 3 Q-20 8-25 5 L-24 9 Q-19 13-15 11 L-21 15 Q-27 10-26 2Z','#a1636555')
    }
  }else{
    flat('M-24-6 Q-6-18 18-9 Q20-3 26-2 Q23 6 18 10 L19 4 Q11 11 7 11 L10 8 Q4 13-1 12 L2 6 Q-10 13-14 10 L-12 6 Q-16 8-21 7Z',hairlight)
    line('M-21 5 Q-18 5-15 3 M-10 8 Q-4 6-3 3 M11 8 Q15 6 15 3','#ed8847',1.1)
  }
  line('M-24-9 Q-21-17-12-17 M-9-18Q-4-20-1-19','#ffcd817a',1.6)
  line('M-26 9 Q-23 15-17 15 M25 6L22 12','#d89dba65',.85)
  shape(back?'M-28-11 Q0-7 28-11 L28-4 Q0 0-28-4Z':'M-28-11 Q0-16 28-11 L28-4 Q0-8-28-4Z',grad(-12,-4,'#ce7739','#672d2e'))
  if(back||side)layer(back?0:-15,back?-6:-8,()=>{
    shape('M-5-4H5V4H-5Z',gold,ink,1)
    flat('M-3-2H3V2H-3Z',brown);line('M1-4V3',cream)
  })
  if(!back) {
    if(side) {layer(24,-9,()=>lens(a),.06,.43,1);layer(10,-10,()=>lens(a),-.09,.94,1)}
    else{
      line('M-6-10 Q0-13 6-10',ink,4);line('M-6-10 Q0-13 6-10',gold,2)
      for(const j of [-1,1])layer(11*j,-10,()=>lens(a),j*.12)
    }
    const shimmer=Math.max(0,cos(t*1.7))**16
    if(shimmer>.04) layer(side?14:15,-16,()=>{
      flat('M0-5 L1-1 L5 0 L1 1 L0 5 L-1 1 L-5 0 L-1-1Z','#fffeec')
    },t*.9,shimmer,shimmer)
  }
}

function backpack(a:Studio){
  const {shape,flat,line,oval,grad}=a
  shape('M-13-14 Q-17-9-16 11 Q-15 17 0 17 Q16 17 16 10 L15-11 Q12-17-13-14Z',grad(-14,16,'#642e29','#be632c','#79332b'))
  shape('M-13-11 Q-11-18 12-13 L13-3 Q7 4-13-3Z',grad(-12,0,'#f0a33c','#9b4325'))
  shape('M-10 4 Q-3 2 10 4 L10 13 Q-1 15-10 12Z','#b65826',brown,1.1)
  flat('M-10 4 Q0 2 10 4 Q7 8-10 6Z','#dc8640')
  line('M-8 4L5 4 M-12 10L-12 7',gold)
  shape('M-16-18 Q-20-17-17-10 Q0-7 16-10 Q19-11 17-18Z',grad(-19,-9,'#fff4c8','#d4914e'))
  oval(-16,-14,2.6,3.9,'#87462a',brown)
  oval(-16,-14,1.35,2.4,cream)
  for(const j of [-1,1]) {
    const dx=j*9
    a.layer(dx,0,()=>{
      shape('M-2-18H2L3 1L-2 0Z','#863629',brown,1)
      shape('M-2-5H3V-1H-2Z',gold,'#532932',.9)
      line('M-1-4H2',cream)
    })
  }
}

function ribbon(a:Studio,time:number,wind:number) {
  for(const i of [1,0]){
    const length=27+wind*25-i*10
    const trace=(progress:number,off:number)=>{
      const y=sin(progress*5.6-time*(3.8+wind*4)+i)*4.3
      return [-progress*length,off+progress*(15-25*wind+y*1.6+9*i)-sin(progress*PI)*4]
    }
    for(const j of [0,1,2]){
      const p=new Path2D()
      for (let k=0;k<=14;k++) {
        const [x,y]=trace(k/14,j===2?3:j)
        p.lineTo(x!,y!)
      }
      for(let k=14;k>=0;k--){
        const [x,y]=trace(k/14,j===0?10:j===1?7:5)
        p.lineTo(x!+(k===14?2:0),y!)
      }
      p.closePath();a.paint(p,j===0?'#8d1230':j===1?i?'#d81735':'#fe2f36':'#ff7751',j===0?ink:'',1.2)
    }
  }
}

// A tapered sleeve or trouser leg in local joint space.
function limb(a:Studio,x:number,y:number,u:number,v:number,shoulder:number,cuff:number,base:Color,edge:Color) {
  const span=Math.hypot(u-x,v-y)
  a.layer(x,y,()=>{
    const p=new Path2D()
    p.moveTo(-shoulder,0)
    p.bezierCurveTo(-shoulder,-shoulder*1.42,shoulder,-shoulder*1.42,shoulder,0)
    p.quadraticCurveTo(shoulder+1,span*.4,cuff,span)
    p.quadraticCurveTo(0,span+cuff,-cuff,span)
    p.closePath()
    a.paint(p,base,ink,1.4)
    const shade=new Path2D()
    shade.moveTo(-shoulder+.5,.3)
    shade.quadraticCurveTo(-shoulder+.5,-shoulder+1,2,-shoulder+1)
    shade.quadraticCurveTo(-shoulder*.5,0,-cuff*.5,span)
    shade.lineTo(-cuff+1,span);shade.closePath();a.paint(shade,edge)
  },Math.atan2(y-v,x-u)+PI/2)
}

// Draw continuous fabric over both joints, with the elbow fold moving as
// the hand raises. In particular the forearm should not read as armor.
function fabric(a:Studio,sx:number,sy:number,ex:number,ey:number,x:number,y:number,near:boolean) {
  const center=new Path2D()
  center.moveTo(sx,sy)
  center.lineTo(mix(sx,ex,.67),mix(sy,ey,.67))
  center.quadraticCurveTo(ex,ey,mix(ex,x,.27),mix(ey,y,.27))
  center.lineTo(x,y)
  a.paint(center,'',ink,14.8)
  a.paint(center,'',near?'#15394b':'#16273c',12.1)
  const mid=new Path2D()
  mid.moveTo(sx-.8,sy-.8)
  mid.lineTo(mix(sx,ex,.6)-.8,mix(sy,ey,.6)-.8)
  mid.quadraticCurveTo(ex-.8,ey-.8,mix(ex,x,.3)-.8,mix(ey,y,.3)-.8)
  mid.lineTo(x-.8,y-.8)
  a.paint(mid,'',near?coat:'#154257',10.2)
  const edge=new Path2D()
  edge.moveTo(sx-2.1,sy-2.3)
  edge.quadraticCurveTo(sx-3,sy+1,mix(sx,ex,.76)-2.65,mix(sy,ey,.76)-2.25)
  a.paint(edge,'',near?'#3cafa0':'#23747b',4)
  a.layer(sx,sy,()=>{
    a.line('M-4-1Q-3-5 1-4','#a3dfbf',.95)
    a.line('M-4 1Q0 4 4 0','#16384b',.85)
    a.line('M-4 2Q0 5 3 2','#56a899',.75)
  },Math.atan2(sy-ey,sx-ex)+PI/2)
  a.layer(ex,ey,()=>{
    const stretch=Math.hypot(x-ex,y-ey)
    const fold=new Path2D()
    fold.moveTo(-5,0)
    fold.lineTo(3,2)
    fold.quadraticCurveTo(-4,3,-2,stretch-2)
    fold.lineTo(-5,stretch-2)
    fold.closePath()
    a.paint(fold,near?'#328f89':'#28636b')
    a.line('M-4-1 Q-3 0 2 1 M3 4 L1 5','#12374c',1.1)
  },Math.atan2(ey-y,ex-x)+PI/2)
}

export function drawVisitor(c:CanvasRenderingContext2D,pose:ActorPose) {
  const a=art(c),{shape,flat,line,oval,layer,grad}=a
  const {time:t,age,dir,phase,action}=pose
  const side=dir==='left'||dir==='right',back=dir==='up'
  const run=action==='run',walk=action==='walk'||run
  const crouch=action==='pet'||action==='kneel',happy=action==='happy'
  const low=crouch?ease(age/.28):0,brake=action==='brake'?1-ease(age/.24):0
  const lift=action==='hold'?ease(age/.205):0,call=action==='call'?ease(age/.12):0
  const gait=walk?sin(phase):0
  const heave=walk?-abs(cos(phase))*(run?4.5:2):sin(t*2.7)*.7
  const jump=happy?-11*sin(Math.min(1,age/.36)*PI):0
  const wind=run?1:walk?.52:brake*.67
  const bodyY=-56+heave+jump+low*21+brake*5+(run?4:0)
  const bodyX=side?(run?5:walk?2:0)+low*6-brake*5:gait
  const hatX=side?low*7+wind*5:0
  const lean=side?.10*wind+.1*low-.16*brake:gait*.044
  const hemY=28-low*8
  c.save()
  c.scale(dir==='left'?-1:1,1)
  c.lineCap='round';c.lineJoin='round'

  function foot(j:number) {
    const q=((phase/PI+(j>0?1.5:.5))%2+2)%2
    const stance=run?.73:1
    const air=Math.max(0,(q-stance)/(2-stance))
    const stride=!walk?0:q<stance?1-2*q/stance:-cos(PI*air)
    const height=walk?sin(PI*air)*(run?13:6):0
    const fx=side?stride*(run?53:40)*stance*.5+(walk?0:j*(6.25+low*7)):j*(10+low*3)
    const fy=-9-height+jump+(side?0:stride*(back?-3.9:3.9))
    const hx=bodyX+(side?0:j*7),hy=bodyY+20-low*9
    const kneeX=mix(hx,fx,.5)+(side?height+low*(j===1?9:12):j*low*3)
    const kneeY=mix(hy,fy,.5)-height*.48-(side?9:4)*low
    const legColor=j<0&&side?'#292138':'#413044'
    limb(a,hx,hy,kneeX,kneeY,7,6.4,legColor,'#594360')
    limb(a,kneeX,kneeY,fx,fy,6,5.1,legColor,'#614457')
    layer(fx,fy,()=>{
      const boot=grad(-9,10,'#ac5d32','#823d2a','#522739')
      if(side) {
        shape('M-7-7 L6-8 L7 0 Q15 1 14 7 Q7 11-7 8 L-8 2Z',boot)
        flat('M-6 5 Q4 8 13 5 L13 7 Q6 10-7 8Z','#281f30')
        line('M5 1 Q11 2 12 4','#e5943e',1.1)
      } else {
        shape('M-6-9 L6-9 L7 3 Q10 10 0 10 Q-10 10-7 2Z',boot)
        flat('M-7 5 Q0 9 7 5 L6 8 Q0 11-6 8Z','#2c1e32')
        if(!back)line('M-4 2Q0 0 3 2','#ea9848',1.2)
      }
      shape('M-7-9 Q0-7 7-9 L7-5 Q0-3-7-5Z',gold,brown,1)
      line('M-6-8 Q-3-7 2-7',cream,.95)
      oval(-2,-2,2.5,1.3,gold,brown,.75)
    },side?sin(PI*air)*(q>1.55?-.12:.31):0)
  }
  foot(-1);foot(1)
  c.translate(bodyX,bodyY)
  function arm(j:number) {
    const far=side&&j<0,active=j>0
    const sx=side?(far?5:-3):j*14,sy=2
    const swing=side?-j*gait*(run?19:12):0
    let x=side?sx+swing+3:j*18
    let y=23-(side?abs(swing)*.45:j*gait*4)
    let ex=side?sx+swing*.55-2:j*18,ey=14
    let open=false
    if(side&&run){ey=15;ex-=4;y-=6}
    if((call&&active)||happy) {
      const amount=call||ease(age/.14)
      const w=sin(t*14)
      x=mix(x,j*(32+w*4),amount)
      y=mix(y,-17+w*1.9,amount)
      ex=mix(ex,(side?18:27)*j,amount)
      ey=mix(ey,4,amount)
      open=true
    } else if(lift) {
      x=mix(x,side?(far?39:31):j*(back?33:9),lift)
      y=mix(y,(side?-13:back?-18:-1)+sin(t*4)*1.3,lift)
      ex=mix(ex,side?(far?24:15):j*(back?26:21),lift)
      ey=mix(ey,7,lift)
      open=true
    } else if(crouch&&(!side||active)){
      x=mix(x,side?34+sin(age*6)*3:j*15,low)
      y=mix(y,(side?-7:3)+sin(age*8)*3,low)
      ex=mix(ex,side?14:j*23,low)
      ey=mix(ey,9,low)
      open=true
    }
    fabric(a,sx,sy,ex,ey,x,y,!far)
    layer(x,y,()=>{
      if(open){
        layer(0,3,()=>{
          if(lift) {
            shape('M-4-1 Q-9 1-7 4 L-4 9 Q-3 12-2 8 Q0 13 1 9 Q3 11 4 8 L3 2 Q9 6 7 2 Q6-1 3-2Z',skin,'#672f2a',1.1)
            line('M-3 3 L-2 7 M0 4 L1 8','#d89064',.85)
          } else {
            shape('M-4-2 Q-6 2-6 6 Q-5 9-3 7 Q-1 11 1 8 Q4 10 5 7 L4 3 Q8 3 7 1 Q6-1 4-2Z',skin,'#6b332c',1.15)
            flat('M-4 4 Q0 5 4 3 L4 7 Q1 9-3 7Z',cheek)
            line('M-4 1 Q-3 4-2 5',cream,1)
          }
        },crouch&&side?.63:0)
      }else {
        shape('M-5-1 L-6 5 Q-6 12 2 10 Q8 8 6 3 L4-2Z','#73322c')
        flat('M-5 1 L3 1 Q6 3 5 6 Q1 9-4 7Z','#bc6233')
        line('M-4 4L2 5','#dd8542',1.3)
        oval(4,4,2,2.5,'#d1753c',brown,1)
      }
      shape('M-7-4 Q0-1 7-4 L7 1 Q0 4-7 1Z','#8c422f',ink,1.2)
      line('M-6-2 Q0 0 6-2',gold,1.4)
      oval(-2,0,1.7,1.7,gold,brown,.6)
    },Math.atan2(ey-y,ex-x)+PI/2)
  }
  if(!back)layer(-9,-8,()=>ribbon(a,t,wind))
  if(side)arm(-1)
  if(side)layer(-15,9,()=>backpack(a),-.19,.69,1)
  // Storm cape over a teal waistcoat.
  layer(0,0,()=>{
    shape('M-14 0 Q-9-9 4-7 Q14-7 16 1 Q15 14 20 26 Q12 31 1 28 L0 24 L-2 29 Q-13 31-20 26 Q-15 17-14 0Z',grad(-4,29,'#176274','#278984','#165868'),ink,1.7)
    flat('M-8 3 Q-12 17-9 23 L-3 24 Q-7 12-2 4 L14 7 L14-2 L-13-3 L-13 14Z','#105365')
    flat('M3 9 Q6 15 10 18 L16 21 Q9 15 9 9Z','#3ea991')
    line('M-18 24 Q-10 28-3 26 M3 26 Q11 28 18 24','#76b9a4',1.4)
    if(!back) {
      layer(side?5:0,1,()=>{
        shape('M-6-2 L5 0 L0 10Z',cream,'#1c4851',1)
        line('M0 8V25',dark,1.1)
        line('M7 0L-13 18',ink,6.7)
        line('M7 0L-13 18','#a44926',4.8)
        line('M6 0L-13 17','#e69441',1.35)
        shape('M-4 5L-1 9L-4 12L-8 8Z',gold,brown,1)
        for(const y of [10,15,21])oval(2,y,1.25,1.3,gold,brown,.8)
      })
      shape('M-16 18 Q0 22 16 18 L16 22 Q0 26-16 22Z','#76352d',ink,1.25)
      shape('M-3 19H4V24H-3Z',gold,brown,1)
      flat('M-1 20H2V23H-1Z',brown)
      shape('M-17 15 L-7 15 Q-4 18-6 26 Q-10 29-19 26Z','#904129')
      shape('M-18 15L-6 15L-6 19 Q-10 22-18 20Z','#d67437',brown,1.2)
      oval(-12,20,1.8,1.8,gold,brown,.8)
    }
  },lean,side?.81:1,hemY/28)
  if(back)layer(0,10,()=>backpack(a),-.04*gait,1.05,1.09)
  if(back)layer(-7,-7,()=>ribbon(a,t,wind))
  shape('M-17-10 Q-1-14 15-10 Q20-5 16 0 Q3 6-8 3 Q-20 1-17-10Z',grad(-11,6,'#a40e30','#fb2931','#a4082a'))
  flat('M-15-7 Q-4 0 16-5 Q14 2-6 0Z','#ff5640')
  line('M-16-6 Q-10 0 0 1','#ff9a5a',1.4)
  oval(-13,-2,5,4,scarlet,'#711334',1)
  if(!back)layer(side?4:0,2,()=>{
    shape('M0-2L3 1L0 5L-3 1Z',gold,brown,1)
    oval(-.4,.5,1,1,cream)
  })
  if(back&&!side) {arm(-1);arm(1)}
  layer(hatX,-32+low*5+heave*.18+brake*2,()=>face(a,pose,side,back),
    lean+(side?low*.23-lift*.12:0)+sin(t*2.4)*.021)
  if(!back){
    if(!side)arm(-1)
    arm(1)
  }
  c.restore()
}
