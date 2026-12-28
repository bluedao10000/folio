import { initNavigation } from '../navigation/runtime.ts'
import * as Phaser from 'phaser'
import { createCourt } from './court.ts'
import { RainRun } from './scene.ts'

declare const RAIN_MAP:string, MAO_ATLAS:string
const world=document.getElementById('world')!
class Court extends Phaser.Scene{
  private court!:ReturnType<typeof createCourt>
  create(){
    this.court=createCourt(this,map,atlas,document)
    this.court.enter(new RainRun())
  }
  update(_ms:number,delta:number){ this.court.update(delta) }
}
const map=new Image(),atlas=new Image()
map.src=RAIN_MAP
atlas.src=MAO_ATLAS
Promise.all([map.decode(),atlas.decode(),initNavigation()]).then(()=>new Phaser.Game({
  type:Phaser.CANVAS,scene:Court,parent:world,banner:false,input:false,audio:{noAudio:true},
  scale:{mode:Phaser.Scale.RESIZE,width:world.clientWidth,height:world.clientHeight},
  backgroundColor:'#0d1730',fps:{target:60,smoothStep:false}
})).catch(()=>{document.getElementById('loading')!.textContent='药院未能载入，请重新打开试玩文件。'})
