import { manifest, type Ferry } from './ferry.ts'
type C=CanvasRenderingContext2D
const pi=Math.PI
const sin=Math.sin
const ink='#10192f'
function square(c:C,x:number,y:number,w:number,h:number,col:string){
  c.fillStyle=col;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))
}
function orb(c:C,x:number,y:number,r:number,col:string){
  c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,pi*2);c.fill()
}
function haze(c:C,x:number,y:number,r:number,col:string){
  const g=c.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00')
  c.fillStyle=g;c.fillRect(x-r,y-r,r*2,r*2)
}
function sky(c:C,w:number,h:number){
  const g=c.createLinearGradient(0,0,0,h)
  for(const [stop,col] of [[0,'#081127'],[.47,'#174465'],[.84,'#69929e'],[1,'#e3a77c']] as const)g.addColorStop(stop,col)
  c.fillStyle=g;c.fillRect(0,0,w,h)
  for(let i=0;i<185;i++)square(c,(i*433.7)%w,(i*117.7)%(h*.81),i%19===0?2:1,1,i%7?'#f7fbff75':'#fffbd5')
  const moon=Math.floor(w*(w<h*1.65?.82:.61)),y=Math.floor(h*.48)
  haze(c,moon,y,60,'#8fdcf688')
  orb(c,moon,y,14,'#fff2c9')
  orb(c,moon+6,y-4,12,'#347090')
  for(let i=0;i<80;i++)square(c,(i*173.1)%w,h*.5+sin(i*2.42)*h*.22,8+i%30,1+i%2,'#a5cbd31e')
  for(let z=0;z<2;z++)for(let i=0;i<w;i++){
    const v=Math.round((.1+sin(i*.034+z)*.05+sin(i*.098)*.019+sin(i*.124+2)*.02)*h)+12-z*12
    square(c,i,h-v,1,v,z?'#20364b':'#385878')
  }
  for(let i=0;i<w;i+=9){
    const top=h-6-Math.floor(13*(.5+.5*sin(i*17))*(Math.abs(i/w-.5)+.55))
    square(c,i,top,9,h-top,i%2?'#10243a':'#152a42')
    for(let j=0;j<5;j++)square(c,i+j%3*3,top+2+Math.floor(j/3)*3,2,1,(i+j)%4?'#efae66':'#563d4c')
  }
  const tower=Math.round(.23*w)
  square(c,tower-4,h-35,8,28,'#162340')
  square(c,tower-2,h-33,2,23,'#784957')
  square(c,tower-6,h-34,12,2,ink)
  square(c,tower-4,h-42,8,8,ink)
  square(c,tower-2,h-40,4,5,'#ffde86')
  square(c,tower,h-49,1,8,ink)
  haze(c,tower,h-38,19,'#ffba588d')
}
function boat(c:C,x:number,y:number){
  c.save();c.translate(Math.round(x),Math.round(y))
  square(c,-26,-9,51,5,ink);square(c,-24,-4,45,4,'#742f40')
  square(c,-23,-8,46,2,'#ffad63');square(c,-19,-14,39,5,'#d2ac8e')
  square(c,-16,-23,23,11,'#743d40');square(c,-16,-22,23,10,'#f3b575')
  square(c,-18,-24,28,2,ink)
  for(let i=0;i<4;i++)square(c,-14+i*5,-20,3,5,'#fff4a6')
  square(c,11,-26,6,13,ink);square(c,11,-26,6,4,'#e6623e')
  square(c,-10,-39,1,15,ink);square(c,-10,-38,9,4,'#d75337')
  square(c,-9,-38,6,1,'#ffb262')
  haze(c,-5,-17,26,'#ffd47d77')
  c.restore()
}
function child(c:C,x:number,y:number,shoes:boolean,sec:number){
  c.save(); c.translate(Math.round(x),Math.round(y))
  haze(c,0,-12,25,'#87f9f7a6')
  for(const side of [-1,1]){
    square(c,side*3-1,-9,3,8,'#c9fff2')
    square(c,side*4-2,-2,5,3,shoes?'#e26c52':'#fffbe1')
    square(c,side*6-1,-18,2,9,'#cefced')
  }
  if(!shoes){
    square(c,5,-19,4,7,'#4e90ac')
    square(c,8,-22,3,5,'#cefced')
    square(c,8+sin(sec*5)*2,-25,4,4,'#fff9d9')
  }
  square(c,-5,-18,11,10,'#4e90ac');square(c,-4,-18,9,5,'#fffce7')
  square(c,-1,-15,3,6,'#e27a49')
  orb(c,0,-24,7,'#2a4066')
  square(c,-5,-26,10,8,'#fff5d8');square(c,-6,-27,8,2,'#2a4066')
  square(c,-4,-23,2,2,ink);square(c,2,-23,2,2,ink)
  square(c,-10,-29,20,2,'#fcba66');square(c,-6,-33,12,4,'#ffe993')
  c.restore()
}
function pier(c:C,x:number,y:number,lit:boolean){
  const r=(a:number,b:number,w:number,h:number,col:string)=>square(c,x+a,y+b,w,h,col)
  for(let i=-1;i<=1;i+=2){r(i*17-3,-7,6,11,ink);r(i*17-2,-6,2,8,'#784855')}
  r(-24,-9,48,6,ink);r(-24,-10,48,2,lit?'#ffd488':'#8b7480')
  for(let i=-22;i<23;i+=6)r(i,-8,4,2,lit?'#ab6342':'#503548')
  r(-16,-44,3,34,ink);r(-17,-44,10,2,ink);r(-11,-44,2,5,ink)
  r(-15,-39,11,12,ink);r(-16,-39,13,2,'#492f3a')
  r(-13,-37,7,8,lit?'#ffe381':'#356075')
  if(lit){haze(c,x-10,y-33,35,'#ffab4785');r(-11,-36,3,6,'#fffddd')}
  r(-17,-13,6,3,'#343044');r(12,-15,5,5,ink);r(11,-16,7,2,'#ab7361')
}
export function harborArt(canvas:HTMLCanvasElement){
  const c=canvas.getContext('2d')!
  const backdrop=document.createElement('canvas')
  const top=backdrop.getContext('2d')!
  return (f:Ferry,time:number,departure:number,calm:boolean)=>{
    const W=canvas.clientWidth,H=canvas.clientHeight
    if(!W||!H)return
    const unit=Math.max(1,Math.min(W/255,H/235))
    const w=Math.round(W/unit),h=Math.round(H/unit),horizon=Math.floor(h*.39),deck=Math.floor(h*.48)
    if(canvas.width!==w||canvas.height!==h){
      canvas.width=backdrop.width=w;canvas.height=backdrop.height=h
      sky(top,w,horizon)
      const sea=top.createLinearGradient(0,horizon,0,h)
      sea.addColorStop(0,'#28798a');sea.addColorStop(.44,'#0b455d');sea.addColorStop(1,'#061428')
      top.fillStyle=sea;top.fillRect(0,horizon,w,h-horizon)
    }
    c.drawImage(backdrop,0,0)
    const sec=calm?0:time/1000
    for(let i=0;i<w;i+=2){
      const n=(i*19.37)%132/132,depth=n*n*(h-horizon)
      const x=(i*7.171)%w+sin(sec*1.3+i*.81)*2
      square(c,x,horizon+depth,3+n*9,1,i%4?'#8eced135':'#92f7fa75')
    }
    for(let i=0;i<110;i++){
      const n=(i*29.4%110)/110
      square(c,w*(w<horizon*1.65?.82:.61)+(7+n*29)*sin(i*7+sec*.6),horizon+n*n*h*.26,3+n*6,1,'#ffda865a')
    }
    const shipX=w*(.85-.68*departure)
    boat(c,shipX,horizon+4+sin(sec*1.8)*1.1)
    const {child:kid,post}=manifest[f.chart]!
    for(let i=0;i<3;i++){
      const x=Math.floor(w*(.2+.3*i)),on=f.lights.includes(i)
      pier(c,x,deck,on)
      if(on){
        haze(c,x,deck+21,46,'#f9bb5680')
        for(let y=3;y<51;y+=2){
          square(c,x-8+sin(y*4+sec*2)*6,deck+y,5+sin(y+sec)*4,1,'#fde48bae')
        }
        if(i===kid){
          if(departure===0)child(c,x+5,deck+43+sin(sec*2)*1.5,f.boarded,sec)
          else if(departure<.45)child(c,x+5+(shipX-x-5)*departure/.45,deck+43-(deck+43-horizon)*departure/.45,true,sec)
        } else if(i===post){
          const y=Math.floor(deck+20+sin(sec*2))
          square(c,x-13,y-6,26,15,ink);square(c,x-12,y-5,24,13,'#fff1b4')
          for(let j=-12;j<=12;j++)square(c,x+j,y+3-Math.abs(j)*.65,1,1,'#ba6347')
          orb(c,x,y+3,3,'#a93637')
        } else {
          for(let j=0;j<3;j++)square(c,x+14-j*9,deck+10+j*5,8,3,'#accfd3')
        }
      }
      for(let j=0;j<9;j++) {
        const p=(j*.11+sec*.35)%1
        square(c,x+sin(j*7+p*5)*17,deck+6+p*40,6+j%5,1,on?'#fff2bf85':'#6dafc27a')
      }
    }
  }
}
