// Hand-inked puppy. Feet, tail, eartips, muzzle and bell each have an independent pivot.
import type { DogPose } from './dog.ts'
type C=CanvasRenderingContext2D
const {sin,cos,PI}=Math
const outline='#362236', cinnamon='#954730', amber='#c96a31', apricot='#ea984a'
const honey='#ffcb75', cream='#fff6e6', milk='#fffef6', toast='#e9c4a4', dusk='#b57e71'
const ink='#271828'
const lines=new Map<string,Path2D>()
function contour(c:C,d:string,color:string,edge='',width=1.65){
  let path=lines.get(d)
  if(!path){path=new Path2D(d);lines.set(d,path)}
  if(color){c.fillStyle=color;c.fill(path)}
  if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke(path)}
}
function oval(c:C,x:number,y:number,a:number,b:number,color:string,angle=0) {
  c.beginPath();c.ellipse(x,y,a,b,angle,0,2*PI);c.fillStyle=color;c.fill()
}
function tag(c:C,x:number,y:number,wag:number) {
  c.save();c.translate(x,y);c.rotate(wag)
  contour(c,'M-2 0Q-2 -4 0 -4Q2 -4 2 0L1 3H-1Z','#f7b734',outline,1.1)
  oval(c,0,3,4.6,4.5,outline)
  oval(c,0,3,3.65,3.6,'#d77b27')
  oval(c,-.3,2.3,3.25,2.8,'#ffcb46')
  oval(c,-1.1,1.6,1.65,1.1,'#fff9b2',-.45)
  contour(c,'M-3.8 3.2Q0 4.7 3.7 3.1M0 4.2V6.6','',cinnamon,.9)
  oval(c,0,5.4,.84,.9,outline)
  c.restore()
}
function ear(c:C,x:number,y:number,side:number,turn:number,back:boolean) {
  c.save();c.translate(x,y);c.scale(side,.9);c.rotate(turn)
  contour(c,'M-7 3C-7 -3 -1 -15 6 -19C11 -22 12 -16 12 -11Q13 1 8 8Z',amber,outline,1.65)
  contour(c,'M-5 2Q-4 -8 7 -18Q12 -20 10 -7C8 -14 5 -10 1 1Z',honey)
  if(back) {
    contour(c,'M-4 0Q2 -9 8 -15L6 -9L9 -11Q11 -3 7 4Z',apricot)
    contour(c,'M2 3L8 -4L6 0L10 -2L7 6Z',cinnamon)
  } else {
    contour(c,'M-3 1Q1 -10 7 -14C10 -13 9 -2 7 4Z','#873c3b')
    contour(c,'M0 0Q4 -10 7 -12Q10 -7 6 3Z','#f3947f')
    contour(c,'M0 1L2 -5L3 -1L7 -6L6 -2L9 -3L7 4Z',cream)
    contour(c,'M-4 0Q-1 -10 6 -15','',milk,.9)
  }
  c.restore()
}
function eye(c:C,x:number,y:number,scale:number,closed:boolean,blink:boolean,look:number){
  c.save();c.translate(x,y);c.scale(scale,1)
  if(closed) {
    contour(c,'M-4 1.5Q-.3 -3.9 4.1 1.6Q.1 -.9 -4 1.5Z',ink,ink,1.05)
  } else if(blink)contour(c,'M-4 .5Q-.5 3.2 3.7 .2','',ink,1.85)
  else {
    oval(c,0,0,4.25,5.42,ink)
    oval(c,look,.25,3.47,4.68,'#682c29')
    oval(c,look,1.45,3.12,3.13,'#b1652c')
    oval(c,look,-1.1,2.87,3.9,'#201322')
    contour(c,'M-3.9 -.8C-4 -7.5 4.2 -7.8 4.1 -.5Q1.8 -5.9 -3.9 -.8Z',ink,ink,.61)
    oval(c,-1.3,-2.61,1.65,1.69,milk)
    oval(c,1.6,1.6,.86,1,'#fff8df')
    oval(c,-1.1,3.5,1.32,.62,'#ffce68',.19)
  }
  c.restore()
}
function nose(c:C,x:number,y:number,side:boolean,open:boolean,lick:number) {
  c.save();c.translate(x,y)
  if(side){
    contour(c,'M-.7 1.2C-.2 5.6 -7.7 6 -9 3.5','',outline,1.48)
    if(open){
      contour(c,'M-8 4.6Q-5.4 12.3 -2.4 4Z','#a8384a',outline,1.16)
      contour(c,'M-6.8 5.9Q-3.8 5.1 -3.8 6.2Q-2 11 -4 11.6Q-7.3 12.7 -6.8 5.9Z','#ff8088','#953744',.75)
      contour(c,'M-5.4 6.8L-5 9','', '#d54858',.69)
    }
  }else{
    if(open){
      contour(c,'M-4.8 4Q0 17.1 4.8 4L0 2.7Z','#762338',outline,1.3)
      contour(c,'M-3.4 6.6Q0 4.6 3.4 6.6C3.6 12.6 -3.8 12.6 -3.4 6.6Z','#ff8592','#ae3549',.77)
      contour(c,'M0 6V8.1','','#ce4a58',.86)
    }
    contour(c,'M-6 3.6Q-2.8 6.2 0 2Q2.8 6.2 6 3.3M0 1L0 2','',outline,1.23)
  }
  contour(c,'M-3.6 -1C-3.7 -3.3 3.5 -3.1 3.7 -1.1Q3.9 1.1 .3 2.6Q-3.7 1 -3.6 -1Z',ink,ink,.8)
  oval(c,-1.3,-1.1,1.27,.71,'#bababd',-.2)
  if(lick>0){
    c.translate(-4,5);c.rotate(-lick*2.9)
    contour(c,'M-1 0C-1 3 2 7 4 6Q6 5 4 3L1 0Z','#ff97a1','#aa4151',.8)
  }
  c.restore()
}
const frontD='M-20 -3Q-18 -18 0 -17Q18 -18 20 -2L23 3L20 3Q23 10 19 10L20 12L16 12C10 20 -12 19 -16 12L-21 12L-19 9Q-23 10 -21 3L-23 3Z'
const profileD='M-19 -5Q-16 -17 -2 -17C8 -17 15 -13 17 -4C18 -.6 23 -.3 24 2C25 7 20 13 13 15Q3 19 -12 14L-18 14L-16 11L-22 9L-20 7L-23 4L-20 2Z'
function face(c:C,pose:DogPose,profile:boolean,back:boolean,flutter:number) {
  const {action,time,age}=pose
  const kind=action==='nuzzle'||action==='happy'||action==='shake'
  const curious=action==='sit'||action==='play'
  const blink=(time+.57)%3.2<.1
  const prick=.11*sin(8*time)+(time%2.4<.17?.28*sin(18*time):0)
  const tilt=action==='run'?.55:kind?.28:0
  const low=action==='sniff'
  const open=action==='run'||action==='happy'||curious
  const lick=action==='nuzzle'?Math.max(0,sin(age*10-1.7)):0
  if(!profile)ear(c,-13,-9,-1,tilt+prick-flutter,back)
  ear(c,profile?7:13,-9,1,profile?-.2-tilt:tilt+prick+flutter,profile||back)
  const contourD=profile?profileD:frontD
  contour(c,contourD,apricot,outline,1.83)
  contour(c,'M-19 -5Q-10 -22 8 -14Q-5 -16 -12 -4L-10 -8L-17 -3Z',honey)
  contour(c,'M-10 -13Q-5 -16 .5 -15','', '#fff2b4',1.3)
  oval(c,-10.4,-11.7,1.1,.8,milk,-.56)
  if(back){
    contour(c,'M-20 1Q-14 10 1 9Q13 9 20 1L20 7L18 10L16 11Q8 18 -12 14L-17 11L-20 10Z',amber)
    contour(c,'M-16 8L-10 10L-12 8Q-3 14 10 9L9 11L17 8Q14 16 1 16Q-12 16 -16 8',cream)
    contour(c,'M-8 -8L-4 -11L-5 -8L1 -12','', '#ffcb6c',1.5)
    return
  }
  if(profile) {
    contour(c,'M6 -15Q17 -13 17 -3L13 -4Q14 -8 9 -11Z',amber)
    contour(c,'M8 -14C15 -10 12 -4 17 0L19 -1L16 -5C16 -9 13 -12 8 -14',cream)
    contour(c,'M15 -8Q17 -.6 21 .4C13 6 8 7 1 6L-5 4L-4 7L-11 5L-9 8L-19 6L-17 9L-14 10L-14 13C-4 18 19 20 23 5L21 1L17 -.5Z',cream)
    contour(c,'M-16 7L-11 9L-12 7Q-4 11 6 10L4 12Q16 14 22 6Q19 14 9 15Q-6 17 -14 13L-13 11Z',toast)
    contour(c,'M21 1Q13 0 8 5Q9 10 18 9Q23 7 23 4Z',milk)
    ear(c,-10,-7,-1,-.03+tilt+prick-flutter,false)
    contour(c,'M-18 0L-13 -3L-13 -1L-9 -4L-10 -1L-4 -3L-6 2L-14 4Z',apricot)
    oval(c,4.4,-6.75,3.7,1.9,cream,-.27)
    eye(c,7.3,.3,1.05,kind,blink,.54)
    oval(c,.2,5.3,3.25,1.36,'#fa997e',.04)
    contour(c,'M-1 4.7L-2 6M1 4.6L0 6M3 4.6L2 5.7','','#ffccaa',.65)
    nose(c,21,2+(low?sin(time*17)*.66:0),true,open,lick)
  } else {
    contour(c,'M-19 2Q-12 6 -6 5Q-2 1 -3 -6L0 -13L2 -9L2.4 -4Q2 2 6 5Q15 7 19 2L21 7L17 9L18 11L15 11Q9 18 -3 16Q-11 16 -16 11L-19 11L-17 9L-21 7Z',cream)
    contour(c,'M-19 5L-12 9L-14 7Q-6 13 1 12Q8 13 14 7L12 9L19 5L17 9L18 11L15 11Q0 22 -15 11L-18 11L-17 9Z',toast)
    for(const s of [-1,1]){
      oval(c,s*8.6,-7.1,3.6,1.92,cream,.24*s)
      oval(c,s*13.1,6,3.6,1.57,'#ff9d83')
      oval(c,s*4.1,7,5.2,4.37,milk)
      eye(c,s*8.9,.2,1,kind,blink,-s*.41)
    }
    nose(c,0,4.8+(low?sin(time*16)*.6:0),false,open,0)
  }
}
function paw(c:C,x:number,y:number,angle:number,distant:boolean,hind:boolean,ask:boolean){
  c.save();c.translate(x,y);c.rotate(angle)
  contour(c,'M-5 -15C-7 -11 -5 -7 -4 -4C-6 -2 -5 0 -1 0L5 0C9 0 8 -5 5 -6L5 -14Q1 -20 -5 -15Z',distant?dusk:cream,outline,1.55)
  if(!distant){
    contour(c,'M-5 -15Q-6 -9 -4 -7L-2 -9L0 -6L2 -9L5 -7L5 -15Z',hind?apricot:toast)
    contour(c,'M-3 -7Q-2 -4 -4 -1Q-.2 .5 6 -.9Q3 -4 -3 -3Z',toast)
    oval(c,2.8,-3.6,3.8,2.33,milk,.2)
  }
  contour(c,'M2 -.5L2 -2M4.5 -.6L4.4 -1.5','',distant?outline:dusk,.76)
  if(ask){
    oval(c,1,-4,2.7,2.1,'#d37069')
    for(const i of [-2,1,4])oval(c,i,-7+(i===1?-.8:0),.97,1.13,'#da837e')
  }
  c.restore()
}
function tail(c:C,x:number,y:number,angle:number,size:number) {
  c.save();c.translate(x,y);c.scale(size,1);c.rotate(angle)
  contour(c,'M2 4C-7 7 -18 -2 -18 -12Q-18 -16 -14 -18L-14 -15Q-8 -21 -5 -15C-9 -7 1 -8 4 -3Z',apricot,outline,1.7)
  contour(c,'M1 3Q-11 4 -15 -8Q-9 -.6 3 -2Z',amber)
  contour(c,'M-16 -6Q-19 -13 -15 -16L-15 -13Q-10 -18 -6 -15Q-8 -10 -5 -8L-10 -10L-9 -6L-14 -9Z',milk)
  c.restore()
}

export function drawPuppy(c:C,pose:DogPose) {
  const {time:t,dir,age,action}=pose
  const side=dir==='left'||dir==='right',back=dir==='up'
  const phase=pose.phase-PI*.5+(back||dir==='left'?PI:0)
  const run=action==='run',walk=run||action==='walk'
  const sit=action==='sit',play=action==='play',happy=action==='happy'
  const rub=action==='nuzzle',sniff=action==='sniff'
  const ready=Math.min(1,age*6)
  const ease=ready*ready*(3-2*ready)
  const pat=sin(age*8)
  const wag=sin(t*(happy||rub||play?18:walk?13:8))
  const shake=action==='shake'?sin(age*40)*Math.min(1,age*14)*Math.max(0,1-age):0
  const bob=walk?-(run?4:2.3)*Math.abs(sin(phase)):sin(t*4.3)*.87
  const hop=happy?-Math.max(0,sin(age*10))*Math.max(0,1-age/1.52)*12:0
  const chin=ease*(sniff?13+sin(t*12)*1.55:play?8+sin(age*9)*1.6:rub?-1+2*pat:sit?-1:0)
  const ask=sit?Math.max(0,Math.min(1,(age%4-.6)*5,(1.72-age%4)*5)):0
  c.save();c.lineJoin='round';c.lineCap='round'
  c.scale(dir==='left'?-1:1,side?.94:.98);c.translate(0,hop)
  function leg(front:boolean,right:boolean){
    const a=phase+(front===right?0:PI)+(front?0:.4)
    const stride=walk?cos(a)*(run?12.5:8.5):0
    const raise=walk?Math.max(0,-sin(a))*(run?6:3.6):0
    const tuck=front&&hop<0?hop*.22:0
    if(side){
      const x=(front?13:-19)+(right?0:4)+stride+(play&&front?7*ease:sit&&!front?6:0)
      const beg=front&&right?ask:0
      const roll=-stride*.058-.61*beg-(front&&play?.44*ease:0)
      const sole=Math.max(5.1*sin(roll),-3.1*sin(roll))
      const base=(right?-1:-4)-raise+tuck-7*beg-sole
      paw(c,x+10*beg,base,roll,!right,!front,false)
    }else{
      const near=front!==back
      const x=(right?1:-1)*(near?9:12)
      const beg=!back&&near&&right?ask:0
      paw(c,x,(near?-1:-5)-raise+stride*(back?-.23:.23)+tuck-9*beg,-.5*beg,!near,!front,beg>.35)
    }
  }
  if(side) {
    const hips=sit?5:play?-3:0
    tail(c,-24,-25+hips+bob,.2+wag*(play||happy?.49:.37),1)
    leg(true,false);leg(false,false)
    c.save();c.translate(shake*2,-23+bob*.72+(sit?2:0));c.rotate((play?.21:sniff?.13:sit?-.17:0)*ease)
    contour(c,'M-28 1Q-27 -17 -9 -15L11 -16C26 -18 30 4 17 12Q8 16 -12 13Q-28 13 -28 1Z',apricot,outline,2.13)
    contour(c,'M-26 -4Q-20 -15 -11 -14L-1 -14Q-3 -10 -12 -10L-10 -12Q-21 -11 -26 -4Z',honey)
    contour(c,'M-27 -1Q-23 5 -14 3Q-8 5 -4 1L-5 4Q5 3 8 -3L15 9Q-7 16 -20 11Q-27 7 -27 -1Z',amber)
    contour(c,'M-17 9Q-8 9 -6 7L-6 9C7 6 -1 -9 4 -15C15 -18 24 -13 23 1L27 5L23 5Q25 8 21 10L23 10Q16 17 8 12L4 13Q0 14 -17 12Z',cream)
    contour(c,'M-12 11Q-1 12 0 5L3 9L6 6Q13 13 23 8Q16 17 5 12Q-3 15 -12 11Z',toast)
    c.restore()
    leg(false,true);leg(true,true)
    c.save();c.translate(-19,-16+bob+hips)
    c.rotate(walk?.25*cos(phase+.4):sit?-.35:0)
    contour(c,'M-7 6C-10 -8 -2 -13 5 -8C11 -3 9 2 5 6L2 4L1 7L-2 4L-4 6Z',apricot)
    contour(c,'M-7 6C-9 -2 -6 -8 -3 -8','',outline,1.55)
    contour(c,'M-6 2Q-6 -8 3 -8','',honey,1.37)
    contour(c,'M5 -8Q12 -3 6 5','',cinnamon,1.13)
    contour(c,'M-6 4L-4 0L-4 2L-2 1L-2 4L-4 6Z',amber)
    c.restore()
    c.save();c.translate(12,-20+bob+chin*.38);c.rotate(.21)
    contour(c,'M-15 -9Q-1 -2 13 -8L13 -2Q2 5 -14 -3Z','#a51b38',outline,1.27)
    contour(c,'M-14 -7Q2 -1 13 -7L13 -4Q2 1 -13 -5Z','#fa4f42')
    tag(c,8,.5,(walk?sin(phase)*.35:sin(6*t)*.15)+shake*.5)
    c.restore()
  } else {
    if(!back)tail(c,11,-22+bob,-.27+wag*.46,-1)
    leg(back,true);leg(back,false)
    c.save();c.translate(shake*2,-19+bob)
    contour(c,'M-16 -3Q-15 -19 0 -19Q16 -18 16 -3Q18 10 10 12Q0 16 -11 12Q-18 8 -16 -3Z',apricot,outline,2.17)
    if(back) {
      contour(c,'M-15 4Q-9 -1 -1 5Q8 -1 15 4Q17 11 9 12L0 12L-10 12Q-16 10 -15 4Z',cream)
      contour(c,'M0 6L0 11','',toast,1.25)
    }else{
      contour(c,'M-13 -8L-11 -1L-14 -2Q-12 6 -6 8L-7 11L0 13L7 11L6 8Q13 7 14 -2L11 0L14 -8Z',cream)
    }
    c.restore()
    leg(!back,true);leg(!back,false)
    c.save();c.translate(shake*2,-20+bob+chin*.4)
    contour(c,'M-16 -8Q0 -1 16 -8L15 -2Q0 6 -15 -2Z','#a51b38',outline,1.37)
    contour(c,'M-15 -7Q0 -1 15 -7L15 -4Q0 3 -15 -4Z','#fc514a')
    if(!back)tag(c,0,1,shake*.6+sin(phase)*.19)
    c.restore()
  }
  c.save()
  const lean=(sit&&side?-4:rub?2.2+pat:0)*ease
  c.translate((side?16+lean:walk?sin(phase)*1.18:0)+shake*4,-40.4+chin+bob)
  const curious=sit?.13*sin(age*3.3):0
  const pitch=side?(sniff?.52:rub?-.24+.11*pat:play?.15:happy?-.16:0):rub?.13*pat:0
  c.rotate(shake*.27+pitch*ease+curious+(walk?.035*sin(phase):0))
  const glance=side&&(sit||action==='idle'&&age%5.2>3.7)
  if(glance)c.scale(.95,1)
  face(c,pose,side&&!glance,back,shake*.5)
  c.restore()
  if(back)tail(c,0,-12+bob,1+sin(t*12)*.43,1)
  c.restore()
}
