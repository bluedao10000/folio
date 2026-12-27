// Original Foley. All loops are generated once locally, then mixed by scene position.
export type Cue = 'step'|'paw'|'dash'|'whistle'|'bark'|'shake'|'pet'|'wing'|'glint'|'found'|'home'|'tap'|'roll'
const gaps: Record<Cue, number> = {
  step:.078, paw:.068, dash:.25, whistle:.65, bark:.42, shake:.48, pet:.35,
  wing:.16, glint:.12, found:.22, home:1, tap:.07, roll:.085,
}
const clamp=(n:number)=>Math.max(0,Math.min(1,n))
const rand=(min:number,max:number)=>min+Math.random()*(max-min)
const pan=(ctx:AudioContext,n:number)=>{
  const node=ctx.createStereoPanner()
  node.pan.value=Math.max(-1,Math.min(1,n))
  return node
}

// Layer a diffuse pink wash, sparse resonating drops from the eaves and a warm lamp's crackle.
// Different loop lengths keep the busier sounds from repeating together.
function bed(ctx:AudioContext,kind:'rain'|'eaves'|'lamp',duration:number) {
  const rate=22050
  const length=Math.floor(duration*rate)
  const buf=ctx.createBuffer(kind==='lamp'?1:2,length,rate)
  for(let ch=0;ch<buf.numberOfChannels;ch++){
    const data=buf.getChannelData(ch)
    let slow=0,mid=0,fast=0,prev=0
    for(let i=0;i<length;i++){
      const n=rand(-1,1)
      slow+=.022*(n-slow);mid+=.125*(n-mid);fast+=.53*(n-fast)
      if(kind==='rain')data[i]=.67*slow+.43*mid+.12*fast
      if(kind==='lamp')data[i]=.14*(fast-prev)+.13*mid
      prev=fast
    }
    const count=Math.floor(duration*(kind==='rain'?34:kind==='eaves'?3.5:55))
    for(let j=0;j<count;j++){
      const start=Math.floor(Math.random()*length)
      const f=rand(570,2410)*(kind==='lamp'?1.7:1)
      const decay=kind==='eaves'?rand(.984,.995):rand(.948,.989)
      const amount=kind==='rain'?rand(.016,.13):rand(.07,.45)
      let a=amount,angle=0
      for(let k=0;a>.0005;k++){
        const index=(k+start)%length
        angle+=2*Math.PI*f/rate*(1+.24*(1-a/amount))
        const drop=kind==='lamp'?rand(-1,1):Math.sin(angle)+rand(-.42,.42)
        data[index]=data[index]!+a*drop*Math.min(1,k/8)
        a*=decay
      }
    }
    // Taper both ends of the bed at the loop seam.
    for(let i=0;i<140;i++){
      data[i]=data[i]!*i/140
      data[length-1-i]=data[length-1-i]!*i/140
    }
  }
  return buf
}

function makeBus(ctx:AudioContext) {
  const master=ctx.createGain(),limit=ctx.createWaveShaper()
  master.gain.value=0
  limit.curve=Float32Array.from({length:1025},(_,i)=>.55*Math.tanh((i-512)/272))
  master.connect(limit).connect(ctx.destination)
  const wickPan=pan(ctx,0)
  wickPan.connect(master)
  function loop(kind:'rain'|'eaves'|'lamp',duration:number) {
    const gain=ctx.createGain(),src=ctx.createBufferSource()
    gain.gain.value=0
    src.buffer=bed(ctx,kind,duration);src.loop=true
    src.connect(gain)
    if(kind==='lamp') gain.connect(wickPan)
    else gain.connect(master)
    src.start()
    return gain.gain
  }
  const rain=loop('rain',5.33),drips=loop('eaves',8.71),lamp=loop('lamp',3.79)
  const noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const data=noise.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=rand(-1,1)
  return {ctx,master,rain,drips,lamp,wickPan,noise,last:new Map<Cue,number>()}
}

type Bus=ReturnType<typeof makeBus>
function fade(bus:Bus,on:boolean) {
  const g=bus.master.gain,t=bus.ctx.currentTime
  g.cancelScheduledValues(t)
  g.setTargetAtTime(on?.88:0,t,on?.085:.009)
}

export class RainAudio {
  private bus?:Bus
  private nextMix=0
  private wet=1
  private x=645
  private y=615
  private calm=0
  private seed?:{x:number,y:number}
  private travel=0
  get enabled(){return !!this.bus}
  private visibility=()=>{
    const bus=this.bus
    if(!bus)return
    if(document.hidden) {
      fade(bus,false)
      void bus.ctx.suspend().catch(()=>{})
    }else{
      void bus.ctx.resume().then(()=>{if(this.bus===bus&&!document.hidden)fade(bus,true)}).catch(()=>{})
    }
  }
  async set(on:boolean):Promise<boolean> {
    if(!on){this.dispose();return false}
    if(this.bus)return true
    let ctx:AudioContext|undefined
    try{
      ctx=new AudioContext()
      const bus=makeBus(ctx)
      this.bus=bus
      this.nextMix=0
      this.mix(this.x,this.y,this.calm)
      document.addEventListener('visibilitychange',this.visibility)
      await ctx.resume()
      if(this.bus!==bus)return false
      if(document.hidden)this.visibility()
      else fade(bus,true)
      return true
    }catch{
      if(ctx&&this.bus?.ctx===ctx)this.dispose()
      else if(ctx)void ctx.close().catch(()=>{})
      return false
    }
  }
  dispose(){
    const bus=this.bus
    if(!bus)return
    this.bus=undefined
    document.removeEventListener('visibilitychange',this.visibility)
    fade(bus,false)
    setTimeout(()=>{void bus.ctx.close().catch(()=>{})},65)
  }
  mix(x:number,y:number,calm:number,seed?:{x:number,y:number}) {
    this.x=x;this.y=y;this.calm=clamp(calm)
    const bus=this.bus
    if(!bus||document.hidden)return
    const now=bus.ctx.currentTime
    if(now<this.nextMix)return
    this.nextMix=now+.065
    const flame=clamp(1-Math.hypot(x-1046,y-535)/305)
    const counter=clamp(1-Math.hypot(x-764,y-420)/274)
    const eaves=Math.max(clamp((590-y)/189),clamp((Math.abs(x-768)-299)/295))
    this.wet=1-.42*counter-.22*eaves
    const sway=1+.075*Math.sin(now*.94)+.044*Math.sin(now*2.173)
    bus.rain.setTargetAtTime(.078*this.wet*sway*(1-.63*this.calm),now,.24)
    bus.drips.setTargetAtTime((.037+.062*eaves)*(1-.43*this.calm),now,.25)
    bus.lamp.setTargetAtTime(.093*flame*flame,now,.21)
    bus.wickPan.pan.setTargetAtTime(Math.tanh((1046-x)/180)*.73,now,.08)
    // Follow actual travel. A resting seed must never make a continuous trill.
    if(seed && this.seed){
      const d=Math.hypot(seed.x-this.seed.x,seed.y-this.seed.y)
      this.travel+=d
      if(this.travel>=27){
        this.travel%=27
        this.cue('roll',(seed.x-x)/400,clamp(d/14))
      }
    }else this.travel=0
    this.seed=seed?{...seed}:undefined
  }
  cue(id:Cue,position=0,strength=1) {
    const bus=this.bus
    if(!bus||document.hidden||bus.ctx.state!=='running'||strength<=0)return
    const {ctx,last,noise}=bus
    const now=ctx.currentTime
    if(now-(last.get(id)??-10)<gaps[id])return
    last.set(id,now)
    const out=pan(ctx,position)
    out.connect(bus.master)
    const grain=rand(.91,1.09),level=clamp(strength)*rand(.88,1)
    const layer=(kind:'air'|'triangle'|'sine',from:number,to:number,duration:number,peak:number,delay=0,attack=.004)=>{
      const t=now+delay,end=t+duration,env=ctx.createGain()
      env.gain.setValueAtTime(0,t)
      env.gain.linearRampToValueAtTime(peak*level,t+attack)
      env.gain.exponentialRampToValueAtTime(.00001,end)
      env.connect(out)
      if(kind==='air'){
        const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
        src.buffer=noise
        filter.type='bandpass';filter.Q.value=1.08
        filter.frequency.setValueAtTime(from*grain,t)
        filter.frequency.exponentialRampToValueAtTime(to*grain,end)
        src.connect(filter).connect(env)
        src.start(t,Math.random()*(1-duration),duration)
      }else{
        const osc=ctx.createOscillator()
        osc.type=kind
        osc.frequency.setValueAtTime(from*grain,t)
        osc.frequency.exponentialRampToValueAtTime(to*grain,end)
        osc.connect(env);osc.start(t);osc.stop(end)
      }
    }
    const sprinkle=(n:number,span:number,size:number)=>{
      for(let i=0;i<n;i++){
        const t=rand(0,span),f=rand(420,1600)
        layer('sine',f,1.72*f,rand(.037,.095),size*rand(.32,1),t)
      }
    }
    switch(id){
      case 'step':
        layer('sine',142,49,.127,.061)
        layer('air',873,320,.102,.103)
        layer('air',940,5500,.216,.113*this.wet,.007,.022)
        sprinkle(3,.094,.017*this.wet)
        break
      case 'paw':
        layer('air',1700,480,.074,.069)
        layer('air',2880,5590,.10,.048*this.wet,.016)
        layer('sine',320,112,.055,.018)
        if(Math.random()<.25)layer('sine',2230,2200,.11,.007,.038)
        break
      case 'dash':
        layer('air',1860,190,.33,.21,.008,.043)
        layer('air',540,3140,.24,.085,.004,.06)
        break
      case 'whistle': {
        const tone=ctx.createOscillator(),g=ctx.createGain()
        tone.frequency.setValueAtTime(906,now)
        tone.frequency.linearRampToValueAtTime(1540,now+.107)
        tone.frequency.linearRampToValueAtTime(1300,now+.172)
        tone.frequency.linearRampToValueAtTime(1130,now+.32)
        g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(.044*level,now+.055)
        g.gain.linearRampToValueAtTime(.033*level,now+.157)
        g.gain.exponentialRampToValueAtTime(.00001,now+.32)
        tone.connect(g).connect(out);tone.start();tone.stop(now+.33)
        layer('air',1280,1630,.33,.089,0,.057)
        break
      }
      case 'bark': {
        // A short voiced yip with a pitch arch, rough onset and shifting formants.
        const src=ctx.createOscillator()
        src.type='sawtooth'
        src.frequency.setValueAtTime(246*grain,now)
        src.frequency.exponentialRampToValueAtTime(494*grain,now+.036)
        src.frequency.exponentialRampToValueAtTime(203*grain,now+.176)
        for(const f of [830,1670]){
          const formant=ctx.createBiquadFilter(),env=ctx.createGain()
          formant.type='bandpass';formant.Q.value=2.3
          formant.frequency.setValueAtTime(f*1.22,now)
          formant.frequency.exponentialRampToValueAtTime(f*.68,now+.15)
          env.gain.setValueAtTime(0,now);env.gain.linearRampToValueAtTime((f<1000?.22:.13)*level,now+.018)
          env.gain.linearRampToValueAtTime(.069*level,now+.09)
          env.gain.exponentialRampToValueAtTime(.00001,now+.19)
          src.connect(formant).connect(env).connect(out)
        }
        src.start();src.stop(now+.19)
        layer('air',1930,577,.231,.209,.011,.023)
        break
      }
      case 'shake':
        for(let i=0;i<6;i++)layer('air',i%2?1680:3380,690,.131,.114,i*.054,.015)
        sprinkle(7,.33,.014)
        break
      case 'pet':
        for(const t of [0,.134]) layer('air',1350,510,.2,.095,t,.032)
        layer('sine',2190,2170,.203,.018,.132)
        layer('sine',3380,3366,.164,.021,.132)
        break
      case 'wing':
        for(const d of [0,.087]) layer('air',3760,517,.18,.12,d,.013)
        break
      case 'glint':
        layer('sine',1168,1140,.35,.041)
        layer('sine',2897,2880,.198,.019)
        layer('air',4420,870,.167,.068)
        if(strength>.8)layer('air',435,2020,.46,.10,0,.108)
        break
      case 'roll':
        layer('air',2180,552,.064,.043)
        layer('sine',1343,1158,.048,.014)
        layer('sine',3301,3270,.063,.008,.014)
        break
      case 'found':
        if(this.seed) {
          // The porcelain dish has a bright rim and a muted second contact.
          layer('sine',1578,1567,.46,.041)
          layer('sine',3474,3470,.21,.018)
          layer('triangle',707,531,.126,.025,.081)
          layer('air',1720,439,.113,.072)
          break
        }
        layer('air',3430,432,.56,.145,0,.073)
        layer('sine',932,917,.77,.056)
        layer('sine',2360,2346,.41,.023)
        sprinkle(5,.175,.013)
        break
      case 'home':
        layer('air',247,1170,.93,.11,0,.161)
        layer('air',3800,521,.77,.108,.087,.126)
        layer('sine',501,497,1.1,.058,.08,.022)
        layer('sine',1216,1206,.72,.023,.08,.011)
        layer('sine',2542,2531,.47,.018,.08)
        break
      case 'tap':
        layer('triangle',641,337,.068,.029)
        layer('air',1360,530,.091,.06)
    }
  }
}
