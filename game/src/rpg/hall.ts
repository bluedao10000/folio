import type { Point } from './navigation.ts'
import { distance } from './maps.ts'

type C=CanvasRenderingContext2D
const tau=Math.PI*2
const frac=(n:number)=>n-Math.floor(n)
const sat=(n:number)=>Math.max(0,Math.min(1,n))
const lampSites=[[450,168],[532,162],[1003,163],[210,189],[1104,181],[96,303],[201,875],[1329,862]] as const

function light(c:C,x:number,y:number,r:number,color:string,power:number,ratio=1){
  c.save()
  c.translate(x,y);c.scale(1,ratio)
  c.globalAlpha*=sat(power)
  const g=c.createRadialGradient(0,0,1,0,0,r)
  g.addColorStop(0,color);g.addColorStop(.48,color+'5a');g.addColorStop(1,color+'00')
  c.fillStyle=g;c.fillRect(-r,-r,r*2,r*2)
  c.restore()
}
function star(c:C,x:number,y:number,r:number,color:string){
  c.fillStyle=color
  c.beginPath();c.moveTo(x,y-r*1.5)
  for(const a of [0,1,2,3]){
    const u=a*tau/4
    c.quadraticCurveTo(x,y,x+Math.cos(u)*r,y+Math.sin(u)*r*1.5)
  }
  c.fill()
}
function blossom(c:C,x:number,y:number,r:number,t:number){
  c.save();c.translate(x,y);c.rotate(Math.sin(x+t*1.4)*.15)
  for(let n=0;n<5;n++){
    c.rotate(tau/5)
    c.beginPath();c.ellipse(0,-r*.55,r*.39,r*.57,.16,0,tau)
    c.fillStyle=n%2?'#ffe8c9':'#ffffea';c.fill()
    c.lineWidth=.78;c.strokeStyle='#af744c';c.stroke()
  }
  c.beginPath();c.arc(0,0,r*.29,0,tau);c.fillStyle='#ffac35';c.fill()
  c.restore()
}

// Brighter stars and sail reflections stay inside the panes of the north window.
export function hallLight(c:C,t:number){
  c.save()
  const night=c.createLinearGradient(0,0,0,1024)
  night.addColorStop(0,'#10143810');night.addColorStop(.58,'#0f193431');night.addColorStop(1,'#180d304c')
  c.fillStyle=night;c.fillRect(0,0,1536,1024)
  c.globalCompositeOperation='lighter'
  const pulse=Math.sin(t*1.4)
  light(c,770,88,144,'#9edfff',.28+.05*pulse)
  light(c,770,378,131,'#80ebff',.28,.51)
  for(const [x,y] of lampSites){
    const f=Math.sin(t*3+x)+.3*Math.sin(t*9+y)
    light(c,x,y,89+f*3,'#ffa240',.245+f*.035)
    if(y<240)light(c,x,366,64,'#ff9e34',.19+f*.02,1.76)
  }
  for(let j=0;j<48;j++){
    const z=frac(t*.31+j*.1357)
    const y=179+z*68,x=768+Math.sin(j*6.99+t*.83)*(4+z*31)
    c.globalAlpha=Math.sin(z*Math.PI)*(.56+.34*Math.sin(t*2.5+j))
    c.fillStyle='#a8eaff';c.fillRect(x,y,4+z*(j%8),1.3)
  }
  c.globalAlpha=1
  const beam=c.createLinearGradient(758,218,854,665)
  beam.addColorStop(0,'#86e6ff08');beam.addColorStop(.42,'#9bdcff1d');beam.addColorStop(1,'#98e2ff00')
  c.fillStyle=beam
  for(const [a,b] of [[662,739],[764,791],[822,861]] as const){
    c.beginPath();c.moveTo(a,212);c.lineTo(b,212);c.lineTo(b+233+pulse*6,680);c.lineTo(a+122+pulse*6,680);c.fill()
  }
  for(let i=0;i<80;i++){
    const z=frac(t*.075+i*.283)
    const x=68+(i*481.55)%1370+Math.sin(t*.7+i*3)*23,y=773-z*585
    c.globalAlpha=.69*Math.sin(z*Math.PI)*(.61+.39*Math.sin(i+t*2.5))
    if(i%4===0)star(c,x,y,3.3,'#fff1bf')
    else{c.beginPath();c.arc(x,y,1.3+i%3*.55,0,tau);c.fillStyle='#ffdf7e';c.fill()}
  }
  c.restore()
}

export function moonShelf(c:C,player:Point,t:number,bloom:boolean){
  const close=sat(1-distance(player,{x:768,y:370})/287)
  const breath=Math.sin(t*2.6),spread=.95+.36*close
  c.save()
  c.translate(768,376)
  c.globalCompositeOperation='lighter'
  light(c,0,1,167+7*breath,'#39ffd1',.34+.2*close,.32)
  light(c,0,-62,110,'#ffcd64',.28+.08*breath)
  for(const r of [87,99]){
    c.beginPath();c.ellipse(0,0,r+breath*2+close*14,r/4.6,0,0,tau)
    c.lineWidth=r===87?2.2:1.15
    c.strokeStyle=r===87?'#aaffea':'#ffedac'
    c.stroke()
  }
  for(let i=0;i<30;i++){
    const a=t*.38+i*tau/30
    star(c,(91+close*14)*Math.sin(a),19*Math.cos(a),i%5?1.4:4.2,'#ffedb6')
  }
  for(let j=0;j<29;j++){
    const age=frac(t*.37+j*.718)
    c.globalAlpha=Math.sin(age*Math.PI)*.84
    star(c,Math.sin(j*4.26+t*.77)*(82+age*27),-105*age,2+j%4,j%3?'#93ffeb':'#fff49a')
  }
  c.restore()

  // Two leaves are hinged at the spine. Near the shelf the outer corners lift.
  c.save()
  c.translate(768,315+breath*4)
  c.scale(spread,spread)
  for(const side of [-1,1]){
    c.save();c.scale(side,1)
    c.beginPath();c.moveTo(0,-14);c.quadraticCurveTo(15,-23,40,-20);c.lineTo(44,13);c.quadraticCurveTo(12,12,0,21);c.closePath()
    c.strokeStyle='#463028';c.lineWidth=4;c.stroke();c.fillStyle='#167564';c.fill()
    c.strokeStyle='#ffcf6d';c.lineWidth=1.6;c.stroke()
    for(let j=3;j>=0;j--){
      c.save();c.translate(0,-j*1.6)
      c.fillStyle=j===3?'#fff8db':'#ecbf70'
      c.beginPath();c.moveTo(0,-10);c.quadraticCurveTo(12,-21,35,-19);c.lineTo(38,9);c.quadraticCurveTo(13,7,0,17);c.closePath()
      c.fill();c.strokeStyle='#c69751';c.lineWidth=.78;c.stroke();c.restore()
    }
    if(side===1){
      for(let j=0;j<4;j++){
        c.beginPath();c.moveTo(7,-9+j*5);c.quadraticCurveTo(17,-14+j*5,30,-14+j*5);c.stroke()
      }
    }else{
      c.strokeStyle='#3e7056';c.lineWidth=1.7;c.beginPath();c.moveTo(11,3);c.lineTo(28,-17);c.stroke()
      for(let j=0;j<4;j++){
        c.fillStyle=j%2?'#438966':'#85ae66'
        c.beginPath();c.ellipse(14+j*3+(j%2?4:-3),-4-j*3,5,2.4,j%2?.12:1.4,0,tau);c.fill()
      }
    }
    c.restore()
  }
  const flip=frac(t*.42)
  if(flip<.4){
    const a=flip/.4*Math.PI
    c.save();c.scale(Math.cos(a),1)
    c.beginPath();c.moveTo(0,11);c.lineTo(0,-16);c.quadraticCurveTo(12,-27,34,-24-17*Math.sin(a))
    c.lineTo(36,2-14*Math.sin(a));c.quadraticCurveTo(10,0,0,11);c.fillStyle='#fff9d2';c.fill();c.restore()
  }
  c.strokeStyle='#a93639';c.lineWidth=4;c.beginPath();c.moveTo(0,7);c.quadraticCurveTo(-5,21,1+breath*4,28);c.stroke()
  star(c,0,14,6,'#efb349')
  c.restore()
  if(bloom){
    for(const side of [-1,1]){
      c.save();c.translate(768,325);c.scale(side,1)
      for(let i=0;i<10;i++){
        const x=52+i*11,y=5-25*Math.sin(i*.59)-i*3
        c.beginPath();c.ellipse(x,y,14,6,i*.72,0,tau)
        c.fillStyle=i%2?'#75a956':'#24684a';c.fill();c.strokeStyle='#ead594';c.lineWidth=.9;c.stroke()
        if(i%3!==1)blossom(c,x,y-5,8+i%3,t)
      }
      c.restore()
    }
  }
}
