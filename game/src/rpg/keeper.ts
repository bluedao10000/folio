// 汐 · All measurements use the same foot pivot as the red-scarf visitor.
type Pigment = string | CanvasGradient
type Mood = 'read' | 'welcome' | 'gift'
const outlines = new Map<string,Path2D>()
const {sin,cos,PI} = Math
const ink='#28233c', lilac='#55486e', teal='#0c514e', cream='#ffefc8', gold='#f9bc54'
const skin='#ffdeb6', blush='#df8e78', cloud='#f9f8ff'

function palette(c:CanvasRenderingContext2D) {
  function path(d:string,fill:Pigment,edge:Pigment=ink,w=1.5){
    let p=outlines.get(d)
    if(!p){p=new Path2D(d);outlines.set(d,p)}
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke(p)}
  }
  const solid=(d:string,fill:Pigment)=>path(d,fill,'')
  const line=(d:string,col:Pigment,width=1)=>path(d,'',col,width)
  function oval(x:number,y:number,w:number,h:number,col:Pigment,edge?:Pigment,width=1,angle=0){
    c.beginPath();c.ellipse(x,y,w,h,angle,0,2*PI)
    c.fillStyle=col;c.fill()
    if(edge){c.lineWidth=width;c.strokeStyle=edge;c.stroke()}
  }
  function grad(y1:number,y2:number,...stops:string[]){
    const g=c.createLinearGradient(0,y1,0,y2)
    stops.forEach((v,i)=>g.addColorStop(i/(stops.length-1),v))
    return g
  }
  function layer(x:number,y:number,fn:()=>void,angle=0,sx=1,sy=1){
    c.save();c.translate(x,y);c.rotate(angle);c.scale(sx,sy);fn();c.restore()
  }
  function glint(x:number,y:number,r:number,tint=cream){
    layer(x,y,()=>solid('M0 -6Q.7 -.9 5 0Q.7 .9 0 6Q-.7 .9 -5 0Q-.7 -.9 0 -6Z',tint),0,r/5,r/5)
  }
  return {c,path,line,solid,oval,grad,layer,glint}
}
type Brush=ReturnType<typeof palette>

function hair(a:Brush,t:number) {
  const {path,line,solid,layer,grad}=a
  path('M-28 -119Q-35 -98 -29 -73Q-26 -44 -34 -40Q-26 -35 -20 -44Q-12 -35 3 -39Q22 -31 30 -46Q35 -65 31 -99L23 -124Z',
    grad(-116,-36,'#605779','#42385c','#8072a1'),ink,1.9)
  for(const s of [-1,1])layer(24*s,-102,()=>{
    path('M-5 -13Q10 -17 7 9Q4 24 10 36Q19 56 9 63L10 59Q6 69 -5 65Q4 60 -1 44Q-8 26 -4 11',
      grad(0,64,'#a39fc8','#736e9d','#cec3e4'),ink,1.5)
    solid('M2 6C-3 36 19 40 5 61Q9 48 3 40Q-6 25 2 6Z','#544e80')
    solid('M6 20Q9 34 12 39L9 37L10 42Q3 31 6 20Z','#cbcde3')
    line('M5 23Q14 51 9 57M-1 36Q7 51 2 61','#908ab6',1.2)
    line('M6 3Q4 20 8 28M12 42Q16 56 9 61',s===1?'#9fe1e7':'#ffe6bc',1.2)
    line('M5 10C4 30 26 45 12 54',lilac,.85)
  },sin(t*2+s*.4)*.061,s)
}

function gown(a:Brush,t:number,breath:number) {
  const {path,line,solid,layer,grad,oval,glint}=a
  for(const s of [-1,1])layer(8*s,-15,()=>{
    path('M-6 -14H5L6 6Q15 11 9 14Q3 16 -6 14L-7 10Z',grad(-12,14,'#202341','#4c3755','#1d223d'))
    solid('M-5 0L5 -1V2L-5 3Z',gold)
    line('M-5 10Q0 13 10 11','#986754',1.2)
    oval(6,8,2.6,1,'#a07178')
    glint(3,4,1.6)
  },0,s)
  layer(0,-56,()=>{
    path('M-15 -6C-15 10 -25 22 -30 35Q-29 41 -21 40Q-17 46 -10 43Q0 49 9 43Q17 46 22 41Q31 42 31 35Q23 16 14 -7Z',
      grad(-6,45,'#bfa185','#fff1c4','#cd8c59'),ink,1.7)
    path('M-15 -9Q-18 14 -32 33Q-11 48 31 35Q21 19 15 -9Z',
      grad(-6,40,'#18525e','#228784','#094057'),ink,1.55)
    for(const side of [-1,1])layer(0,0,()=>{
      solid('M12 5Q14 10 25 33Q21 34 16 35L11 15L14 31L6 35Z','#0f4255')
      solid('M14 4Q19 21 26 30Q23 32 21 30Q16 19 14 4Z','#42a493')
      line('M2 36Q17 35 29 32',gold,1.6)
      line('M14 10L9 31L5 34',gold,.9)
      glint(18,29,2.2)
      glint(14,26,1.3)
    },0,side)
    path('M-10 -4Q-9 13 -13 25L0 35L13 26Q9 10 9 -4Z',grad(-2,32,'#c69571','#fff3d6','#f1d19f'),'#5d3e48',1.1)
    line('M-7 5L-9 24L0 31L9 24L7 5','#c28649',1.1)
    solid('M0 12L3 20L0 26L-3 20Z','#186570')
    glint(0,20,1.75)
  },sin(t*1.95)*.03)
  layer(0,-86+breath,()=>{
    path('M-6 -6H6L8 5L16 10L14 31L-15 31L-15 10L-6 6Z',skin)
    path('M-10 4L-19 9L-14 30Q0 36 14 30L19 9L10 4L0 16Z',
      grad(6,32,'#39ae98','#0e515b','#12384e'))
    for(const side of [-1,1])layer(0,0,()=>{
      path('M0 14Q8 7 9 2L18 8L12 18L5 16L3 19L0 17Z',cream,'#643f41',1.1)
      line('M12 6L7 12L2 15','#c08f5f')
      path('M2 13L9 11L11 16L5 17L7 24L2 21Z','#bb4747','#532843',.9)
    },0,side)
    oval(0,15.5,3.3,4.2,gold,ink)
    oval(0,15.4,1.9,2.4,'#573562')
    oval(-.7,14.6,.8,.9,cream)
    path('M-16 25Q0 29 16 25V30Q0 35 -16 30Z','#6f3a38')
    line('M-14 26Q0 30 14 26',gold,1.4)
    path('M0 26L5 30L0 34L-5 30Z',gold,ink,1)
  })
}

function eyes(a:Brush,t:number,look:number,mood:Mood){
  const {oval,path,solid,line,layer,grad,glint}=a
  const reading=mood==='read', joy=mood==='gift'
  const blink=(t+.25)%4.65
  const close=blink<.14||blink>3.17&&blink<3.31||joy&&(t%2.8)>1.75
  for(const s of [-1,1])layer(s*10+look*1.5,3.9,()=>{
    oval(4.6,6,5.3,2.15,joy?'#ff81728c':'#ff8c775c')
    line('M3 5.3L2 7M5.5 5.5L4.5 7M8 5.7L7 7',blush,.85)
    line(joy?'M-4 -9Q-1 -13 4 -10':'M-5 -8Q-2 -10 4 -8','#804c57',1.15)
    if(close){
      line(joy?'M-4 1Q0 -4 5 0L7 -1':'M-4 -1Q0 3 5 0L6 -2',ink,1.65)
      return
    }
    const dx=look*s*(reading?.65:1)
    layer(0,0,()=>{
      oval(0,0,5.8,6.3,'#fffdf0')
      layer(dx,reading?1:.25,()=>{
        oval(0,0,4.65,6,grad(-6,6,'#190f31','#5e386c','#ae5373','#ffbb66'),ink,.8)
        oval(.15,-.65,2.15,3.8,'#2a1738')
        solid('M-3 3Q0 6 3 3Q2 6 0 5Q-2 6 -3 3','#ffdf9f')
        oval(-1.5*s,-2.8,1.7,1.8,cloud)
        oval(2.5*s,2,.95,1.1,cream)
        if(joy)glint(0,.5,1.9)
      })
      path('M-6 -2Q-2 -8 5 -6L8 -7Q7 -5 6 -4L8 -4L5 -1Q4 -5 2 -5Q-3 -6 -6 -2Z',ink,ink,.85)
      line('M2 6L5 4','#975252',.8)
    },0,1,reading?.76:1)
  },0,s)
  layer(look*2.65,14,()=>{
    if(joy||mood==='welcome'&&cos(t*4.5)>.04){
      path('M-3 -1Q0 .4 3 -1Q2 3 0 3Q-2 3 -3 -1Z','#863448','#8c443a',.8)
      oval(0,1.8,1.5,.86,'#ff8986')
    }else line('M-2.5 0Q0 2.25 2.5 -.2','#984c41',1.25)
  })
}

function head(a:Brush,t:number,look:number,mood:Mood) {
  const {path,line,solid,oval,grad,glint,layer}=a
  const locks=grad(-30,23,'#e0e1f5','#a4a7d3','#8d8dbd','#595279')
  path('M-28 13C-38 -7 -26 -28 -11 -29C3 -36 32 -27 31 -2Q32 19 24 22L-22 24Z',locks,ink,1.8)
  layer(look*1.5,0,()=>{
    path('M-23 -7Q-20 -19 0 -18Q21 -15 23 -6L22 6Q21 17 10 20Q0 25 -10 20Q-23 15 -23 3Z',
      grad(-13,23,'#be7265','#ffd6aa','#ffe7c9','#f9bd95'),ink,1.4)
    solid('M-21 -7Q-20 1 -15 4L-11 -4L-11 1L-5 -4L-2 0L2 -4L10 0L10 -4L17 4L21 0L21 -12Z','#ea9c77')
    eyes(a,t,look,mood)
  })
  for(const s of [-1,1])layer(s*22,4,()=>{
    path('M-1 -3C5 -9 6 3 2 4L-1 4',skin,'#6d3844',1.2)
    line('M.3 -1Q4 -3 2 1L.6 2','#bc6050')
    oval(1,5,1.7,1.7,gold,lilac,.8)
    layer(1,6,()=>{
      line('M0 0V6',gold)
      path('M0 5L2 8L0 11L-2 8Z','#6de4da',ink,.9)
    },.17*sin(t*3+s))
  },0,s)
  path('M-27 -9Q-26 -27 -9 -29Q14 -34 26 -17L27 -6Q22 -4 20 4Q18 -8 10 -9L14 -3Q4 -4 1 -11Q0 -5 -8 -1L-6 -6Q-10 -2 -16 -1L-13 -6Q-19 -4 -21 3Q-23 -10 -27 -9Z',
    locks,lilac,1.3)
  solid('M-28 -9C-27 -27 -5 -37 12 -28Q24 -24 27 -14L23 -13Q12 -22 -4 -17Q-17 -18 -28 -9Z',grad(-31,-11,'#f3edf7','#bdbfe4','#8a8fbe'))
  line('M-29 -8C-25 -28 -4 -37 13 -28Q24 -25 29 -12',ink,1.65)
  line('M-19 -23Q-12 -29 0 -29M5 -28Q13 -27 19 -22',cloud,1.45)
  solid('M-21 -13L-17 -19L-15 -18L-9 -21L-11 -18L-6 -20L-9 -14L-16 -12L-15 -14L-20 -10Z','#f5f3ff')
  solid('M4 -20L10 -19L9 -21L15 -18L16 -19L20 -15L17 -14L13 -16L14 -14L5 -16Z','#ecf0ff')
  line('M-7 -20Q-6 -9 -13 -5M2 -25Q-1 -8 -5 -6M4 -15Q5 -9 10 -6M12 -13Q18 -11 20 -5','#8582aa',1.2)
  line('M-6 -27Q-4 -32 1 -34Q7 -37 13 -34M-9 -27Q-12 -34 -20 -30',lilac,1.15)
  for(const s of [-1,1])layer(26*s+look*1.25,-11,()=>{
    layer(0,0,()=>{
      path('M-2 -6Q6 -3 5 13Q5 25 2 34Q-3 43 2 49Q-11 44 -7 32Q-8 37 -9 37Q-9 3 -5 0',grad(0,49,'#c2c5e9','#877fa9','#ded4ff'),lilac,1.25)
      solid('M-1 0Q4 11 -1 24L-3 19L-2 16L-4 18Q-4 11 -1 0Z','#ececff')
      line('M3 9Q4 17 1 28Q-1 34 -1 38M-5 31Q-8 43 -1 46','#84759e',1.15)
      line('M4 18Q4 24 1 31M-4 39Q-3 43 -1 44',s===1?'#c9ffff':cream,1.2)
    },sin(t*2.24+s)*.046)
  },0,s)
  layer(-24,-16,()=>{
    path('M0 -2Q-12 -10 -13 -3Q-14 1 -10 6L-1 2Q-9 8 -6 12L-2 9L1 1Q8 0 9 -7Q2 -9 0 -2Z',
      grad(-8,10,'#6de7c5','#207b7d',teal),ink,1.4)
    line('M-10 -2L-3 1L-10 3M2 0L6 -4','#62c7b1',1.1)
    path('M4 -8A8 8 0 1 0 7 6Q-7 6 4 -8Z',grad(-7,7,cream,'#ef9127','#fee57e'),'#6b3b38',1.1)
    glint(5,0,4,'#fff9aa')
    glint(-5,-4,1.7,cloud)
    layer(-4,6,()=>{
      line('M0 0V8',gold)
      glint(0,9,3.65,gold);glint(0,9,1.5,cream)
    },.14*sin(t*2.86))
  },-.23)
}

function volume(a:Brush,t:number,mood:Mood) {
  const {c,path,line,solid,grad,layer,glint,oval}=a
  for(const s of [-1,1])layer(0,0,()=>{
    path('M0 -7Q10 -13 23 -12L21 7Q10 6 0 12Z',grad(-11,14,'#328e8d','#143644'),ink,1.65)
    path('M0 -7Q8 -14 21 -14L19 -8Q10 -7 0 -3Z',cream,'#915634',.95)
    line('M2 -3Q9 -7 20 -7L19 5Q12 4 2 8Z',gold,1)
    line('M1 -7Q8 -11 18 -12','#c49765',.75)
    glint(11,0,3.2,gold);glint(11,0,1.2)
    oval(16,2,.78,.7,cream)
    oval(6,-1,.78,.7,cream)
  },0,s)
  path('M-2 -6Q0 -5 2 -6V11H-2Z',teal,ink,1)
  line('M-1 3V8',gold)
  solid('M-9 7L-7 7V16L-9 15L-11 17Z','#b02f42')
  if(mood!=='read')return
  const progress=Math.min(1,(t%3.4)/1.21)
  const roll=sin(progress*PI)
  if(roll<.02)return
  const x=21*cos(progress*PI),y=-13-9*roll
  c.beginPath();c.moveTo(0,-7)
  c.quadraticCurveTo(x*.27+3,y-3,x,y)
  c.lineTo(.9*x,y+5)
  c.quadraticCurveTo(x*.4,y+2,0,-4)
  c.fillStyle=grad(y,-3,'#fff8d9','#f5cc85');c.strokeStyle='#ae7650';c.lineWidth=.8
  c.fill();c.stroke()
}

function sleeves(a:Brush,t:number,mood:Mood) {
  const {path,line,solid,grad,layer,oval,glint}=a
  for(const s of [-1,1])layer(0,0,()=>{
    if(s===1&&mood==='welcome'){
      path('M14 -78Q18 -81 22 -76L32 -67L39 -74L45 -62Q37 -45 26 -49Q14 -56 14 -68Z',grad(-78,-48,cream,'#ebac7f','#ae6a5c'))
      layer(32,-61,()=>{
        path('M-6 4Q-12 -3 -8 -20H7L11 2Q7 10 -6 4Z',grad(-20,8,'#fff5d7','#deb285'),ink)
        solid('M-7 4L-9 -14L-4 -11L-4 -2L0 -5L-2 4Z','#c18467')
        line('M6 -12L8 0M7 3L5 4',cream,1.2)
        path('M-9 -21H8V-14L-7 -13Z',teal)
        line('M-8 -17H7',gold,1.45)
        layer(-1,-19,()=>{
          path('M-4 -1Q-10 -8 -8 -10Q-7 -11 -4 -8Q-6 -17 -3 -15L-2 -11Q-2 -19 1 -16L2 -12Q3 -18 5 -14V-9Q7 -13 8 -10Q8 -5 4 -1Z',skin,'#582d40',1.35)
          line('M-3 -8Q1 -7 -1 -4',blush,1.1)
        },sin(t*7.7)*.27)
      },.31+sin(t*7.7)*.16)
    }else{
      path('M12 -76Q18 -83 23 -76Q30 -59 23 -51L9 -44L6 -58L16 -63Z',grad(-80,-47,'#fff6df','#f5c097','#c57a63'),ink)
      solid('M24 -74Q21 -63 26 -60L21 -59L18 -63L20 -67Z','#e9a378')
      path('M11 -60L19 -62L23 -48L14 -45Z',teal,ink,1.1)
      line('M16 -60L19 -48',gold,1.3)
    }
  },0,s)
  const off=mood==='welcome'?-5:0
  layer(off,-56,()=>volume(a,t,mood),mood==='welcome'?-.17:sin(t*2)*.023,mood==='welcome'?.81:1,1)
  for(const s of [-1,1]){
    if(mood==='welcome'&&s===1)continue
    layer(off+(mood==='welcome'?14:18)*s,-53,()=>{
      path('M3 3Q5 0 3 -4Q1 -7 -2 -8Q-4 -8 -4 -6L-2 -4Q-8 -6 -7 -2Q-8 3 -3 4Z',skin,'#602d40',1.12)
      line('M-7 -1H-3M-6 1L-3 1',blush,1)
      oval(.4,-2,1.5,1.2,'#fff3b7')
    },s*.25,s)
  }
  if(mood==='gift'){
    layer(2,-70+sin(t*5)*1.65,()=>{
      const g=a.c.createRadialGradient(0,0,2,0,0,22)
      g.addColorStop(0,'#fff7a0de');g.addColorStop(1,'#ffcb4500')
      oval(0,0,22,22,g)
      solid('M0 -4Q-9 -5 -8 -10Q-3 -11 0 -6Q1 -13 6 -11Q6 -6 0 -4Z','#7ac86c')
      oval(0,0,6.8,7,grad(-6,6,'#fff5ac','#ffad19'),'#96532c',1)
      for(const j of [-1,1])oval(j*2,0,.8,1.2,'#774224')
      oval(-2,-3,2,1.2,cream)
      glint(-10,5,2+sin(t*7),cream);glint(8,-7,2+cos(t*7),cream)
    })
  }
}

export function drawKeeper(c:CanvasRenderingContext2D,x:number,y:number,time:number,look:-1|0|1,pose:Mood){
  const a=palette(c),sway=sin(time*2.38)*.91
  const smile=pose==='gift',raise=smile?Math.max(0,cos(time*4))**4*2.2:0
  c.save();c.translate(x,y);c.lineJoin='round';c.lineCap='round'
  a.oval(0,-1,31,9,'#170e2e45')
  a.oval(0,-1,19,6,'#180c2980')
  hair(a,time)
  gown(a,time,sway)
  const tilt=pose==='read'?.028*sin(time*1.6):smile?-.115:.058*sin(time*2.25)
  a.layer(look*1.55,-110+sway+(pose==='read'?2:0)-raise,()=>head(a,time,look,pose),tilt)
  a.layer(0,sway*.76-raise*.47,()=>sleeves(a,time,pose))
  c.restore()
}
