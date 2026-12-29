import { maps, type Spot, type Place } from './maps.ts'
import { transfer, type Trip, type Reply } from './story.ts'
import { recoverFerry } from './ferry.ts'
import { createShore } from './water.ts'
import { createChase } from './chase.ts'
import type { Camera } from './paint.ts'

type PerformanceScene={update:(ms:number)=>void,destroy:()=>void}
export function createWorlds(t:Trip,raw:string|null){
  const ferry=recoverFerry(raw)
  const f=t.flags
  f.sailed=ferry.sailed
  if(t.map==='alley')transfer(t,'exit')
  const $=(id:string)=>document.getElementById(id)!
  const guide=$('guide')
  guide.title='走近线索，自己决定是否互动'
  const help=$('menu').querySelectorAll('p')
  help[0]!.textContent='每本书都能先读。金色书架通向停在六点四十七分的港口，蓝色书架里有一张被风吹跑的悬赏单。'
  help[1]!.textContent='在港口，可以先找阿澪，也可以先去长椅。到栈桥边，借灯光把水里的事看清。雨巷里，请抢在风前面。'
  help[2]!.textContent='点击发光的书名、物件或人物就能走近互动。左上角的提示可以带路，到达后再按互动。'
  help[5]!.textContent='作品之夜单独保存。港口记住灯位与船票，雨巷离场后从头追。原版冒险与第七页试读不受影响。'
  $('menu').querySelector('a')?.remove()
  const sub=(id:Place)=>id==='harbor'?(f.sailed?'怀表 · 6:48':'停在 6:47 的渡船'):id==='alley'?(f.found?'铜铃 · 再追一次':'跑错方向的悬赏'):''
  function objective():[Place,string] {
    if(t.map==='library')return ['keeper',f.sailed&&f.found?'翻手记，重温两次冒险':'选一本书，或找汐聊聊']
    if(f.sailed)return ['exit','怀表走了 · 回书局']
    if(ferry.boarded)return ['lamp','回到岸边，替船长点名']
    if(ferry.shoes)return ['lamp','去木栈桥看看倒影']
    return f.asked?['bench','东边长椅还在滴水']:['mio','船为什么还没开？']
  }
  function scout():Place{
    if(t.map!=='library')return objective()[0]
    return !f.sailed?'harbor':!f.found?'alley':!f.seed?'pharmacy':'keeper'
  }
  function spots():Spot[]{
    if(t.map==='library')return maps.library.spots.filter(s=>!['desk','chest'].includes(s.id))
    const list=maps.harbor.spots.filter(s=>s.id!=='ticket'&&(s.id!=='bench'||!ferry.shoes)).map(s=>s.id==='bench'?{...s,name:'湿漉漉的长椅'}:s)
    list.push({id:'lamp',name:f.sailed?'港口回忆':'栈桥 · 看倒影',x:789,y:285,radius:96})
    return list
  }
  let scene:PerformanceScene|undefined
  function enter(play:(root:HTMLElement,end:()=>void)=>PerformanceScene,back:()=>void){
    const root=document.createElement('div')
    root.id='chapter'
    root.style.cssText='position:fixed;inset:0;z-index:10;overflow:hidden;background:#07182a'
    $('hall').inert=$('world').inert=true
    document.body.append(root)
    const end=()=>{
      if(!scene)return
      scene.destroy()
      scene=undefined
      root.remove()
      $('hall').inert=$('world').inert=false
      back()
    }
    scene=play(root,end)
  }
  function reply(s:Spot,alley:HTMLImageElement,save:()=>void,back:()=>void):Reply|null{
    const say=(text:string,reward?:string):Reply=>({title:s.name,text,reward})
    if(s.id==='alley'){
      enter((root,end)=>createChase(root,alley,()=>{f.dog=f.found=true;end()},end,f.found),back)
      return null
    }
    if(transfer(t,s.id))return null
    switch(s.id){
      case 'keeper':return say(f.sailed&&f.found?'嘘，听。怀表走一下，那枚小铜铃就应一声。':f.sailed?'怀表已经往前走了一分。那边蓝书里的风，还吹得人睁不开眼呢。':f.found?'铃铛还在响。金色封面里的汽笛却停了好久。':'金色的书，从昨天起就停在同一页。蓝色那本可抓紧了，别叫风把它卷跑。')
      case 'mio':
        f.asked=true
        return say(ferry.sailed?'你点名时，那孩子把手举得好高。你听，怀表在你口袋里走呢。':
          ferry.boarded?'鞋带系好啦。信封上是他的票号，替船长再喊一遍吧。':
          ferry.shoes?'鞋里怎么还有海水？快来，栈桥下有个光脚的影子。我帮你看信上的邮戳。':
          '第三声汽笛了。我的表还停在六点四十七分……东边那把长椅底下，怎么一直在滴水？')
      case 'bench':
        ferry.shoes=true
        return say('小小的鞋，鞋里盛了半个夏天的雨。两行湿脚印沿木板走向了海里。','拾起一双湿童鞋')
      case 'captain':return say(ferry.sailed?'外港的小渡船开了。身后这艘白船，得等明早。':ferry.boarded?'还差一声「到」。把水里信封上的号码念给他听。':'外港的小渡船少了一名乘客。岸灯得同时照见人和他的信。')
      case 'lamp':
        enter((root,end)=>createShore(root,ferry,()=>{f.ticket=f.sailed=ferry.sailed;save()},end),back)
        return null
      default:return null
    }
  }
  function notes(root:HTMLElement){
    const write=(name:string,body:string)=>{
      const h=document.createElement('h3'),p=document.createElement('p')
      h.textContent=name;p.textContent=body;root.append(h,p)
    }
    write('潮汐邮局 · 停在 6:47 的渡船',f.sailed?'✓ 阿澪的怀表又走了一格。你替晚了一个夏天的乘客点了名。':ferry.boarded?'孩子已经穿上鞋，信封上的号码还亮着。':ferry.shoes?'一双湿童鞋。栈桥下，水里有人在等。':'港口的钟停了。夜班邮差在红邮筒旁。')
    write('星际牛仔 · 跑错方向的悬赏',f.found?'✓ 一枚雨巷铜铃。再翻开这页，还能和风赛跑。':'原创支线 · 看风向，抢先一步截住悬赏单。')
    write('药屋少女的呢喃 · 月下寻籽',f.seed?'✓ 月露花笺。书架上开了花。':'走进月窗下的绿皮书，借光寻籽。')
  }
  function message(){
    return ferry.sailed?'听，表又走了。':ferry.boarded?'还差一声「到」。':ferry.shoes?'栈桥下有人在等。':'你也听见滴水声了吗？'
  }
  function souvenirs(c:CanvasRenderingContext2D,cam:Camera,ms:number){
    if(t.map==='harbor'){
      if(ferry.shoes)return
      c.save()
      c.scale(cam.scale,cam.scale)
      c.translate(1350-cam.x,436-cam.y)
      c.rotate(.28)
      for(const x of [-13,7]){
        c.fillStyle='#271833';c.fillRect(x,-8,13,9);c.fillRect(x,0,20,7)
        c.fillStyle='#b53427';c.fillRect(x+1,-6,11,9);c.fillRect(x,1,18,4)
        c.fillStyle='#ffe69b';c.fillRect(x,-7,12,2);c.fillRect(x,4,19,2);c.fillRect(x+7,-2,5,2)
      }
      c.restore()
      return
    }
    if(!f.sailed&&!f.found)return
    c.save()
    c.scale(cam.scale,cam.scale)
    c.translate(768-cam.x,302-cam.y)
    function disk(r:number,col:string){
      c.fillStyle=col;c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill()
    }
    if(f.sailed){
      c.save();c.translate(-104,-9);c.rotate(-.1)
      disk(24,'#482940');disk(21,'#fbba57');disk(17,'#264155')
      c.fillStyle='#ffd976';c.fillRect(-4,-30,8,8)
      for(let i=0;i<12;i++){c.fillRect(-1,12,2,3);c.rotate(Math.PI/6)}
      c.rotate(.42);c.fillRect(-1,0,2,10);c.rotate(1.46);c.fillRect(-1,0,2,14);disk(3,'#ffe7ad');c.restore()
    }
    if(f.found){
      c.translate(104,-9);c.rotate(Math.sin(ms*.003)*.16)
      disk(20,'#67403e');disk(17,'#ec9b44');disk(14,'#ffcc6a')
      c.fillStyle='#aa4032';c.fillRect(-3,-28,6,13);c.fillRect(-15,-22,30,5)
      c.fillStyle='#643332';c.fillRect(-16,3,33,3);disk(4,'#643332')
      c.fillStyle='#fff2b2';c.fillRect(-11,-9,6,5)
    }
    c.restore()
  }
  return {ferry,scout,souvenirs,objective,spots,reply,sub,notes,message,get scene(){return scene}}
}
