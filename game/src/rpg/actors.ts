// Original two-pixel sprites. The origin is the ground contact, independent of gait.
export type Person = 'player' | 'keeper' | 'mio' | 'captain' | 'traveler' | 'dog';
export type Facing = 'up' | 'down' | 'left' | 'right';
export type Mood = 'idle'|'wave'|'dash'|'happy'|'sniff';
type Paint = (x:number,y:number,w:number,h:number,col:string)=>void;
type MapInk = Record<string,string>;
const ink='#160f24', deep='#492137', shade='#704050', leather='#9e4c2b', copper='#d5823d';
const gold='#f4aa40', glint='#ffe695', white='#fff2ce', skin='#ffce99', blush='#ee8b73', tan='#c46a4b';
const indigo='#1d213d', grey='#373453', blue='#235584', indigoLight='#4c6994', ice='#9fe9ee';
const swatches={
  player:   ['#482339','#793930','#ae5133','#e38742','#ffc76f','#174554','#237181','#4fa89a','#a22345','#f6473c','#ff9960','#138d88'],
  keeper:   ['#453a66','#7973a1','#a9b1cb','#d9ecf9','#fffff1','#213975','#3165ae','#6daddb','#77499c','#b599da','#ebcef8','#3c87b1'],
  mio:      ['#361c32','#602735','#974036','#cc6436','#edaa4f','#242d63','#345889','#5e96b4','#bd6230','#ffb336','#ffdc75','#4d8158'],
  captain:  ['#401932','#7f1c36','#ad2b30','#ee5434','#ff9a58','#424968','#b1bad1','#f8f2dc','#662034','#d8453c','#ff895d','#328aa6'],
  traveler: ['#19152b','#30233f','#454266','#6b5a82','#a0889b','#1a223a','#2b3658','#43547b','#123952','#1a727a','#64bca2','#7d5367']
};
const fringe=[
 '       1111111       ',
 '     11333333211     ',
 '    1333444333321    ',
 '  11343433333333211  ',
 '  13333323323333221  ',
 ' 1233332233233323321 ',
 ' 1223222332322332321 ',
 '12332223222332232221 ',
 '12222233221321132221 ',
 '1222233221131 112221 ',
 '122222321 11    1221 ',
 ' 1221           1121 ',
 ' 121             121 ',
 ' 121             11  ',
 '  11                 '
];
const turned=[
 '       1111111       ',
 '     11333333211     ',
 '    1333444333321    ',
 '  11343433333333211  ',
 '  13333323323333221  ',
 ' 1233332333333332321 ',
 ' 1223322332322332321 ',
 '12332223322332233221 ',
 '12222323321322113221 ',
 '122322232211211 1121 ',
 '12222332211 11    11 ',
 ' 122223221           ',
 ' 122222121           ',
 ' 122212111           ',
 '  1211               ',
 '  11                 '
];
const rear=[
 '       1111111       ',
 '     11333333211     ',
 '    1333444333321    ',
 '  11343433333333211  ',
 '  13333323323333221  ',
 ' 1233333233333333321 ',
 ' 1232333332322332321 ',
 '12332223222332333221 ',
 '12233223223332232221 ',
 '12222332222322213221 ',
 '12232232222232222221 ',
 '12222222232212222221 ',
 ' 122122322222221221  ',
 '  1222122222221221   ',
 '   12122122212211    ',
 '    111211211211     ',
 '      11  11 11      '
];
const pupFront=[
 '     ##     ##     ',
 '    #oO#####Oo#    ',
 '   #oBOOoooOOBB#   ',
 '   #oBBooWoOOBB#   ',
 '   #oOooWWWooBO#   ',
 '  #OooOOOWOOOooO#  ',
 '  #Ooo#OOWOO#ooO#  ',
 '  #OOOeOWWWOeOOO#  ',
 '  #OBOWWW#WWWOBB#  ',
 '   #BWWWW#WWWWB#   ',
 '    #OOWWWWWOO#    ',
 '    #rRRRRRRRr#    ',
 '    #BrRRGRRrB#    ',
 '    #oBOWWWOBo#    ',
 '    #OOWWWWWOO#    ',
 '    #BoWwWwWoB#    ',
 '     ##O###O##     '
];
function tiles(r:Paint,grid:string[],colors:MapInk,x:number,y:number){
 for(let i=0;i<grid.length;i++){
  const row=grid[i]!;
  for(let j=0;j<row.length;){
   const k=row.charAt(j);let end=j+1;
   while(end<row.length&&row.charAt(end)===k)end++;
   const col=colors[k];if(col)r(x+j,y+i,end-j,1,col);
   j=end;
  }
 }
}
function dog(r:Paint,dir:Facing,step:number,time:number,bob:number,mood:Mood){
 const c:MapInk={'#':ink,B:'#713337',O:'#bf602b',o:'#ffad50',W:white,w:'#dca881',r:'#a72a39',R:'#f64b3b',G:gold,e:time%3800<126?'#bf602b':'#2a111f'};
 const cheer=mood==='happy'||mood==='wave',sniff=mood==='sniff';
 const wag=Math.round((cheer?3:2)*Math.sin(time*(cheer?.027:.012)));
 const nod=sniff?Math.round(Math.sin(time*.02)):0;
 // The nose dips to the ground while the rump stays at the walking height.
 if(sniff&&dir!=='up'){
  const side=dir==='right'||dir==='left';
  if(side){
   tiles(r,[
    ' ###                 ',
    ' #W#                 ',
    ' #W#                 ',
    ' #Oo######           ',
    '  #Ooooooo##         ',
    '  #oOOOoOOOo##       ',
    '  #OOOOWWOOoOr#      ',
    '  #OBOWWWWOOORR#     ',
    '  #BOWwwwwwWwRr#     ',
    '  #Oow####wwOw#      ',
    '   #Ww#   #WW#       ',
    '   #WW#   #WW#       ',
    '   ####   ####       '
   ],c,-12,28);
   r(-4,32,11,6,ink);r(-4,32,9,5,c.O!);r(-2,34,6,3,c.W!);
   r(0,32,4,5,c.r!);r(0,33,3,3,c.R!);r(0,35,2,2,gold);
   tiles(r,[
    '  ##      ##   ',
    '  #o######o#   ',
    ' #oOooooooO#   ',
    ' #OBooOoOoO#   ',
    ' #OOOoOWWooO#  ',
    ' #BoO##OW##O#  ',
    '  #BOWWWWWWB#  ',
    '   #WWWWWW##   ',
    '    ##WWW###   ',
    '      ####     '
   ],c,0,30+nod);
   r(9,37+nod,3,2,ink);r(10,37+nod,1,1,'#a78b81');
  }else{
   r(-6,25,13,15,ink);r(-5,26,11,12,c.O!);r(-5,37,10,2,c.W!);
   r(-4,25,8,2,c.o!);r(-7,28,14,3,c.r!);r(-6,29,12,1,c.R!);
   for(const j of [-1,1]){r(j*6-2,36,5,5,ink);r(j*6-1,37,3,3,white)}

   r(2+wag,23,5,8,ink);r(3+wag,24,3,6,c.o!);r(3+wag,24,3,2,c.W!);
   const noseX=Math.round(2*Math.sin(time*.009));
   tiles(r,pupFront.slice(0,11),c,-9+noseX,28+nod);
   for(const j of [-1,1]){
    r(noseX+j*4-1,34+nod,3,2,c.O!);r(noseX+j*4-1,35+nod,3,1,ink);
   }
   r(noseX-2,36+nod,5,2,c.W!);r(noseX-1,37+nod,3,2,ink);
   r(noseX-1,37+nod,1,1,'#98857a');
  }
  return;
 }
 if(dir==='right'||dir==='left'){
  const side=[
   '               ##    ##  ',
   '              #oO####oO# ',
   '              #oBOoooOO# ',
   '              #OBOWWWOO# ',
   '             #OOoOOoWOO# ',
   '             #OooO#oWWo# ',
   '             #OooOeOWWW##',
   '             #OBOWWWWW#B#',
   '    ##########BOOWWWWWw# ',
   '   #ooOOOOoOOrRRRwwwww#  ',
   '  #OooOOOWWOOBrRRG###   ',
   '  #OoOOWWWWWOOwWWW#     ',
   '  #BOOWWWWWWWWWWWw#     ',
   '   #BOWWwwwwwwWWW#      ',
   '    #Bww######ww#       '
  ];
  r(-13,27+wag,4,6,ink);r(-12,28+wag,2,5,white);
  r(-12,31+wag,5,4,ink);r(-11,31+wag,4,3,c.O!);
  r(-10,32+Math.min(wag,0),4,4,ink);r(-10,32+Math.min(wag,0),3,3,c.O!);
  tiles(r,side,c,-12,23+bob);
  if(cheer){
   r(5,28+bob,3,2,c.o!);r(6,28+bob,2,1,ink);r(5,29+bob,1,1,ink);r(8,29+bob,1,1,ink);
   r(8,31+bob,3,3,ink);r(9,31+bob,1,2,'#ff746e');
   r(4,30+bob,2,1,blush);
  }
 }else{
  if(dir!=='up'){
   r(4,33+Math.min(wag,0),6,4,ink);r(5,34+Math.min(wag,0),4,2,c.O!);
  r(8,30+wag,4,6,ink);r(9,31+wag,2,4,white);r(8,34+wag,2,1,c.O!);
  }
  if(dir==='up'){
   tiles(r,['    ##     ##    ','   #oO#####Oo#   ','   #oOOoooOoo#   ','   #ooOOooOoo#   ','  #OooOOOoOooO#  ','  #OOoOoOoOOoO#  ','  #BOOoOoOOOOB#  ','  #BOOooooOOOB#  ','   #BOOOOOOOB#   ','    #BBBBBBB#    ','    #rRRRRRr#    ','   #OoOOOOOoO#   ','   #OOooooOOO#   ','   #BOOoooOOB#   ','    #BwwwwwB#    ','     #######     '],c,-8,21+bob);
   const tail=sniff?26+nod:29;
   r(-2+wag,tail,5,36-tail,ink);r(-1+wag,tail+1,3,35-tail,white);r(-1+wag,tail+4,3,32-tail,c.O!);
  }else {
   tiles(r,pupFront,c,-9,20+bob);
   for(const j of [-1,1]){
    if(cheer){
     r(j*4-1,26+bob,3,3,c.O!);r(j*4-1,27+bob,2,1,ink);
     r(j*4-2,28+bob,1,1,ink);r(j*4+1,28+bob,1,1,ink);
    }else if(time%3800<126){r(j*4-1,26+bob,2,2,c.O!);r(j*4-1,28+bob,2,1,ink)}
    else {r(j*4-1,26+bob,2,3,ink);r(j*4-1,26+bob,1,1,white)}
    r(j*6-1,29+bob,2,1,blush);
   }
   r(-1,28+bob,3,1,ink);r(0,29+bob,1,1,ink);
   if(cheer||Math.sin(time*.006)>.2){r(-1,30+bob,3,1,c.B!);r(0,30+bob,1,2,'#fa6362')}
   r(-1,32+bob,3,2,gold);r(0,32+bob,1,1,glint);
  }
 }
 const side=dir==='right'||dir==='left';
 for(const j of [-1,1]){
  const x=j*(side?5:3)-2+(side?step*j:0),y=37+(step*j>0?-1:0);
  if(cheer&&side&&j===1){
   const paw=34+bob+Math.round(Math.sin(time*.02));r(4,paw,7,4,ink);r(5,paw+1,5,2,white);
   continue
  }
  if(cheer&&!side&&dir==='down'){
   const paw=33+bob+Math.round(j*Math.sin(time*.02));
   r(j*6-2,paw-1,5,5,ink);r(j*6-1,paw,3,3,white);r(j*6,paw+1,1,1,blush);
  }
  r(x,y,5,4,ink);r(x+1,y,3,3,white);r(x+2,y,2,1,c.O!);
 }
}
export function drawPerson(ctx:CanvasRenderingContext2D, who:Person, x:number, y:number, dir:Facing, walking:boolean, time:number,mood:Mood='idle'):void{
 const dash=mood==='dash'&&who==='player',happy=mood==='happy',wave=mood==='wave';
 const phase=time*(dash?.025:.014)+(who==='player'?0:who.length*2.2);
 const sway=walking||dash?Math.sin(phase):0,step=Math.round(sway),side=dir==='right'||dir==='left',back=dir==='up';
 const rest=Math.sin(time*.0036+who.length);
 const smileBeat=Math.sin(time*.015+who.length);
 const bob=happy?Math.round(smileBeat):walking||dash?(Math.abs(sway)>.65?-1:0):(rest>.68?-1:0);
 const salute=Math.round(2*Math.sin(time*(who==='captain'?.016:.012)+who.length));
 const breeze=Math.round(Math.sin(time*.005+who.length));
 const activeArm=(j:number)=>happy||wave&&(side?j===1:j===(who==='mio'?-1:1));
 ctx.save();
 ctx.translate(Math.round(x),Math.round(y));ctx.scale(dir==='left'?-2:2,2);ctx.translate(0,-41);
 const r:Paint=(u,v,w,h,c)=>{
  ctx.fillStyle=c;
  // A stepped silhouette rather than a rotated bitmap keeps the dash pixel-aligned.
  if(dash&&v<34){
   if(v+h<18){
    ctx.fillRect(u+(side?6:0),v+(side?3:back?1:4),w,h);
   }else for(let i=0;i<h;i++){
    const row=v+i;
    const lean=side?Math.min(6,Math.max(0,Math.round((34-row)/3))):0;
    const sink=row<18?(side?3:back?1:4):row<29?1:0;
    ctx.fillRect(u+lean,row+sink,w,1)
   }
  }else ctx.fillRect(u,v,w,h)
 };
 r(-11,39,22,3,'#06081966');r(-8,38,16,1,'#06081944');r(-7,42,14,1,'#06081933');r(-6,39,12,2,'#10071b66');
 if(who==='dog'){dog(r,dir,step,time,bob,mood);ctx.restore();return}
 const pal=swatches[who];
 const [hair,h1,h2,h3,h4,c1,c2,c3,a1,a2,a3,iris]=pal as [string,string,string,string,string,string,string,string,string,string,string,string];
 const colors:MapInk={1:hair,2:h1,3:h2,4:h4};
 const player=who==='player',keeper=who==='keeper',post=who==='mio',captain=who==='captain',formal=who==='traveler';
 const flutter=Math.round(Math.sin((walking||dash?phase:time*.005)+2)*(walking||dash?2:1));
 // Separate foot contacts keep the leading boot planted as its counterpart lifts.
 for(const j of [-1,1]){
  const swing=Math.round(j*sway*(side?(dash?4:3):1)),lift=j*step<0?(dash?3:2):0;
  const u=side?-4+Math.round(j*1.25+swing*1.16):j*4-3,v=35-lift;
  r(u,30,6,9-lift,ink); r(u+1,31,4,6-lift,c1);r(u+1,31,2,4,c2);
  r(u,v,side?8:6,6,ink);r(u+1,v+1,4,4,formal?indigo:shade);
  r(u+1,v,4,1,keeper?glint:player?copper:indigoLight);
  r(u+1,v+3,side?6:4,1,keeper?white:formal?grey:leather);
  if(!back)r(u+3,v+2,2,1,keeper?gold:copper);
 }
 ctx.translate(0,bob);
 // Collar under the hair stays visible from the rear, including at peak stride.
 r(-5,14,11,6,ink);r(-4,15,9,5,player?a1:c1);
 if(back&&player){r(-7,17,14,2,a2);r(-5,18,4,1,a3)}

 // Long hair, mantle and the near/far surfaces of the field bag.
 if(keeper||post||captain){
  for(const j of [-1,1]){
   const u=j*(keeper?9:8)-3;
   r(u,10,6,keeper?18:13,ink);r(u+1,10,4,keeper?17:12,h1);
   r(u+1,13,2,11,h2);r(u+2,15,1,4,h4);
   if(keeper){const offset=walking?step:breeze;
    r(u+1+offset,24,5,6,ink);r(u+2+offset,24,3,5,h2);r(u+2+offset,25,1,3,h4);
    r(u+2+offset,29,2,2,h1);r(u+2+offset,29,1,1,h3)}
  }
 }
 if(side&&(player||post)){
  r(-11,19,9,13,ink);r(-12,22,7,8,ink);r(-11,21,6,9,leather);r(-10,21,5,2,copper);
  r(-11,25,5,2,shade);r(-10,25,2,2,gold);r(-9,25,1,1,glint);r(-11,28,3,1,copper)
 }
 function scarfTail(){
  if(dash){
   const thread:Paint=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
   for(let i=0;i<24;i++){
    const v=20+Math.round(1.8*Math.sin(i*.37-time*.024))-Math.round(i/5);
    const u=-3-i;
    thread(u,v,1,6,ink);thread(u,v+1,1,3,a2);thread(u,v+1,1,1,a3);thread(u,v+4,1,1,a1);
    if(i<14){const v2=23+Math.round(Math.sin(i*.42-time*.024));thread(u,v2,1,4,ink);thread(u,v2+1,1,2,a1)}
   }
   return
  }
  const y0=18+flutter;
  r(-14,y0,8,5,ink);r(-11,19,6,5,ink);
  r(-14,y0+1,6,3,a2);r(-13,y0+1,4,1,a3);r(-11,y0+3,5,2,a1);
  r(-10,20,6,3,a2);r(-9,20,4,1,a3);r(-12,23,6,4,ink);r(-12,24,5,2,a1);
 }
 if(player)scarfTail();
 // Tailored coat, with the sleeve nearest the viewer drawn last in profile.
 function liftedArm(j:number){
  // Visible palms, bent sleeves and a slow swivel about the elbow.
  const beat=happy?Math.round(1.4*smileBeat):salute;
  const shoulder=side?1:j*6,elbow=(side?8:11)*j;
  const hand=(side?15:13)*j+beat;
  const wrist=18+Math.round(beat*.5);
  for(let i=0;i<=5;i++){
   const u=Math.round(shoulder+(elbow-shoulder)*i/5);
   r(u-2,20,5,6,ink);r(u-2,21,5,3,c2);r(u-2,21,5,1,c3);
  }
  for(let i=0;i<4;i++){
   const u=elbow+Math.round((hand-elbow)*i/3);
   const v=23+Math.round((wrist-23)*i/3);
   r(u-3,v-2,6,5,ink);r(u-2,v-2,4,4,c1);r(u-2,v-2,3,3,c2);r(u-2,v-2,1,3,c3)
  }
  for(let i=0;i<5;i++){
   const u=elbow+Math.round((hand-elbow)*i/4);
   const v=23+Math.round((wrist-23)*i/4);
   r(u-2,v,4,2,c2);r(u-2,v,1,1,c3)
  }
  r(hand-3,wrist-1,6,3,ink);r(hand-2,wrist,4,1,formal?white:gold);
  r(hand-2,wrist-6,4,2,ink);r(hand-3,wrist-5,6,5,ink);
  r(hand-2,wrist-5,4,4,player?leather:tan);r(hand-1,wrist-5,3,3,player?copper:skin);
  r(hand-1,wrist-5,2,1,player?gold:white);r(hand-3,wrist-3,1,2,skin);
 }
 const arm=(j:number,near:boolean)=>{
  if(activeArm(j))return;
  const u=side?(near?-3:2)+Math.round(sway*(near?-3:3)):j*8-3;
  const v=side?(near?22:21):21-Math.round(j*sway*2);
  if(side){
   const ax=near?-2:3;
   for(let i=0;i<6;i++){
    const q=ax+Math.round((u-ax)*i/5);
    r(q,21+i,6,2,ink);
    r(q+1,21+i,4,1,near?c1:indigo);
   }
  }else{r(u,21,6,9,ink);r(u+1,21,4,7,c1)}

  r(u,v,6,9,ink);r(u+1,v,4,7,near?c2:c1);r(u+1,v,2,4,near?c3:c1);
  r(u+1,v,1,1,ink);r(u+3,v+2,1,1,c3);
  if(keeper||captain){r(u+1,v+1,4,1,gold);r(u+1,v+1,2,1,glint)}
  if(player){r(u+1,v+3,4,2,leather);r(u+1,v+3,2,1,copper)}
  r(u,v+6,6,2,c1);r(u+1,v+6,4,1,keeper||captain?gold:post?gold:indigoLight);
  r(u,v+8,6,3,ink);r(u+1,v+10,4,2,ink);r(u+1,v+8,4,2,player?leather:tan);
  r(u+2,v+10,2,1,player?shade:tan);r(u+1,v+8,3,1,player?copper:skin);r(u+2,v+9,2,1,player?leather:skin)
 };
 if(side)arm(-1,false);else{arm(-1,true);arm(1,true)}
 r(-7,17,14,15,ink);r(-6,19,12,12,c1);r(-5,20,10,9,c2);
 r(-5,23,2,5,c3);r(4,23,1,4,c3);
 if(keeper||post||formal){
  const hem=keeper?37:34;
  for(let i=29;i<hem;i++){
   const w=7+Math.floor((i-29)/(keeper?2:3));
   r(-w,i,w*2,1,ink);r(-w+1,i,w*2-2,1,c1);
   r(-w+2,i,3,1,c2);r(2,i,2,1,c2);
   if(keeper){r(-w+3,i,1,1,c3);r(-1,i,2,1,c3);r(w-3,i,1,1,c3)}
   if(i===hem-2)r(-w+1,i,w*2-2,1,keeper?gold:post?indigoLight:c2);
   if(i===hem-1)r(-w,i,w*2,1,ink);
  }
  if(keeper){
   for(const j of [-6,-3,0,3,6]){r(j,34,1,1,white);r(j,36,1,2,gold)}
   r(-7,37,14,1,white);r(-8,38,16,1,ink);
   r(-2,29,5,1,c1);r(-1,30,3,2,gold);r(0,30,1,1,glint)
  }
 }else{r(-7,29,14,5,ink);r(-6,29,12,4,c2);r(-6,32,12,1,c3);r(-1,30,2,4,c1);
  r(-7,33,2,1,ink);r(5,33,2,1,ink);if(!back)r(2,30,2,1,c1)}
 if(!back){
  const x0=side?3:0;
  r(x0-2,21,5,6,keeper?ice:formal?white:indigo);
  r(x0-1,22,3,4,formal?c1:white);
  if(post||player){
   for(let i=0;i<10;i++){r((side?5:4)-i,20+i,3,2,shade);r(5-i,20+i,1,1,copper)}
  }
  if(formal||captain){
   for(const j of [-1,1]){
    for(let i=0;i<3;i++){
     r(x0+j*(4-i),21+i,2,2,captain?indigo:indigoLight);
     r(x0+j*(4-i),21+i,1,1,captain?blue:grey)
    }
    r(x0+j*4,25,1,1,gold);
   }
   r(x0,22,1,5,a2);r(x0-1,22,3,2,a1)
  }
  r(-6,28,12,2,ink);r(-6,28,12,1,keeper?gold:leather);
  r(x0-1,27,3,3,gold);r(x0,28,1,1,deep);
  if(post||player){
   r(-8,27,6,6,ink);r(-7,28,4,4,leather);r(-7,28,4,1,copper);r(-6,29,2,1,gold)
  }
 }
 if(back&&(player||post)){
  r(-7,19,14,14,ink);r(-6,20,12,12,shade);r(-6,20,12,10,leather);
  r(-6,22,12,2,copper);r(-6,25,12,1,deep);r(-5,27,10,4,copper);
  r(-4,28,8,3,leather);
  for(const j of [-4,3]){r(j,21,2,10,shade);r(j,25,2,2,gold);r(j,25,1,1,glint)}
  r(-8,19,16,4,ink);r(-7,19,14,3,'#9c7d68');r(-7,19,14,1,white);
  r(-5,19,2,3,leather);r(3,19,2,3,leather);
 }
 if(back&&(formal||captain||keeper)){
  if(captain){
   r(-6,19,12,6,indigo);r(-5,20,10,4,blue);r(-4,21,8,2,indigoLight);r(-4,23,8,1,white);
   r(-6,29,12,2,deep);r(-5,29,10,1,leather)
  }else if(keeper){
   r(-5,20,10,8,c1);r(-4,20,8,7,c2);
   for(let i=0;i<4;i++)for(const j of [-1,1])r(j*(3-i),23+i,1,1,gold);
  }else {r(-5,20,10,2,c3);r(0,22,1,10,c1);r(-5,28,10,1,c1)}
 }
 if(side)arm(1,true);
 if(!formal&&!back){
  r(-7,17,15,5,deep);r(-6,18,13,3,a2);r(-5,20,10,1,a1);
  if(player){r(-6,19,6,1,a3);r(-6,20,4,3,a2);r(-5,22,3,1,a1)}
  else{r(side?3:-1,20,3,3,gold);r(side?4:0,21,1,1,glint)}
 }
 if(happy||wave){
  for(const j of [-1,1])if(activeArm(j)&&(!side||j===1))liftedArm(j)
 }
 // Eyes are in the face layer. Forelocks are composited over the brows.
 if(!back){
  const u=side?-5:-9;
  r(u,6,side?15:18,11,ink);r(u+1,15,side?13:16,3,deep);
  r(side?0:-5,17,side?7:10,2,deep);r(u+1,7,side?13:16,9,tan);
  r(side?-1:-7,9,side?10:14,7,skin);r(side?0:-5,15,side?8:10,2,skin);
  r(side?1:-4,17,side?6:8,1,'#ffad80');
  if(side){r(9,13,2,3,ink);r(9,13,1,2,skin);r(-2,13,2,2,tan)}
  const blink=(time+who.length*533)%3850<128;
  if(dash&&side){r(4,10,2,1,deep);r(6,11,2,1,deep)}
  if(!side){r(-7,10,3,1,h1);r(4,10,3,1,h1)}
  for(const u0 of (side?[5]:[-6,3])){
   if(happy){
    r(u0,12,3,1,ink);r(u0-1,13,1,1,ink);r(u0+3,13,1,1,ink);r(u0,14,3,1,blush)
   }else if(blink)r(u0,13,3,1,ink);
   else{
    r(u0,11,3,4,ink);r(u0+(side?1:0),13,2,2,iris);
    r(u0+1,11,1,1,white);if(keeper||post)r(u0-1,11,5,1,ink);
    r(u0+1,12,1,1,white)
   }
   r(u0-1,15,3,1,blush);
   if(happy)r(u0,15,2,1,'#ff745f');
  }
  if(happy||wave){
   const u1=side?7:0;
   r(u1-2,15,4,1,deep);r(u1-1,16,2,1,happy?'#d14b59':deep)
  }else r(side?7:-1,16,2,1,tan);
 }
 tiles(r,back?rear:side?turned:fringe,colors,-10,0);
 for(const [u,v] of [[-6,5],[-4,4],[-2,4],[2,3],[5,5]] as const)r(u,v,2,1,h3);
 if(!side&&!back){
  for(const j of [-1,1]){r(j*8,11,1,4,h2);r(j*8,12,1,1,h3)}
 }
 if(player){
  // Wind goggles and upright crown lock.
  r(-4,-1,5,2,hair);r(-2,0,5,2,h2);r(1,-2,3,2,hair);r(1,-1,2,1,h3);
  r(-10,6,21,2,deep);r(-9,6,19,1,leather);
  if(!back)for(const u0 of side?[2,9]:[-5,4]){
   const w=side&&u0===9?3:7;
   r(u0-2,3,w-1,6,ink);r(u0-3,4,w+1,4,ink);
   r(u0-2,4,w-1,4,gold);r(u0-1,4,w-3,3,blue);
   r(u0-1,4,w-3,1,ice);r(u0-1,5,1,1,white);r(u0,6,Math.max(1,w-5),1,'#367fab')
  }
  else {r(-2,5,4,3,gold);r(-1,6,2,1,shade)}
 }
 if(post||captain||formal){
  const hat=post?blue:captain?'#e3e6d3':indigo;
  r(-10,1,21,7,ink);r(-7,-1,15,3,ink);r(-11,2,23,4,ink);
  r(-9,2,19,4,hat);r(-6,0,13,2,hat);r(-9,2,14,1,captain?white:post?indigoLight:grey);
  r(-9,5,19,2,formal?c2:indigo);r(-9,5,19,1,captain?blue:formal?a1:copper);
  if(!back){
   r(side?0:-9,7,side?14:19,2,ink);
   r(side?1:-8,7,side?12:17,1,captain?c2:post?c1:grey);
   const center=side?6:0;
   if(formal){r(-5,5,3,2,gold);r(-4,5,1,1,white)}
   if(!formal){r(center-2,3,5,4,c1);r(center-1,2,3,5,gold);r(center-2,3,5,2,gold);r(center,3,1,2,white)}
   if(captain){r(center-2,5,1,1,glint);r(center+2,5,1,1,glint);r(center,5,1,1,white)}
   if(post){r(-11,5,4,4,shade);r(-10,6,2,2,gold);r(-11,3,2,3,white)}
  }
 }
 if(keeper){
  r(-1,-1,3,4,gold);r(0,0,1,1,white);
  for(const j of [-1,1]){
   for(let i=0;i<4;i++)r(j*(2+i*2),3+i,2,1,gold);
   const u=j*8;r(u-2,6,5,3,gold);r(u-1,5,3,5,gold);r(u,6,1,3,white);
   const drop=u+Math.round(.85*Math.sin(time*.006+j));
   r(u,10,1,4,glint);r(drop,13,1,2,glint);r(drop-1,14,3,2,ice);r(drop,16,1,1,white);
  }
  r(-1,4,3,3,a1);r(0,4,1,2,ice);
 }
 ctx.restore()
}
