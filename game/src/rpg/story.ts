import { loadCourt, saveCourt, type RainRun, type CourtSave } from '../rain/scene.ts'
import { maps, walkable, type Region, type Place, type Spot } from './maps.ts'
import type { Point } from './navigation.ts'

const flags = ['seed','bloom','asked','ticket','sailed','dog','lit','found','shell','petal','chest','done'] as const
export type Flag = typeof flags[number]
export type Progress = { [f in Flag]: boolean }
export type Trip = { map:Region, feet:Point, flags:Progress, inCourt:boolean, court?:CourtSave }
export type Reply = { title:string, text:string, reward?:string, archive?:boolean }
export function initial(): Trip {
  return { map:'library', inCourt:false, feet:{...maps.library.spawn}, flags:{
    seed:false, bloom:false, asked:false, ticket:false, sailed:false, dog:false, lit:false, found:false,
    shell:false, petal:false, chest:false, done:false
  }}
}
export function resume(raw: string | null): Trip {
  const trip = initial()
  if (!raw) return trip
  try {
    const data = JSON.parse(raw)
    if (data.version !== 1 || typeof data.map !== 'string' || !Object.hasOwn(maps, data.map) || !data.flags) return trip
    for (const flag of flags) trip.flags[flag] = data.flags[flag] === true
    const f = trip.flags
    if (!f.ticket) f.sailed = false
    if (!f.dog) f.found = false
    if (!f.found || !f.sailed) f.done = false
    if (!f.shell || !f.petal) f.chest = false
    if(!f.seed)f.bloom=false
    trip.map = data.map
    trip.inCourt = data.inCourt===true && trip.map==='library'
    if(data.court)trip.court=saveCourt(loadCourt(data.court))
    const p = data.feet
    trip.feet = Number.isFinite(p?.x) && Number.isFinite(p?.y) && walkable(trip.map, p)
      ? { x:p.x, y:p.y } : { ...maps[trip.map].spawn }
    return trip
  } catch { return initial() }
}
export function objective(t:Trip): [Place, string] {
  const f = t.flags
  if (t.map === 'library') {
    if (!f.seed) return ['pharmacy',t.court?'回到月窗书架，继续寻籽':'点月窗下的书架，去药屋找猫猫']
    if (!f.bloom) return ['keeper','把月露花笺交给馆主汐']
    if (!f.sailed) return ['harbor', '去左上金色书架，前往白帆港']
    if (!f.found) return ['alley', '去右上蓝色书架，前往唐人街']
    if (!f.done) return ['keeper', '三枚印记已集齐，去见馆主汐']
    if (f.shell && f.petal && !f.chest) return ['chest','用两件信物开启右下角的星砂箱']
    return ['keeper', '三界已连通 · 自由探索']
  }
  if (t.map === 'harbor') {
    if (f.sailed) return ['exit','沿南边的光圈返回书局']
    if (f.ticket) return ['captain','把船票送给东边的船长']
    if (!f.asked) return ['mio','向红邮筒旁的阿澪打听消息']
    return ['ticket','搜寻西边渔网旁的船票']
  }
  if (f.found) return ['exit','沿南边的光圈返回书局']
  if (!f.dog) return ['dog','去西边的面摊附近找爱因']
  if (!f.lit) return ['lamp','带爱因去点亮东边的路灯']
  return ['traveler','沿脚印往北，带爱因去找斯派克']
}

export function visibleSpots(t:Trip): Spot[] {
  const f = t.flags
  return maps[t.map].spots
    .filter(s => !(s.id === 'ticket' && f.ticket || s.id === 'dog' && f.dog))
    .map(s => s.id === 'lamp' && f.lit ? {...s,name:'巷口路灯'} : s)
}

// The courtyard runs its own free-moving scene. The library bookmark stays underneath it.
export function returnFromCourt(t:Trip,run:RainRun) {
  if(!t.inCourt)return false
  t.court=saveCourt(run)
  const picked=!t.flags.seed&&run.stage==='together'
  if(picked)t.flags.seed=true
  t.inCourt=false
  t.feet={x:768,y:483}
  return picked
}

export function transfer(t:Trip, id:Place) {
  if(t.inCourt)return false
  if(t.map==='library'&&id==='pharmacy'){
    t.inCourt=true
    return true
  }
  if (t.map === 'library' && (id === 'harbor' || id === 'alley')) {
    t.map = id
    t.feet = {...maps[id].spawn}
    return true
  }
  if (t.map !== 'library' && id === 'exit') {
    t.feet = { x:t.map === 'harbor' ? 380 : 1175, y:478 }
    t.map = 'library'
    return true
  }
  return false
}

// Only the game writes these side stories. The reader's scene, account and chat never change.
export function interact(t:Trip, id:Place): Reply | null {
  if(t.inCourt)return null
  const spot = visibleSpots(t).find(s => s.id === id)
  if (!spot || transfer(t,id)) return null
  const f = t.flags
  const say = (text:string, reward?:string):Reply => ({title:spot.name,text,reward})
  switch (id) {
    case 'keeper': {
      if(!f.seed)return say(t.court?'药院的书页替你折了角。点窗下的书架，就能回到刚才的地方。':'月窗下那本绿皮书里，传出了小狗的声音。进去看看吧。猫猫好像在找什么。')
      if(!f.bloom){
        f.bloom=true
        const finished=f.sailed&&f.found&&!f.done
        if(finished)f.done=true
        return say('纸上有个小爪印……你瞧，把花笺夹回书里，连窗边的花都开了。'+(f.sailed?'':'左边那本书里，末班船还在等一位乘客。'),
          finished?'番外完成 · 获得「潮汐书局」馆印与月露花印':'月下寻籽完成 · 获得月露花印')
      }
      if(f.done)return say('窗边的花又长高了。再去药院坐坐吧，猫猫和小狗都记得你。')
      if(f.sailed&&f.found){
        f.done=true
        return say('窗边有草木香，远处响起汽笛，门口还留着小爪印。三本书都记得你了。','番外完成 · 获得「潮汐书局」馆印')
      }
      return say(f.sailed?'还差一枚铜铃。去右边的蓝色书架看看吧。':
        f.found?'还差一张船票。金色书架通向白帆港。':'月露花印已经夹进手记了。去左边的金色书架，找白帆港的邮差吧。')
    }
    case 'desk': return { ...say('这是书局的旧账本。翻开它，可以去自由阅读，也可以重温三夜试营业。'), archive:true }
    case 'chest':
      if (f.chest) return say('几粒星砂落在红围巾上，像小小的星星一路跟着你。')
      if (!f.shell || !f.petal) return say('箱盖有两个凹槽。一个像白帆港长椅下的贝壳，另一个像唐人街面摊前的落花。')
      f.chest = true
      return say('贝壳和落花恰好嵌入箱盖。星砂从缝隙里涌出来，落在你的围巾上。','获得足迹特效 · 星砂')
    case 'mio':
      if (f.sailed) return say('终于赶上了！下一班潮水来之前，记得去长椅下瞧瞧。')
      if (f.ticket) return say('你找到了！船长就在东边，白色渡船的舷梯旁。')
      f.asked = true
      return say('末班船少了一张票！刚才一阵海风，把它吹向了西边木栈道上的渔网。替我找找，好吗？')
    case 'ticket':
      f.ticket = true
      return say('你从渔网下抽出一张被海水打湿的船票。背面写着「还差一个夏天」。','拾取 · 末班船票')
    case 'captain':
      if (f.sailed) return say('名册上的人都到齐了。南边的发光书页能带你回家。')
      if (!f.ticket) { f.asked = true; return say('还少一位小乘客。去西边栈道，找找渔网旁边有没有掉落的船票。') }
      f.sailed = true
      return say('对，就是这张！我再点一次名。听，水面下有人答「到」了。把这半张票根带回书局吧。', '任务完成 · 白帆港的票根')
    case 'bench':
      if (f.shell) return say('潮水漫过石阶，椅子底下只剩一小圈细沙。')
      f.shell = true
      return say('你捡起一枚带着星纹的贝壳。它和书局右下角宝箱上的凹槽一样大。','秘密信物 · 星贝')
    case 'dog':
      f.dog = true
      return say(f.lit ? '汪！爱因嗅了嗅亮起的脚印，准备跟着你一起去北巷。' :
        '小狗摇着尾巴，轻轻咬住你的裤脚。带它一起走，去点亮路口东边那盏灯吧。','爱因加入队伍')
    case 'lamp':
      if (f.lit) return say('光打在积水上，脚印一直伸向北巷。')
      f.lit = true
      return say('灯芯亮了。积水里浮出一串金色的脚印，一直通往北边的巷口。','点亮巷灯 · 显现足迹')
    case 'traveler':
      if (f.found) return say('爱因已经跟上来了。别忘了去尝尝西边面摊的热汤。')
      if (!f.dog) return say('你见过一只短腿的小狗吗？它大概又溜去西边的面摊了。')
      f.found = true
      return say('原来它一直在等我回头。给，项圈上掉下来的铜铃。下次走散，我们就认这个声音。','任务完成 · 雨巷铜铃')
    case 'stall':
      if (f.petal) return say('面汤上飘着一层细小的油花。这里还留着小狗的饭碗。')
      f.petal = true
      return say('汤碗旁有片不会被雨淋湿的樱花。花瓣背面刻着书局的星纹。','秘密信物 · 雨樱')
    default: return null
  }
}
