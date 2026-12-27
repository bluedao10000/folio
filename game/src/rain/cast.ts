// Chibi sprites in a two-world-unit grid. Hands and feet use the same local
// coordinates as the coat and face; reflections can replay the identical pose.
export type ActorPose = {
  who:'player'|'traveler'
  dir:'up'|'down'|'left'|'right'
  action:'idle'|'walk'|'run'|'brake'|'pet'|'call'|'hold'|'happy'|'kneel'
  time:number
  phase:number
  age:number
}

const ink='#190f28', plum='#472039', gold='#ffa930', light='#ffe286', snow='#fff9df'
const hide='#903e29', leather='#cc682e', chocolate='#622632'
const tan='#cc6551', skin='#ffb882', pink='#ff7d64', creamy='#ffe4aa'
const red='#fc242f', claret='#9b1135', scarlet='#ec1633', peach='#ff7750'
const round=Math.round, sin=Math.sin, cos=Math.cos, abs=Math.abs
type Paint=(x:number,y:number,w:number,h:number,c:string)=>void
const approach=(n:number)=>Math.min(1,Math.max(0,n))
const ease=(n:number)=>1-(1-approach(n))**3

function stroke(r:Paint,x:number,y:number,toX:number,toY:number,n:number,c:string) {
  const span=Math.max(1,abs(toX-x),abs(toY-y))
  for(let i=0;i<=span;i++){
    const f=i/span
    r(round(x+(toX-x)*f)-(n>>1),round(y+(toY-y)*f)-(n>>1),n,n,c)
  }
}
function plaque(r:Paint,x:number,y:number,w:number,h:number,c:string) {
  r(x+1,y,w-2,h,c); r(x,y+1,w,h-2,c)
}

function umbrella(r:Paint,t:number,low:number,leftHand:number,handY:number) {
  // Radiating bamboo slats. The canopy turns forward as the traveler sits.
  const dx=round(-18+38*low)+round(sin(t*1.5)),dy=round(-74+low*12)
  const tilt=low*.23-.065
  const width=38, top=(x:number)=>dy+round(17*(1-Math.sqrt(1-(x/width)**2))+x*tilt)
  const hem=(x:number)=>dy+round(19-7*(x/width)**2+x*tilt+2*cos(8*Math.asin(x/width)))
  stroke(r,dx,dy+5,leftHand,handY+4,4,ink)
  stroke(r,dx,dy+5,leftHand,handY+4,2,'#a84626')
  stroke(r,dx-1,dy+5,leftHand-1,handY+4,1,'#ffb548')
  const shades=['#a33920','#c84b1a','#dc6715','#f29422','#ffba37','#ffd456','#ffe779','#ffb533']
  for(let x=-width;x<=width;x++) {
    const u=x+dx, y=top(x), rim=Math.max(y,hem(x)), reach=Math.sqrt(1-(x/width)**2)
    r(u,y-1,1,rim-y+3,ink)
    r(u,y+1,1,Math.max(1,rim-y),shades[round((width+x)/width*3.45)]!)
    r(u,y,1,2,'#ffdd72')
    r(u,rim-2,1,2,'#c7521b')
    r(u,rim-1,1,1,'#fff099')
    r(u,rim,1,1,'#8c2926')
    // Inner surface behind the head.
    const bottom=dy+round(17+9*reach+x*tilt)
    if(bottom>rim){
      r(u,rim+1,1,bottom-rim,ink)
      r(u,rim+1,1,bottom-rim-1,reach>.65?'#a73922':'#702132')
    }
  }
  for(let k=-4;k<=4;k++){
    const x=round(width*sin(k*Math.PI/8)),u=dx+x,h=hem(x)
    stroke(r,dx,dy+1,u,h,1,'#b94716')
    stroke(r,dx+1,dy+2,u+1,h-2,1,'#fff184')
    stroke(r,u,h+2,dx,dy+25,1,'#75202f')
    r(u-1,h-1,3,2,'#6a2030');r(u,h-1,1,1,light)
  }
  for(let k=-3;k<=3;k++) {
    const x=round(5+9*k),u=dx+x,v=hem(x)-6
    plaque(r,u-2,v-2,5,5,'#e3482a')
    r(u-3,v,7,1,'#e3482a');r(u,v-3,1,7,'#e3482a')
    r(u-1,v-1,3,3,gold);r(u,v,1,1,snow)
  }
  plaque(r,dx-4,dy-2,9,5,ink)
  r(dx-3,dy-1,7,3,'#882829'); r(dx-3,dy-1,6,1,light)
  r(dx-1,dy-5,3,5,ink);r(dx,dy-4,1,2,gold)
  const sx=dx+35,sy=hem(35),fx=sx+round(sin(t*3.1)*1.8)
  stroke(r,sx,sy,fx,sy+10,1,light)
  plaque(r,fx-2,sy+7,5,6,plum);r(fx-1,sy+8,3,4,red)
  r(fx,sy+8,1,2,snow);r(fx-1,sy+11,3,1,gold)
  for(let j=-1;j<=1;j++)stroke(r,fx,sy+12,fx+j+round(sin(t*4.2)),sy+16-abs(j),1,j===1?peach:scarlet)
}

function flyingScarf(r:Paint,x:number,y:number,wind:number,t:number) {
  for(let half=1;half>=0;half--) {
    const length=round(15+12*wind)-half*6
    for (const outline of [true,false]) for(let i=length;i>=0;i--){
      const f=i/length
      const flap=f*sin(f*6-t*(4+5*wind)+half)*2.5
      const v=y+round(f*(7-14*wind+half*4)+flap+half*2)
      const h=5+round(sin(f*6+1.6))-half
      if(outline){r(x-i-1,v-1,3,h+2,ink);continue}
      r(x-i,v,1,h,claret)
      r(x-i,v,1,h-1,half?'#c5182d':red)
      r(x-i,v,1,1,half?red:peach)
      if(i===length-2||i===length-4)r(x-i,v,1,h-1,i===length-2?light:peach)
    }
  }
}

function goggles(r:Paint,x:number,y:number) {
  plaque(r,x-6,y-4,12,9,ink);plaque(r,x-5,y-5,10,11,ink)
  plaque(r,x-5,y-4,10,9,'#c75d19')
  plaque(r,x-5,y-4,10,8,gold)
  r(x-3,y-4,6,1,light);r(x+3,y-3,1,2,light)
  plaque(r,x-4,y-3,8,7,'#432241')
  plaque(r,x-3,y-2,6,5,'#12507b')
  r(x-3,y,6,2,'#147799');r(x-2,y+1,4,2,'#35ced1')
  r(x-2,y-2,4,1,'#9bfffc');r(x-3,y-1,2,2,snow);r(x-1,y-2,1,1,snow)
  r(x+1,y,1,1,'#ccfff1');r(x+4,y-2,1,1,snow)
  r(x-2,y+4,4,1,light)
}

function head(r:Paint,pose:ActorPose,side:boolean,back:boolean,smile:boolean) {
  const {time:t,action,who}=pose,player=who==='player'
  const dark=player?'#502034':'#1b1834', d=player?'#91312a':'#38325b'
  const m=player?'#c85422':'#534876',sun=player?'#ff9d32':'#8276a6',shine=player?'#ffd06a':'#efb7a6'
  const center=side?5:0
  // Crown and lower strands, with separate side locks covering the ears.
  for(let i=0;i<23;i++){
    const w=round(14*Math.sqrt(1-((i-11.5)/12)**2))
    r(-w-1,i,2*w+2,1,ink)
    r(-w,i+1,2*w,1,dark)
    if(i<20)r(1-w,i+1,2*w-2,1,d)
    if(i<15)r(2-w,i+1,2*w-5,1,m)
    if(i<6)r(1-w,i+1,w,1,sun)
  }
  for(const j of [-1,1]){
    r(j*10-3,14,6,7,ink);r(j*10-2,14,4,7,dark)
    r(j*11-2,18,4,4,ink);r(j*10-1,18,3,4,d)
    r(j*10-1,21,2,2,ink);r(j*10,21,1,1,sun)
  }
  // Mismatched tufts give a recognisable outline even facing away.
  for(const [x,y,n] of [[-7,4,-1],[-12,10,-1],[-11,13,-1],[7,5,1],[9,7,1],[12,11,1],[0,1,1]] as const) {
    const lift=x===0?round(sin(t*3)):0
    const tipX=x+(x===0?5:4)*n,tipY=y-2+lift
    stroke(r,x,y+2,tipX,tipY,3,ink);stroke(r,x,y+3,tipX-n,tipY+1,3,d)
    stroke(r,x,y+1,tipX,tipY,1,sun);r(x-n,y,2,1,shine)
    stroke(r,x-n,y+2,tipX-n,tipY+2,2,m)
    if(x===0) {r(tipX-1,tipY+1,4,1,ink);r(tipX,tipY-2,3,2,ink);r(tipX,tipY-1,2,1,sun)}
  }
  if(!back) {
    const x=side?-3:-10,w=side?16:20
    plaque(r,x-2,10,w+4,13,ink);plaque(r,x-1,16,w+2,8,ink)
    plaque(r,x+2,19,w-4,7,ink)
    plaque(r,x-1,10,w+2,13,tan)
    plaque(r,x+1,16,w-2,8,tan);r(x+3,20,w-6,5,tan)
    plaque(r,x+1,13,w-1,10,skin);r(x+3,19,w-5,5,skin)
    r(x+1,16,1,4,creamy);r(x+5,23,w-9,1,creamy)
    const blink=smile||((t+(player?0:1.4))%3.77<.12)
    for(const eye of side?[8]:[-5,5]) {
      const u=eye+(side?0:1),v=16
      r(u-3,v-2,4,1,dark)
      if(blink) {
        r(u-2,v+2,4,1,ink)
        if(smile){r(u-1,v+1,2,1,ink);r(u-1,v+2,2,1,skin)}
      }else {
        r(u-2,v,5,1,ink);r(u-2,v+1,4,4,ink)
        r(u-1,v+2,2,3,player?'#146470':'#99402e')
        r(u-1,v+4,2,1,player?'#5ce6d8':gold)
        r(u-2,v+1,2,2,snow);r(u+1,v+3,1,1,light)
      }
      const cheek=side?3:(eye<0?-9:6)
      r(cheek,v+5,4,1,pink);r(cheek+1,v+4,2,1,'#ff9971')
    }
    const lip=center+(side?5:0)
    if(smile||action==='call') {
      r(lip-1,21,3,2,plum);r(lip,22,1,1,'#ff6c5b')
    } else {
      r(lip-1,22,2,1,'#a24947');r(lip+1,21,1,1,'#a24947')
    }
    if(side){r(13,18,2,2,ink);r(13,18,1,1,skin)}
    // Swooped forelocks, dark roots with bronze edge lighting.
    const locks=side?[-11,-8,-5,-2,2,6,11]:[-12,-10,-7,-3,1,4,8,12]
    for(const x of locks) {
      const dy=abs(x-center)>9?18:abs(x-center)>7?15:13+(x===1?3:0)
      const toward=x===11||x===12?1:-2
      stroke(r,x,8,x+toward,dy,3,dark)
      stroke(r,x,7,x+toward,dy-2,2,d)
      r(x-1,10,2,2,m);r(x,11,1,1,sun)
    }
    if(side){
      plaque(r,-7,15,6,7,ink);plaque(r,-6,16,5,5,skin)
      r(-5,18,2,2,tan);r(-3,15,2,4,dark);r(-5,20,1,1,light)
    }
  } else {
    for(let j=0;j<7;j++){
      const u=j*3-10,v=13+round(sin(j*1.2)*2)
      stroke(r,u,v,u+2,v-5,3,d)
      r(u,v+1,2,2,dark);r(u+2,v-5,1,1,m)
      r(u-1,18+j%2,3,4,dark);r(u,20+j%2,2,2,ink)
    }
  }
  for(const [x,y] of [[-8,5],[-5,4],[1,4],[4,3],[8,4]] as const) {
    r(x,y,3,2,sun);r(x,y,1,1,shine)
  }
  if(player){
    r(-14,8,28,4,ink);r(-14,9,28,2,hide);r(-13,9,26,1,leather)
    if(back) {
      r(-3,7,6,6,ink);r(-2,8,4,4,gold);r(-1,9,2,2,hide)
      for(const j of [-1,1])r(j*11,9,1,2,light)
    }else if(side){
      plaque(r,10,3,5,9,ink);r(11,4,3,7,gold);r(13,5,1,4,snow)
      goggles(r,4,7)
      plaque(r,-10,7,5,6,ink);r(-9,8,3,4,gold);r(-8,9,1,2,leather)
    }else{
      r(-3,6,6,3,ink);r(-2,7,4,1,light)
      goggles(r,-6,7);goggles(r,6,7)
    }
  }
}

function pack(r:Paint,side:boolean){
  const x=side?-14:-8,w=side?9:16
  plaque(r,x-1,0,w+2,16,ink)
  plaque(r,x,1,w,14,chocolate);plaque(r,x,1,w-1,12,hide)
  r(x+1,2,w-3,5,leather);r(x+2,2,w-4,1,gold)
  r(x+2,8,w-4,5,chocolate);r(x+2,9,w-4,3,leather)
  r(x+2,9,w-4,1,gold)
  for(const j of side?[3]:[3,w-5]){
    r(x+j,2,2,6,chocolate);r(x+j,6,2,2,gold);r(x+j,6,1,1,snow)
  }
  plaque(r,x-1,-1,w+2,5,ink);r(x,0,w,3,creamy);r(x,2,w,1,'#be7c46')
  r(x+2,0,2,3,hide);r(x+w-4,0,2,3,hide)
}

export function drawActor(ctx:CanvasRenderingContext2D,pose:ActorPose):void {
  const {action,who,dir,time:t,phase,age}=pose
  const player=who==='player',back=dir==='up',side=dir==='left'||dir==='right'
  const run=action==='run',move=run||action==='walk'
  const crouch=action==='pet'||action==='kneel',call=action==='call',celebrate=action==='happy'
  const pet=crouch?ease(age/.29):0,hold=action==='hold'?ease(age/.18):0
  const brake=action==='brake'?1-ease(age/.29):0
  const lean=round((run?4:move?1:0)+pet*4-brake*3)
  const reach=round(pet*8)
  const gait=move?sin(phase):0, breath=sin(t*2.85+(player?0:1.5))
  const hop=celebrate?round(-6*Math.max(0,sin(Math.min(1,age/.42)*Math.PI))):0
  const heave=move?round(-abs(cos(phase))*(run?2:1)):round(breath*.57)
  const sink=round((run?2:0)+pet*(player?9:12)+brake*4)
  const bodyY=(player?-52:-55)+sink+heave+hop
  const torsoX=side?round(lean*.45):round(gait)
  const headX=side?lean:torsoX
  const headY=round((move?sin(phase*2)*.56:breath*.55)+pet*2+hold*(-1))
  const deep=player?'#10314d':'#151838', fabric=player?'#136575':'#283660'
  const lit=player?'#19a59e':'#44568b', rim=player?'#79e5c6':'#838cca'
  const scarf=player?red:'#e8b663',scarfH=player?peach:'#ffecae',scarfL=player?claret:'#a75437'
  ctx.save()
  ctx.scale(dir==='left'?-2:2,2)
  const r:Paint=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)}
  const shaftHand=side?-12:-14
  if(!player)umbrella(r,t,pet,shaftHand+torsoX,bodyY+33)
  function leg(index:number,near:boolean) {
    // Opposite heel strikes are pi radians apart. During stance the local
    // boot retreats at world speed. A sprint releases earlier into flight.
    const contact=((phase/Math.PI+(index>0?1.5:.5))%2+2)%2
    const holdTime=run?.73:1
    const air=approach((contact-holdTime)/(2-holdTime))
    const reachPhase=!move?0:contact<holdTime?1-2*contact/holdTime:-cos(Math.PI*air)
    const swing=side?round(reachPhase*(run?53:40)*holdTime/4+(move?0:index*(2+5*pet+brake*3))):index*5
    const lift=move?round(sin(Math.PI*air)*(run?6:3)):0
    const ankleY=-5-lift+hop+(!side?round((back?-1:1)*reachPhase*(run?3:2)):0)
    const hipX=side?torsoX:index*4+torsoX
    const hipY=bodyY+37
    const bend=side?lift+round(pet*(near?4:7)):0
    const kneeX=round((hipX+swing)*.5)+bend
    const kneeY=round((hipY+ankleY)*.5-lift*.55)-round(pet*3)
    const shade=near?'#463450':'#2a213c'
    for(const layer of [0,1,2]) {
      const n=layer===0?8:layer===1?6:2
      const col=layer===0?ink:layer===1?shade:'#625578'
      const offset=layer===2?1:0
      stroke(r,hipX+offset,hipY,kneeX+offset,kneeY,n,col)
      stroke(r,kneeX+offset,kneeY,swing+offset,ankleY,n,col)
    }
    const heel=swing-4,width=side?11:8
    plaque(r,heel,ankleY-3,8,8,ink)
    plaque(r,heel,ankleY,width,5,ink)
    r(heel+1,ankleY-2,6,5,player?chocolate:deep)
    r(heel+1,ankleY-2,6,2,player?(near?leather:hide):fabric)
    r(heel+1,ankleY-2,6,1,player?light:rim)
    r(heel+2,ankleY,2,1,player?gold:rim)
    r(heel+1,ankleY+2,width-2,2,player?(near?leather:hide):'#4d4464')
    if(near) r(heel+width-4,ankleY+2,2,1,player?light:'#c0b5cf')
    r(heel,ankleY+4,width,1,ink)
  }
  leg(-1,!side);leg(1,true)
  ctx.save()
  ctx.translate(torsoX,bodyY)

  function arm(j:number,near:boolean) {
    const pole=!player&&j===-1
    const act=near&&j===1
    const gesturing=act&&(call||celebrate)
    const wave=gesturing?round(sin(age*13)*2):0
    const swing=side?round(gait*(near?-1:1)*(run?10:7)):0
    const a=side?(near?-2:4):j*8,b=28
    let u=side?a+swing+3:j*11,v=38-round((side?abs(swing*.5):j*gait*2))
    let ex=side?a+round(swing*.47)-1:j*10,ey=34
    if(pole) {
      u=shaftHand;v=33;ex=shaftHand+2;ey=36
    } else if(gesturing) {
      const up=ease(age/.12)
      u=round(u+(17+wave-u)*up);v=round(v+(19+wave-v)*up)
      ex=side?9:14;ey=30
    } else if(hold&&act) {
      u=round(u+((side?16:14)-u)*hold)
      v=round(v+(23+round(breath)-v)*hold)
      ex=side?9:12;ey=32
    } else if(crouch&&(act||!side)) {
      u=side?10+reach:j*6
      v=round(36-pet*(player?12:11)+sin(age*8)*1.35*pet)
      ex=side?10:j*12;ey=32
    } else if(side&&run) {
      ey=35;ex-=2;v-=4
    } else if(celebrate&&!side) {
      u=-15;v=27;ex=-13;ey=31
    }
    const color=near?fabric:deep
    for(let layer=0;layer<3;layer++) {
      const off=layer===2?-2:0, n=layer===0?7:layer===1?5:1,c=layer===0?ink:layer===1?color:near?lit:fabric
      stroke(r,a+off,b,ex+off,ey,n,c)
      stroke(r,ex+off,ey,round(u+(ex-u)*.2)+off,round(v+(ey-v)*.2),n,c)
    }
    r(a-1,b+1,3,1,near?rim:lit)
    const cx=round(u+(ex-u)*.32),cy=round(v+(ey-v)*.32)
    if(abs(u-ex)>abs(v-ey)){r(cx-1,cy-2,2,5,player?hide:lit);r(cx,cy-2,1,5,player?gold:rim)}
    else {r(cx-2,cy-1,5,2,player?hide:lit);r(cx-2,cy-1,5,1,player?gold:rim)}
    if(pole) {
      const slant=round(pet*5)
      stroke(r,u+slant,v-7,u-1,v+5,3,ink)
      stroke(r,u+slant,v-7,u-1,v+5,1,gold)
      r(u-2,v+4,3,1,light)
    }
    plaque(r,u-3,v-3,7,7,ink)
    plaque(r,u-2,v-2,5,5,player?hide:tan)
    r(u-2,v-2,4,3,player?leather:skin)
    r(u-2,v-2,3,1,player?gold:creamy)
    if(hold&&act){
      r(u-3,v,6,1,light);r(u-2,v-1,5,1,snow)
      r(u+2,v-2,2,2,light)
    } else if(gesturing||crouch) {
      r(u-3,v-1,2,2,skin)
      r(u+1,v-2,1,1,light)
    }
  }
  if(side&&player) arm(-1,false)
  if(player&&!back)flyingScarf(r,-7,23,run?1:move?.65:brake*.6,t)
  if(side&&player){
    ctx.save();ctx.translate(0,24-round(pet*2));pack(r,true);ctx.restore()
  }
  // Mantle and hem. The leg nearest the camera stays visible when crouched.
  const w=side?7:9,hem=(player?40:44)-round(pet*(player?5:8))
  for(let y=24;y<=hem;y++){
    const flare=round((y-24)/(hem-24)*(player?1:3))
    const edge=w+flare,x=-edge,wide=edge*2
    r(x-1,y,wide+2,1,ink)
    if(y===hem) continue
    r(x,y,wide,1,deep)
    r(x+2,y,wide-3,1,fabric)
    r(x+2,y,2,1,lit);r(x+wide-3,y,1,1,lit)
    if(y===hem-2)r(x,y,wide,1,player?lit:rim)
  }
  const mid=side?4:0
  if(!back) {
    r(mid-1,26,2,hem-26,deep)
    for(const j of [-1,1]){
      stroke(r,mid+j*4,27,mid+j,31,2,lit)
      r(mid+j*3-1,28,2,1,rim)
    }
    if(player){
      stroke(r,mid+4,26,mid-7,36,3,chocolate)
      stroke(r,mid+4,25,mid-7,35,1,leather)
      r(mid-2,30,3,3,ink);r(mid-2,30,2,2,gold)
      const belt=hem-6
      r(-w,belt,w*2,3,ink);r(-w,belt,w*2,2,hide)
      r(mid-1,belt-1,3,4,gold);r(mid,belt,1,2,chocolate)
      plaque(r,-w-1,belt,7,6,ink);r(-w,belt+1,5,4,hide)
      r(-w,belt+1,5,2,leather);r(-w+2,belt+2,1,2,gold)
    }else{
      r(mid-1,26,3,5,creamy)
      for(let j=31;j<hem-2;j+=4) {r(mid-3,j,1,2,gold);r(mid+2,j,1,2,gold)}
    }
  }
  if(back&&player){ctx.save();ctx.translate(0,24);pack(r,false);ctx.restore()}
  // Folded scarf, head tilt and front lapel.
  plaque(r,-10,20,21,8,ink)
  plaque(r,-9,21,19,6,scarfL)
  r(-8,23,17,3,scarf);r(-8,24,6,1,scarfH);r(-7,26,8,1,scarf)
  if(back&&player)flyingScarf(r,-4,25,run?.93:move?.57:.25,t)
  if(!side&&!back){
    r(-3,26,7,2,scarfL);r(-3,26,6,1,scarf)
    r(-1,27,3,3,ink);r(-1,27,2,2,gold);r(-1,27,1,1,snow)
  }
  ctx.save();ctx.translate(headX-torsoX,headY)
  head(r,pose,side,back,celebrate||crouch&&age>.22&&age%2.04<1.28)
  ctx.restore()
  if(!side&&player)arm(-1,true)
  if(!player) arm(-1,true)
  arm(1,true)
  ctx.restore();ctx.restore()
}
