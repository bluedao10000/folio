// Rain alley corgi. One ink square spans two map units. The pivot stays at ground level.
export type DogPose = {
  dir: 'left'|'right'|'up'|'down'
  action: 'idle'|'walk'|'run'|'sniff'|'sit'|'play'|'happy'|'shake'|'nuzzle'
  time: number
  phase: number
  age: number
}
type Sheet = readonly string[]
type Ink = (x:number,y:number,w:number,h:number,key:string)=>void
type Stamp = (sheet:Sheet,x:number,y:number,mirror?:boolean,lean?:number)=>void
const fur:Record<string,string> = {
  '#':'#20152b', c:'#61303a', b:'#994431', t:'#ca5a25', o:'#eb7524', h:'#ff9e32',
  l:'#ffd06a', g:'#fff0a2', W:'#fffff4', w:'#ffefcd', e:'#f6c899', s:'#ce8270', u:'#935665',
  p:'#ff8979', P:'#d95161', r:'#ab1636', R:'#f52e39', A:'#ff904a', y:'#f39a21', B:'#64152d',
  n:'#100e22', i:'#65343d', a:'#e6984d', v:'#9acbff', V:'#e0faff'
}
const ear = [
 '  ###',
 ' #loo##',
 ' #lootb#',
 '#hccpoob#',
 '#obPPpooh#',
 '#otPppphol#',
 '#otpppweho#',
 '#btewWwho#',
 ' #boohto#',
 '  #ttbc#'
]
const backEar = [
 '  ###',
 ' #lhl##',
 ' #hhoob#',
 '#lhootob#',
 '#hoootttl#',
 '#oootbttoh#',
 '#otttbotoh#',
 '#tootthho#',
 ' #thhhoo#',
 '  #oott#'
]
const front = [
 '       ###########',
 '    ##chllllglllhoc##',
 '  #cohhloooWllohhhoobc#',
 '  #oooohhhWWhhohhhooot#',
 ' #blhhhooWWWWWhhoohlhoo#',
 ' #toohleehWWWheetlhooot#',
 ' #oohhooooWWWhoohhhooob#',
 '#hohooooohWWWloooohhootb#',
 '#hoootooewWWWeoootooottc#',
 '#bottttoWWWWWWWeottttttc#',
 '#btesweWWWWWWWWWwewsettb#',
 '#swwWWWWWWWWWWWWWWWWwwes#',
 ' #ewwwWWWWWWWWWWWWWWwwe#',
 '  #ewwwwwwWWWWWWwwwwwe#',
 '   #seewwwwwwwwwwwees#',
 '     ccseeeewweeescc',
 '       ##ccccccc##'
]
const profile = [
 '       ###########',
 '    ##chllhhlllgllc#',
 '   #lhohhhhhooooWhob#',
 '  #lhlhoooohhhhoWWlob#',
 ' #ohoooohhhooohhWWWwo#',
 ' #htloohheeloohhWWWlo#',
 ' #boooohhhootooohWWoo#',
 '#btooohootootttohWWwtb#',
 '#btoootttttootoewWWWwo#',
 '#ctbtootttooteWWWWWWWWw#',
 '#btteeweeeeWWWWWWWWWWWWw#',
 '#sewWWWWWWWWWWWWWWWWWWwe#',
 ' #sewwwwWWWWWWWWWWWWWeec#',
 '  #eswwwWWWWWWWWWWWwwsc#',
 '   #seewwwwwwwwwwwesc#',
 '     ccseeeewweeescc',
 '       ##ccccccc##'
]
const sideHead = [
 '      #########',
 '    #chhlglghhhc#',
 '  #cotlhhhooooolhc#',
 ' #ohlohhhhhohhhohlc#',
 ' #lohhooohoohhhooWh#',
 ' #hhootooooholhhoWwh#',
 ' #oohoooooootootoWWwe#',
 '#coottothhootootoWWWWc##',
 '#btoottotttttootewWWWWWW#',
 '#cbbottttttttoowWWWWWWWW#',
 '#tootetttetteeWWWWWWWWwe#',
 '#ssewWWweeeeWWWWWWWWWwwe#',
 ' #ewwwWWWWWWWWWWWWWWwwsc#',
 '  #sseewwwWWWWWWWWWewsc#',
 '   #csseeeewwwwwweesc#',
 '     cccssseeeessucc#',
 '       ##ccccccc##'
]
const sniffHead = [
 '      ##########',
 '    ##hhhlgllhhoc#',
 '   #ohlhhoohoohhol#',
 '  #hloohhooohoohool#',
 ' #oohloohhoohhohhoo#',
 ' #thhloohoooohhohooh#',
 ' #ohhootoooohohloohoc#',
 '#toooootttootoolooowo#',
 '#btototohhhootttooowe#',
 '#boobtoootttttooooteww#',
 '#bsotteewwtttotteeeWWwe#',
 ' #sewwWWWWweeeewWWWWWww#',
 '  #sewwwWWWWWWWWWWWWWWw#',
 '   #eseewwwwWWWWWWWWWWe#',
 '     ccsseeewwwwwwwwee#',
 '       #cccsseeeeesssc#',
 '           ####cccccc#'
]
const back = [
 '       ###########',
 '    ##olllllglllholc#',
 '  #cohlhhhhhohohhhhoob#',
 '  #lhhhhohohhhhoohhhoot#',
 ' #olhhhhohoooohoohhhoob#',
 ' #thhhhoooohoohooohooob#',
 ' #looohoohoohooooohooot#',
 '#hhohohoooooooohooohoott#',
 '#toooooohooooooohooototb#',
 '#boooottootooootttottttb#',
 '#tobtoottotottottobtbctb#',
 '#esbtbtttbbbbbtbtbtbcsse#',
 ' #ewsccbbbbbbbbbbbcswee#',
 '  #ewwwwessuuusewwwwwe#',
 '   #seewwwwwwwwwwwees#',
 '     ccseeeewweeescc',
 '       ##ccccccc##'
]
const sideBody = [
 '      ##################',
 '    ##llhllhlllggllhhlwe##',
 '  ##lhohhhhhhhhhhhhhohWwwe#',
 ' #hhlhhhhhhoohohohhloWWWWWe#',
 ' #hoohhhhooooohooohhWWWWWWw#',
 '#loooooooohooooooolwWWWWWWWe#',
 '#hoooooohooooooohoowWWWWWWWe#',
 '#ooohhhoooooootoooeWWWWWWWWwe#',
 '#oohhoohototttototwewwWWWWwwe#',
 '#tohoooobtttttottbwwwwwwWwwes#',
 '#btootttbtttbbtttteewwwwwweet#',
 '#cssesttcbeeeeesttbtseewwess#',
 ' #ueeeebcsewwwesbtbteeewwsc#',
 '  #seesccsseeeescbseeeessc#',
 '   cccccccccccccccccccccc#'
]
const chest = [
 '     ###########',
 '   ##hhhewWWeoohc#',
 '  #loowWWWWWWWwoob#',
 ' #ohowWWWWWWWWWwoob#',
 ' #hotwWWWWWWWWWwetb#',
 '#hbowwwWWWWWWWWweetb#',
 '#otbweWWWWWWWWWeweot#',
 '#otuewwwwWWWWwwwesbo#',
 '#tbseewwwwWwwwweesbt#',
 '#bcesssewwwwweessbct#',
 ' #cssssseeeeesssscc#',
 '  #cccccsuuuscccc#',
 '    #############'
]
const rump = [
 '     ###########',
 '   ##hlhoohhhhlho#',
 '  #lohoohhoohhhoob#',
 ' #lhhhohooooohhhoob#',
 ' #hoohooootooohooot#',
 '#lhooooooottooooooob#',
 '#hoohooootttooohhoot#',
 '#oototttbtbtttbttttb#',
 '#bteewwwwscswwwwestb#',
 '#sewWWWWWwewWWWWWwes#',
 '#sewwwwwwesewwwwwwes#',
 ' #seewweesuseewwees#',
 '  #cessssucussssec#',
 '    #####   #####'
]
const leg = [
 ' #hotb#',
 ' #ootb#',
 ' #totc#',
 ' #ewes#',
 '#wWWwe#',
 '#Wewee#',
 ' #####'
]
const distantLeg = [
 ' #ttbc#',
 ' #bbbc#',
 ' #ssuc#',
 ' #eesu#',
 '#eeseu#',
 ' #####'
]
const haunch = [
 '   #ohhoob#',
 '  #hhoootob#',
 '  #hooooott#',
 ' #ohhoootobt#',
 ' #boootttbwwes#',
 ' #tooottbweewwe#',
 '  cbbbbbweweewe#',
 '   ###cc#######'
]
const beggingPaw = [
 '  ###',
 ' #www#',
 '#WpwWp#',
 '#wwwww#',
 '#wPPPw#',
 ' ePPPe#',
 ' #wee#',
 '  ###'
]
const eye = [
 ' nnn ',
 'nWWnn',
 'nWVnn',
 'niiiv',
 ' iaa#',
 '  ## '
]
const smile = [
 '  ### ',
 ' #   #',
 '#     '
]
const bell = [
 '  ccc',
 ' cyglc',
 '#ygWly#',
 '#yhlyo#',
 ' cbybc',
 '  ccc'
]
const round = Math.round
const sin = Math.sin
const pi = Math.PI

function drawTail(ink:Ink,x:number,y:number,dx:number,dy:number) {
  // The white tip trails the root, so wagging describes an arc.
  for(const edge of [true,false]){
    for(let n=0;n<=9;n++) {
      const t=n/9, width=(n>8?1:n<6?2:3)+(edge?1:0)
      const a=x+round(dx*t), b=y+round(dy*t-1.8*sin(pi*t))
      ink(a-width+1,b-width,2*width-1,2*width+1,edge?'#':t>.65?'e':'b')
      ink(a-width,b-width+1,2*width+1,2*width-1,edge?'#':t>.65?'w':'o')
      if(!edge)ink(a-width+1,b-width,2*width-1,width,t>.65?'W':'l')
    }
  }
}

export function drawDog(ctx:CanvasRenderingContext2D,pose:DogPose):void {
  const {dir,action,time}=pose
  // The scene emits wet footfalls at π/2 and 3π/2. At that instant a
  // leading paw finishes its swing and begins pushing against the street.
  const phase=pose.phase-pi*.5+(dir==='left'||dir==='up'?pi:0)
  const age=Math.max(0,pose.age)
  const side=dir==='right'||dir==='left', rear=dir==='up'
  const run=action==='run', travel=run||action==='walk', sniff=action==='sniff'
  const play=action==='play', sit=action==='sit', rub=action==='nuzzle'
  const happy=action==='happy', shake=action==='shake'
  const excited=happy||play||rub
  const wag=sin(time*(excited?19:travel?14:9))
  const twitch=sin(age*43)*Math.min(1,age*10)*Math.max(0,1-age/1.25)
  const leap=happy?Math.max(0,sin(age*10))*Math.max(0,1-age/1.6)*6:0
  const bounce=travel?-(run?2.5:1.2)*Math.abs(sin(phase)):0
  const hop=round(-leap)
  const breath=round(.59*sin(time*4.8))
  const settle=Math.min(1,age*6)
  const ease=settle*settle*(3-2*settle)
  const hips=round((sit?2:play?-2:0)*ease+bounce)
  const lean=shake?round(twitch*2):0
  const bob=breath+(rub?round(1.5*sin(age*9)):0)
  const chin=round((sniff?7+sin(time*12):play?5+sin(age*9):rub?2:sit?-1:0)*ease)
  const dx=shake?round(twitch*4):rub?round(2*sin(age*10)):travel&&!side?round(sin(phase)):0
  const leanIn=side?round((sniff?1:rub?2:play?1:0)*ease):0
  const asking=sit&&age%4.1>.65&&age%4.1<1.74
  const halfBlink=(time+1.12)%3.7<.11
  const shakeOff=shake&&age<1.04
  const pleased=happy||rub||shakeOff
  ctx.save()
  ctx.scale(dir==='left'?-2:2,2)
  ctx.translate(0,hop)
  const ink:Ink=(x,y,w,h,k)=>{
    ctx.fillStyle=fur[k]!
    ctx.fillRect(x,y,w,h)
  }
  const stamp:Stamp=(sheet,x,y,mirror=false,slant=0)=>{
    for(let row=0;row<sheet.length;row++){
      const pixels=sheet[row]!
      const off=slant?round((1-row/sheet.length)*slant):0
      for(let i=0;i<pixels.length;){
        const key=pixels.charAt(i)
        let end=i+1
        while(end<pixels.length&&pixels.charAt(end)===key)end++
        if(key!==' ')ink(x+(mirror?-end:i)+off,y+row,end-i,1,key)
        i=end
      }
    }
  }
  const legCycle=(isFront:boolean,isNear:boolean)=>{
    const p=phase+(isFront===isNear?0:pi)+(isFront?0:.38)
    const stride=travel?round((run?5.7:3.6)*Math.cos(p)):0
    const lift=travel?round((run?3:2)*Math.max(0,-sin(p))):0
    return {stride,lift}
  }
  function limb(frontLeg:boolean,near:boolean) {
    const {stride,lift}=legCycle(frontLeg,near)
    const raised=happy&&frontLeg&&hop<0?2:0
    if(side){
      const slide=play&&frontLeg?round(3*ease):sit&&!frontLeg?3:stride
      const x=(frontLeg?9:-11)+(near?0:3)+slide-3
      stamp(near?leg:distantLeg,x,-(near?7:8)-lift-raised,false,-round(slide*.6))
    }else{
      const x=(near?6:-6)-3
      const visible=frontLeg!==rear
      const y=(visible?-7:-9)+round(stride*.36)*(rear?-1:1)-lift-raised
      stamp(visible?leg:distantLeg,x+(near?1:-1)*(visible?0:sit?2:1),y)
    }
  }
  function head(hx:number,hy:number,away:boolean,profileView:boolean) {
    const lift=excited||run||sniff
    const twitchEar=(time+.19)%3.9<.23
    const yaw=shakeOff?round(5*twitch):rub?round(2*sin(age*10)):0
    const tilt=sit&&sin(age*2.4)>.1?2:0
    const flatten=run?3:rub?2:sniff?1:0
    const pureSide=profileView&&!(sit||(action==='idle'&&age%5.5>3.5))
    const leftEar=away?backEar:ear
    const rightEar=away||profileView?backEar:ear
    if(!pureSide)stamp(leftEar,hx-1,hy-6+flatten+tilt+(twitchEar?1:0),false,yaw-flatten-(twitchEar?2:0))
    stamp(rightEar,hx+(pureSide?19:26),hy-6+flatten-(lift?1:0),true,yaw+(profileView?-1:flatten))
    const noseDown=sniff&&chin>3
    const face=away?back:!profileView?front:!pureSide?profile:noseDown?sniffHead:sideHead
    stamp(face,hx,hy)
    if(away)return
    if(pureSide){
      stamp(leftEar,hx+1,hy-5+flatten,false,yaw-flatten-(twitchEar?3:1))
      ink(hx+3,hy+3+flatten,6,2,'o')
      ink(hx+8,hy+2+flatten,2,2,'h')
    }
    for(const index of pureSide?[0]:[0,1]){
      const ex=hx+(pureSide?15:profileView?(index?20:10):(index?18:6))
      const ey=hy+6+(noseDown?2:0)+(index?0:tilt?1:0)
      if(pleased)stamp(smile,ex-3,ey+2)
      else if(halfBlink)ink(ex-2,ey+3,5,1,'#')
      else stamp(eye,ex-2,ey)
      ink(ex-2,ey-1,3,1,'l')
      ink(ex-1,ey-2,2,1,'g')
      if(!sniff)ink(ex-2,ey+5,3,1,'p')
    }
    const nose=hx+(pureSide?(noseDown?21:23):profileView?16:12)+(noseDown?round(sin(time*12)):0)
    const ny=hy+(noseDown?13:pureSide?8:10)
    ink(nose-2,ny,5,2,'n');ink(nose-1,ny+2,3,1,'n');ink(nose-1,ny,2,1,'v')
    if(sniff)return
    if(pureSide){
      ink(nose-1,ny+2,1,2,'c')
      ink(nose-4,ny+3,4,1,'c')
      ink(nose-5,ny+2,1,1,'b')
      if(run||excited){
        ink(nose-4,ny+4,4,2,'c')
        ink(nose-3,ny+4,2,3,'P')
        ink(nose-3,ny+5,2,1,'p')
      }
      return
    }
    ink(nose-3,ny+2,1,1,'b');ink(nose-2,ny+3,2,1,'c');ink(nose+1,ny+3,2,1,'c');ink(nose+3,ny+2,1,1,'b')
    if(run||excited||sit){
      ink(nose-2,ny+3,5,2,'c');ink(nose-1,ny+3,3,3,'P')
      ink(nose-1,ny+4,3,1,'p');ink(nose-1,ny+3,1,1,'w')
    }
  }
  if(side){
    drawTail(ink,-13+lean,-14+hips,-7+round(wag*1.1),-6+round(wag*(excited?5:3)))
    limb(false,false);limb(true,false)
    stamp(sideBody,-16+lean,-20+hips)
    limb(false,true)
    if(!asking)limb(true,true)
    // Let the upper legs merge into the haunch and the white bib.
    const backLift=legCycle(false,true).lift
    const forwardLift=legCycle(true,true).lift
    if(sit)stamp(haunch,-15,-8)
    else{
      ink(-13,-8-backLift,4,3,'t')
      ink(-12,-7-backLift,3,2,'o')
    }
    ink(8,-8-forwardLift,4,3,'w')
    const neck=-11+round(bounce*.5)+round(chin*.25)
    ink(2,neck-5,4,5,'B');ink(4,neck-3,11,5,'B')
    ink(3,neck-4,3,3,'r');ink(3,neck-3,11,3,'r')
    ink(4,neck-3,10,3,'R');ink(6,neck-2,7,1,'A')
    stamp(bell,10+(travel?round(sin(phase)):0),neck)
    if(asking)stamp(leg,11,-9+round(sin(age*11)),false,-3)
    head(dx+leanIn-1,-26+chin+round(bounce)+bob,false,true)
  }else{
    const y=-19+round(bounce)+(sit?2:0)
    if(!rear)drawTail(ink,6,y+5,6+round(wag*3),-6+round(wag*3))
    limb(rear,false);limb(rear,true)
    stamp(rear?rump:chest,-10+lean,y+3)
    limb(!rear,false)
    if(!asking||rear)limb(!rear,true)
    for(const j of [-6,6]){
      ink(j-2,-7,5,2,rear?'e':'w')
      ink(j-1,-6,3,2,'w')
    }
    const neck=-11+round(bounce)+round(chin*.15)
    ink(-10,neck-4,21,4,'B');ink(-9,neck-4,19,4,'r')
    ink(-8,neck-4,17,3,'R');ink(-7,neck-3,14,1,'A')
    ink(-7,neck,15,1,'B')
    if(!rear)stamp(bell,-3,neck-1)
    if(asking&&!rear)stamp(beggingPaw,4,-10+round(sin(age*11)))
    head(dx-12,-27+round(bounce)+chin+bob,rear,false)
    if(rear)drawTail(ink,lean,-9+round(bounce),round(wag*7),-5+round(wag*1.5))
  }
  ctx.restore()
}
