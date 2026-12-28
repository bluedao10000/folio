// One local clock for the hinge, tide, hull, and release. Coordinates are in harbour map units.
const dt=1/120
const {sin,cos,PI}=Math, tau=2*PI
const limit=(x:number)=>Math.max(-1,Math.min(1,x))

export class Signal {
  private remainder=0
  private ticks=0
  private launch=-1
  private omega=0
  private heave=0
  private spin=0
  get age(){return this.launch<0 ? -1 : (this.ticks-this.launch)*dt}
  angle=0
  travel=0
  speed=0
  bob=0
  roll=0
  strike(direction:number){
    if(this.launch>=0)return
    this.launch=this.ticks
    this.omega+=2.1*(Math.sign(direction)||1)
    this.speed=32
    this.heave=29
    this.spin=-.64
  }
  update(seconds:number,wind:number){
    if(!(seconds>0)||!Number.isFinite(seconds))return
    this.remainder+=seconds
    const n=Math.floor((this.remainder+1e-10)/dt)
    this.remainder-=n*dt
    const force=Number.isFinite(wind)?limit(wind):0
    for(let i=0;i<n;i++){
      const t=++this.ticks*dt
      this.omega+=dt*(1.38*force-28*sin(this.angle)-1.85*this.omega)
      this.angle+=this.omega*dt
      // A short sheltered reach. Water drag brings the hull to rest in the eddy by the pier.
      if(this.launch>=0){
        this.speed+=dt*((3.1+.46*force)*(120-this.travel)-4.05*this.speed)
        this.travel+=this.speed*dt
      }
      const wave=3.18*t+.024*this.travel
      const water=2.2*sin(wave)+.83*sin(4.76*t-.012*this.travel)
      this.heave+=dt*(86*(water-this.bob)-8*this.heave)
      this.bob+=this.heave*dt
      const slope=.044*cos(wave)-.016*cos(4.76*t-.012*this.travel)
      this.spin+=dt*(50*(slope+.022*force-this.roll)-5*this.spin)
      this.roll+=this.spin*dt
    }
  }
}

type C=CanvasRenderingContext2D
type Color=string|CanvasGradient
const ink='#25172a', rim='#ffc96a', white='#fff8d7'
const shapes=new Map<string,Path2D>()
function path(c:C,d:string,fill:Color,stroke:Color=ink,width=1.7){
  let p=shapes.get(d)
  if(!p){p=new Path2D(d);shapes.set(d,p)}
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
}
function wash(c:C,x0:number,y0:number,x1:number,y1:number,...palette:string[]){
  const g=c.createLinearGradient(x0,y0,x1,y1)
  palette.forEach((tone,i)=>g.addColorStop(i/(palette.length-1),tone))
  return g
}
function brass(c:C,r:number){
  return wash(c,-r,0,r,0,'#824127','#f9a94a','#fff3a3','#dd8734','#9e4c25','#683022','#f2aa55')
}
function oval(c:C,x:number,y:number,rx:number,ry:number,fill:string,stroke='',width=1){
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,tau)
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
}
function gleam(c:C,x:number,y:number,size:number,tint:string){
  c.save();c.translate(x,y);c.scale(size,size)
  path(c,'M0 -1.4 Q0 0 .84 0 Q0 0 0 1.4 Q0 0 -.84 0 Q0 0 0 -1.4Z',tint,'')
  c.restore()
}
function glow(c:C,x:number,y:number,r:number,hue:string,alpha:number,sy=1){
  c.save();c.globalAlpha*=alpha;c.globalCompositeOperation='lighter'
  c.translate(x,y);c.scale(1,sy)
  const g=c.createRadialGradient(0,0,0,0,0,r)
  g.addColorStop(0,hue);g.addColorStop(.46,hue+'58');g.addColorStop(1,hue+'00')
  c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2)
  c.restore()
}

function lamp(c:C,tilt:number,t:number,age:number){
  const lit=age>=0, flash=lit?Math.exp(-age*2.9):0
  const x=47+56*sin(tilt), y=-139+56*cos(tilt)
  const flicker=.5+.3*sin(t*8.8)+.2*sin(t*13)
  oval(c,-4,1,23,7,'#190f28a9')
  if(lit){
    glow(c,x,2,113,'#ffa338',.46+.11*flicker,.31)
    glow(c,x,y,135,'#ff9737',.44+flash*.48)
    for(let i=0;i<6;i++){
      const z=i*5
      oval(c,x+sin(2*t+i)*7,-6+z,14+5*cos(i+t),1.2,'#ffea9c62')
    }
  }
  // Timber, mortise, cap, and curved hook. The chain and the cage share one pivot.
  const oak=wash(c,-8,0,8,0,'#6d392c','#bf7140','#905032','#47202b')
  const alloy=brass(c,13)
  path(c,'M-8 -7L-6 -137L0 -145L6 -138L8 -7Z',oak)
  path(c,'M-4 -17Q-1 -40 -3 -67 M3 -31Q-3 -77 0 -93 M-2 -111L-2 -134','','#603029',1.25)
  path(c,'M-5 -24L-4 -63M-4 -70L-4 -96','','#eda651',1.1)
  path(c,'M1 -107Q25 -105 30 -142 M1 -107Q16 -118 7 -124Q3 -126 4 -120','','#301d29',5)
  path(c,'M1 -108Q24 -106 29 -141 M1 -107Q16 -118 7 -124Q3 -126 4 -120','','#e59c48',1.65)
  path(c,'M1 -126C19 -153 49 -158 51 -140Q52 -131 44 -133L44 -138Q48 -137 46 -141C42 -150 19 -140 2 -119Z',
    wash(c,0,-149,0,-126,'#ffdf82','#9e4425','#faaf43','#74341f'))
  for(const [v,r] of [[-135,10],[-108,9],[-101,8],[-23,10],[-11,13],[-4,16]] as const){
    c.save();c.translate(0,v);c.scale(r/13,1)
    path(c,'M-13 -3Q0 -6 13 -3V3Q0 7 -13 3Z',alloy)
    path(c,'M-10 -1Q-4 0 4 -1','','#fff3ab',1.3)
    c.restore()
  }
  oval(c,0,-143,6,6,'#c87937',ink,1.6)
  oval(c,-1,-145,3,2,'#ffe9a2')
  c.save();c.translate(47,-139);c.rotate(-tilt)
  for(let i=0;i<4;i++){
    oval(c,0,i*5,3.4-i%2*1.85,4,'',ink,3.7)
    oval(c,0,i*5,3.4-i%2*1.85,4,'',rim,1.55)
  }
  c.translate(0,56)
  const metal=brass(c,23)
  const enamel=wash(c,-20,-16,12,-11,'#0f253a','#2fa2a3','#1b6878','#123c58','#0c243d')
  const glass=lit
    ?wash(c,0,-18,0,21,'#ff9221','#ffe888','#fffcbe','#ffb22e')
    :wash(c,0,-17,0,20,'#55677a','#87cecd','#fee3a7','#8b6471')
  path(c,'M-21 -15H21L17 17Q0 24 -17 17Z',glass,ink,2.5)
  path(c,'M-19 -13L-13 -10L-11 17L-16 15Z',lit?'#f88422':'#568598','')
  path(c,'M12 -11L19 -14L15 16L11 18Z',lit?'#e97716':'#67546a','')
  path(c,'M-10 -10L-5 -11L-6 5L-9 8ZM-9 9L-6 7L-7 14L-9 14Z','#ffffe49b','')
  path(c,'M-6 18L-4 12H4L6 18Z',alloy)
  path(c,'M0 12V7','','#622924',2.7)
  if(lit){
    c.save();c.translate(0,9);c.rotate(tilt+.14*sin(t*8));c.scale(1,.88+flicker*.22)
    path(c,'M0 1C-11 -2 1 -12 0 -21Q3 -18 4 -10L6 -13C11 -4 6 0 0 1','#ff8e1d','')
    path(c,'M0 1C-6 -2 1 -8 1 -16C3 -10 8 -1 0 1','#ffffe5','')
    c.restore()
  }
  for(const side of [-1,1]){
    c.save();c.scale(side,1)
    path(c,'M12 -14L10 19M20 -16L16 17','',ink,4.5)
    path(c,'M12 -14L10 19M20 -16L16 17','','#d6893f',2)
    path(c,'M11 -7L10 7','','#ffe6a1',1.1)
    c.restore()
  }
  path(c,'M-19 16Q0 22 19 16L21 21L15 25Q0 31 -15 25L-21 21Z',metal)
  path(c,'M-18 21Q0 26 18 21L14 25Q0 29 -14 25Z',enamel,ink,1)
  oval(c,0,28,4,3,'#fda94a',ink,1.5)
  path(c,'M-24 -16Q-8 -22 -7 -30H7Q10 -22 24 -16L20 -12Q0 -7 -20 -12Z',enamel,ink,2)
  path(c,'M-22 -15Q0 -10 22 -15L22 -11Q0 -6 -22 -11Z M-9 -33Q0 -38 9 -33L8 -28H-8Z',metal)
  path(c,'M-15 -18Q-6 -20 -4 -27M14 -18Q6 -21 4 -27','','#efb451',1.7)
  path(c,'M-8 -18L-4 -20L-1 -26L-2 -19Z','#91e9e2','')
  gleam(c,0,-20,4,rim)
  if(lit){
    glow(c,0,1,46,'#ffb329',.39+flicker*.18+flash*.33)
    gleam(c,-18,-13,3+flicker*2,white)
  }
  c.restore()
  if(lit)for(let i=0;i<11;i++){
    const u=(t*.43+i*.409)%1
    c.save();c.globalAlpha=sin(u*PI)
    gleam(c,x+(29+u*11)*cos(7*i+u),y+32-u*104,1.7+i%3,'#ffec9f')
    c.restore()
  }
}

function sail(c:C,t:number,released:boolean){
  const bone=wash(c,-12,-58,-2,-14,'#fffef2','#fff6c7','#ffc880')
  const fold=wash(c,-30,-35,7,-8,'#a0dedc','#589fab','#385c82')
  path(c,'M-42 -22L-28 -30L24 -31L48 -23L-2 -5Z',fold)
  path(c,'M-34 -23L-7 -54L-12 -19Z',bone)
  path(c,'M-34 -23L-7 -54L-21 -26Z','#c4f2e5','')
  path(c,'M-12 -20L-7 -54L-7 -21Z','#348492','')
  path(c,'M-6 -64V-13','','#513032',3.4)
  path(c,'M-6 -63V-13','',rim,1.35)
  c.save();c.translate(-6,-65);c.scale(1,1+.09*sin(5.7*t))
  path(c,'M0 0Q-11 -4 -16 1L-26 -1L-21 4L-26 8Q-18 11 -12 8Q-8 5 0 8Z','#c22b39')
  path(c,'M-1 2Q-7 -2 -15 3L-21 2Q-16 7 -11 4Q-7 3 -1 5Z','#ff9a48','')
  c.restore()
  path(c,'M-5 -59L34 -24L-3 -16Z',bone)
  path(c,'M-5 -59L34 -24L24 -26Z','#83c6c3','')
  path(c,'M-4 -54L-3 -17L24 -26Z','#fff7d7','')
  path(c,'M-4 -50L1 -21L-2 -18Z','#c38451','')
  path(c,'M0 -34L11 -37L19 -29L1 -25Z','#ffe6a2','')
  gleam(c,8,-33,4.3,'#cf652b')
  path(c,'M-45 -29L1 -16L48 -28L29 -3Q-1 1 -30 -3Z',bone,ink,2)
  path(c,'M-43 -27L0 -16L-15 -5L-29 -5Z',fold,'')
  path(c,'M-15 -5L0 -16L5 -7L34 -21L28 -5Z','#f3ac55','')
  path(c,'M-33 -8Q-3 -5 32 -9L28 -3Q-2 1 -29 -3Z','#226880',ink,1.3)
  path(c,'M-27 -5Q-2 -2 27 -5','',rim,1.3)
  oval(c,0,-13,6,5.7,'#a02c30','#76302b',1.5)
  oval(c,0,-14,4.8,4.1,'#ed4c3c')
  gleam(c,0,-14,3.5,'#ffe8a9')
  if(released){
    glow(c,0,-13,27,'#ffc158',.56)
    gleam(c,35,-24,4+sin(t*4),white)
  }
}

function boat(c:C,s:Signal,t:number,calm:boolean){
  const released=s.age>=0
  const x=calm?(released?120:0):s.travel
  const y=-(x/20)+(calm?0:s.bob)
  const roll=calm?0:s.roll
  const rush=calm?0:s.speed/88
  // Seat the brass cap on the existing painted bollard at (663, 235).
  c.save();c.translate(-19,31)
  path(c,'M-11 0L-10 12Q0 17 10 12L11 0Z',wash(c,-10,0,10,0,'#5d3137','#805043','#25172a'))
  oval(c,0,0,12,6,'#5b3436',ink,2)
  oval(c,-1,-1,8,3.3,'#b67448','#e1a05e',1.2)
  path(c,'M-10 6Q0 11 10 6M-10 9Q0 14 10 9','','#f7c181',2)
  c.restore()
  c.save();c.translate(x,y)
  if(released)glow(c,-16,3,92,'#78fdfc',.42,.31)
  for(let j=0;j<3;j++){
    const u=(t*.84+j/3)%1
    c.save();c.globalAlpha=(1-u)*.67
    oval(c,-7-rush*u*55,1+u*3,33+31*u,5+9*u,'','#adfff5',1.75)
    c.restore()
  }
  if(released){
    for(let i=0;i<15;i++){
      const u=(t*1.21+i*.507)%1
      c.save();c.globalAlpha=(1-u)*rush
      oval(c,-30-u*87,2+sin(i*7)*u*15,3.2-u*2,1.4,'#cffdf1')
      c.restore()
    }
  }
  oval(c,1,1,33,4.9,'#071933b3')
  for(let j=0;j<8;j++){
    c.save()
    c.translate(3*sin(t*3+j),5+j*3.2);c.rotate(roll*.37)
    c.globalAlpha=(8-j)*.065
    oval(c,0,0,27-j*2.8,1.1,j%2?white:'#7cfff8')
    c.restore()
  }
  c.rotate(roll)
  sail(c,t,released)
  path(c,'M-31 -2Q-8 2 5 -1M13 -1L30 -3M-41 2H-33','','#d0fff6',1.6)
  c.restore()
  if(!released){
    c.beginPath();c.moveTo(-26,38);c.quadraticCurveTo(-43,24,-32,y-11-32*roll)
    c.strokeStyle=ink;c.lineWidth=3;c.stroke()
    c.strokeStyle='#fad18c';c.lineWidth=1.4;c.stroke()
  }
}

// Origin is the lamp post's foot or the moored hull's waterline. Time is in seconds.
export function drawSignal(c:C,type:'lamp'|'boat',x:number,y:number,sim:Signal,time:number,calm:boolean){
  c.save();c.translate(x,y);c.lineJoin='round';c.lineCap='round'
  const t=calm?0:time
  if(type==='lamp')lamp(c,calm?0:sim.angle,t,calm?(sim.age<0?-1:10):sim.age)
  else boat(c,sim,t,calm)
  c.restore()
}
