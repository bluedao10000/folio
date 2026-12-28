import type { Point } from './navigation.ts'

export type Binding='loan'|'keep'
export type Night={ ink:number, binding:Binding|null, sent:boolean, promised:boolean, shared:boolean, photo?:number }
export const blankNight=():Night=>({ink:0,binding:null,sent:false,promised:false,shared:false})
export const lines=[
  {x:602,y:177,text:'想借一个晚上。'},
  {x:659,y:273,text:'打烊以后，还有船吗？'},
  {x:578,y:367,text:'明天再问。'}
] as const
export const choices={
  loan:{title:'外借给阿澪',gain:4,detail:'她来值店，花 3 币点灯',type:'lamp',cost:3},
  keep:{title:'窗边阅览',gain:1,detail:'汐折纸船，你去放流',type:'boat',cost:0}
} as const
export const lineCount=(n:Night)=>lines.filter((_,i)=>n.ink&(1<<i)).length
export const revealed=(n:Night)=>lineCount(n)===lines.length
export function restoreNight(saved:unknown,bloom:boolean,sailed:boolean):Night{
  const n=blankNight()
  if(!bloom||!saved||typeof saved!=='object')return n
  const {ink,binding,sent,promised,shared}=saved as Partial<Night>
  if(typeof ink==='number'&&Number.isInteger(ink)&&ink>=0&&ink<1<<lines.length)n.ink=ink
  if(revealed(n)&&(binding==='loan'||binding==='keep')){
    n.binding=binding
    n.sent=sailed&&sent===true
    n.promised=n.sent&&promised===true
    n.shared=n.promised&&shared===true
    const {photo}=saved as Partial<Night>
    if(n.shared&&typeof photo==='number'&&photo>=0&&photo<60)n.photo=photo
  }
  return n
}
export function expose(n:Night,p:Point){
  const prev=n.ink
  lines.forEach(({x,y},i)=>{if(Math.hypot(p.x-x,p.y-y)<45)n.ink|=1<<i})
  return n.ink!==prev
}
export function bind(n:Night,way:Binding){
  if(!revealed(n)||n.binding||!Object.hasOwn(choices,way))return false
  n.binding=way
  return true
}
// One loan, one night of oil. Derive the purse so reopening a page cannot pay twice.
export function balance(n:Night){
  if(!n.binding)return 2
  const plan=choices[n.binding]
  return 2+plan.gain-2-(n.sent?plan.cost:0)
}
export function portObject(n:Night){
  if(!n.binding)return
  return n.binding==='loan'
    ?{type:'lamp' as const,x:866,y:305,reach:97,name:'点亮引航灯'}
    :{type:'boat' as const,x:682,y:204,reach:121,name:'放流纸船'}
}
export function nightLog(n:Night){
  if(!n.binding)return revealed(n)?'署名是汐。去柜台，替她留出一个晚上。':
    '花笺上沾的水让旧墨显了形。去柜台照一照借书簿。'
  const c=choices[n.binding]
  const history=c.title+'，收 '+c.gain+' 币，付灯油 2 币。'+(n.sent&&c.cost?'租灯花了 3 币。':'')+'余 '+balance(n)+' 币。'
  if(n.shared)return history+(n.binding==='loan'?'阿澪当了一晚馆主。汐把船票夹进了第七页。':'我替汐翻了营业牌。我们的纸船还在窗外。')
  if(n.promised)return history+'替汐翻过柜台边的营业牌。'
  if(n.sent)return history+'末班船在等。回馆，和汐一起打烊。'
  return history+(n.binding==='loan'?'拿船票给船长，再去东栈桥用 3 币点灯。':'拿船票给船长，再在西栈桥放下纸船。')
}
