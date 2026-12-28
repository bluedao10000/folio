import { drawKeeper } from './keeper.ts'
import { drawVisitor } from '../rain/visitor.ts'
import { drawSignal, Signal } from './signal.ts'
import { sfx } from './sound.ts'
import type { Night } from './night.ts'

// The photograph is a reproducible instant, not a screen capture. It only costs one number in the save.
export function createPostcard(n:Night, scene:()=>HTMLImageElement, save:()=>void){
  const root=document.querySelector<HTMLDialogElement>('#postcard')!
  const shutter=root.querySelector<HTMLButtonElement>('#shutter')!
  const card=root.querySelector('figure')!
  const caption=root.querySelector('figcaption')!
  const canvas=document.createElement('canvas')
  canvas.width=1080;canvas.height=660
  canvas.setAttribute('aria-label','汐和红围巾一起站在白帆港的夜色里')
  const c=canvas.getContext('2d')!
  let clock=0,sim=new Signal(), last=-1
  function expose(t:number){
    if(t===last)return
    if(last<0||t<last){
      sim=new Signal();sim.strike(1);sim.update(4,0)
      last=0
    }
    sim.update(t-last,0)
    last=t
    const lamp=n.binding==='loan'
    // A tighter lens than the walking camera. Keep the chosen signal in the same shot.
    const left=lamp?496:417
    c.setTransform(2,0,0,2,-2*left,-34)
    c.drawImage(scene(),0,0,1536,1024)
    c.save()
    c.globalCompositeOperation='screen'
    for(let i=0;i<118;i++){
      const x=left+i*263%540,y=25+(i*109)%198
      const phase=t*(1.5+i%3*.32)+i*.3
      c.fillStyle=i%4?'#d8fff9':'#ffc262'
      c.globalAlpha=.56*Math.max(0,Math.sin(phase))**4
      c.beginPath();c.ellipse(x+Math.sin(phase)*5,y,3+i%6,1,0,0,Math.PI*2);c.fill()
    }
    c.restore()
    if(lamp)drawSignal(c,'lamp',866,305,sim,t,false)
    else drawSignal(c,'boat',682,204,sim,t,false)
    const x=lamp?711:610
    c.save();c.translate(x-43,301)
    c.fillStyle='#1910296f';c.beginPath();c.ellipse(0,0,30,8,0,0,Math.PI*2);c.fill()
    const beat=t%5
    drawVisitor(c,{who:'player',dir:beat<1.5?'right':'down',action:beat<1.5?'idle':'happy',
      time:t,age:Math.max(0,beat-1.5),phase:0})
    c.restore()
    drawKeeper(c,x+51,297,t,beat<1.5?-1:0,'welcome')
    const shade=c.createRadialGradient(x,210,85,x,210,375)
    shade.addColorStop(0,'#30173600');shade.addColorStop(1,'#090823aa')
    c.fillStyle=shade;c.fillRect(left,17,540,330)
    for(let i=0;i<15;i++){
      const u=(i*.39+t*.114)%1
      c.fillStyle='rgba(255,225,150,'+Math.sin(Math.PI*u)*.68+')'
      c.beginPath();c.arc(left+i*277%540+9*Math.sin(i+t),310-u*240,.8+i%3*.57,0,Math.PI*2);c.fill()
    }
  }
  function update(){
    const kept=n.photo!==undefined
    root.dataset.kept=String(kept)
    caption.textContent=kept?'第七次，我把「明天」划掉，写了「今天」。　汐':
      n.binding==='loan'?'汐　「看，阿澪把窗边的灯闪了两下。她看见我们了。」':
        '汐　「那是我们的纸船。早知道它会等我，我就早一点来。」'
    shutter.textContent=kept?'收进第七页　✓':'拍下这一刻'
  }
  shutter.onclick=()=>{
    if(n.photo!==undefined){root.close();return}
    n.photo=clock
    save();update();sfx('pickup')
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
      canvas.animate([{opacity:.08},{opacity:1}],{duration:460})
  }
  root.querySelector<HTMLButtonElement>('.x')!.onclick=()=>root.close()
  root.onclose=()=>canvas.remove()
  return {
    get open(){return root.open},
    show(){
      if(!n.shared||root.open)return
      clock=n.photo??2.4;last=-1
      card.prepend(canvas)
      expose(clock);update();root.showModal();shutter.focus()
    },
    draw(dt:number,calm:boolean){
      if(n.photo!==undefined||calm)return
      clock=(clock+dt)%60
      expose(clock)
    }
  }
}
