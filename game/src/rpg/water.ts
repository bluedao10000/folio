import { light, deliver, rollCall, manifest, tickets, piers, type Ferry } from './ferry.ts'
import { harborArt } from './shore-art.ts'
import { sfx } from './sound.ts'

export function createShore(root:HTMLElement,f:Ferry,save:()=>void,leave:()=>void){
  const calm=matchMedia('(prefers-reduced-motion:reduce)')
  const chart=manifest[f.chart]!
  let laying=false,clock=0,sailAt=f.sailed?-10000:Infinity
  root.innerHTML=`<section id="tide" role="dialog" aria-label="末班渡船">
    <canvas aria-hidden="true"></canvas>
    <button id="offPier">‹　回到码头</button>
    <div class="watch"><small>白 帆 港　/　末 班 渡 船</small><strong></strong></div>
    <button id="ask">问阿澪</button>
    <div id="piers"></div><span id="stamp"></span>
    <div class="tideFoot"><p role="status"></p><div id="roll"></div>
    <button id="shoes"></button><button id="homePier">带上怀表 · 回码头</button></div>
    </section>`
  const q=<T extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<T>(s)!
  const draw=harborArt(q<HTMLCanvasElement>('canvas'))
  const memo=q('p'),stamp=q('#stamp'),shoes=q<HTMLButtonElement>('#shoes')
  const lamps=piers.map((name,i)=>{
    const b=document.createElement('button')
    b.style.left=(20+i*30)+'%'
    b.dataset.pier=String(i)
    b.onclick=()=>{
      if(f.boarded)return
      if(!laying){
        light(f,i);sfx('lamp','harbor')
        readout(f.lights.includes(i)?i===chart.post?'水里浮起一封信。红印下面有个号码。':
          i===chart.child?'岸上空空的。水里却有人在招手。':'一阵风吹动了两片碎木。':
          '灯熄了，倒影也跟着消失。')
      }else if(deliver(f,i)){
        laying=false
        sfx('bloom','harbor')
        readout('「我只回去取了双鞋，就晚了一个夏天。」船长摊开名册。请念出他的票号。')
        numbers[0]!.focus()
      }else{
        sfx('tap','harbor')
        laying=false
        readout('鞋又漂了回来。阿澪指了指水面，「他和那封信，都得在灯下。」')
      }
      save()
    }
    q('#piers').append(b)
    return b
  })
  q('canvas').onclick=e=>{
    if(f.boarded)return
    const x=e.clientX/root.clientWidth,y=e.clientY/root.clientHeight
    const i=Math.round((x-.2)/.3)
    if(y>.26&&y<.68&&Math.abs(.2+i*.3-x)<.14)lamps[i]?.click()
  }
  const numbers=tickets.map((id,i)=>{
    const b=document.createElement('button')
    b.textContent='喊 '+id+' 号'
    b.onclick=()=>{
      if(!f.boarded||f.sailed)return
      if(!rollCall(f,i)){
        sfx('tap','harbor')
        readout('只有回声。再看看海面上那封信的邮戳。')
        return
      }
      sailAt=clock
      sfx('bloom','harbor')
      readout('「到！」阿澪替他系紧鞋带。橙色的航灯离了岸，怀表终于走了一格。')
      save()
      q('#homePier').focus()
    }
    q('#roll').append(b)
    return b
  })
  function readout(line:string){
    q('#tide').dataset.phase=f.sailed?'sailed':f.boarded?'call':laying?'lay':'light'
    q('.watch strong').textContent=f.sailed?'6:48':'6:47'
    memo.textContent=line
    stamp.hidden=!f.lights.includes(chart.post)
    stamp.style.left=(20+chart.post*30)+'%'
    stamp.textContent='票　'+tickets[chart.number]
    q('#roll').hidden=!f.boarded||f.sailed
    q('#homePier').hidden=!f.sailed
    q('#ask').hidden=f.sailed
    shoes.hidden=f.boarded
    shoes.textContent=laying?'重新调灯':!f.shoes?'去岸上找鞋':'放下湿童鞋'
    lamps.forEach((b,i)=>{
      const on=f.lights.includes(i)
      const trace=i===chart.post?'信封 · 票号 '+tickets[chart.number]:i===chart.child?'小乘客':'碎木'
      b.setAttribute('aria-label',piers[i]+'栈桥 · '+(laying?'放鞋':on?'亮灯 · '+trace:'关灯'))
      b.setAttribute('aria-pressed',String(on))
      b.textContent=laying?'放在'+piers[i]+'桥':piers[i]+'灯　'+(on?'亮':'暗')
      b.hidden=f.boarded
    })
  }
  q('#homePier').onclick=q('#offPier').onclick=leave
  q('#ask').onclick=()=>readout(f.boarded?'阿澪　「信封下的两个数字，就是他的票号。」':laying?'阿澪　「把鞋搁在孩子的倒影上方。」':'阿澪　「旧电路只够亮两盏。让信封和孩子一起出现在水里。」')
  shoes.onclick=()=>{
    if(!f.shoes){leave();return}
    if(laying){laying=false;readout('转动岸灯，看水里的变化。');return}
    laying=true
    readout('把鞋放在哪座栈桥上？')
    lamps[0]!.focus()
  }
  const key=(e:KeyboardEvent)=>{
    if(e.altKey||e.metaKey||e.ctrlKey)return
    if(e.repeat&&['Enter','Space','NumpadEnter'].includes(e.code)){e.preventDefault();return}
    if(e.repeat)return
    if(e.code==='Escape'){e.preventDefault();leave()}
    if(/^[123]$/.test(e.key)&&!f.sailed)(f.boarded?numbers:lamps)[Number(e.key)-1]!.click()
  }
  window.addEventListener('keydown',key)
  readout(f.sailed?'渡船已经离岸，潮水带来一声迟到的「谢谢」。':f.boarded?'船长在等你点名。你在海面上看见了几号？':f.shoes?'船长说还剩一个空位。旧电路只够亮两盏灯。':'码头上空无一人。你听，水里有脚步声。')
  q('#offPier').focus()
  return {
    update(dt:number){
      clock+=dt
      draw(f,clock,f.sailed?calm.matches?1:Math.min(1,(clock-sailAt)/3600):0,calm.matches)
    },
    destroy(){window.removeEventListener('keydown',key)}
  }
}
