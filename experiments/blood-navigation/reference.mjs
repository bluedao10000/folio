import { route,slide } from '../../game/src/rpg/navigation.ts'
import { walkable } from '../../game/src/rpg/maps.ts'
import { road } from '../../game/src/rain/scene.ts'

const checks = {court:road, ...Object.fromEntries(['library','harbor','alley'].map(
  map => [map,p=>walkable(map,p)]))}
export function createA(){
  return {
    walkable:(map,p)=>checks[map](p),
    route:(map,start,goal,r)=>route(start,goal,checks[map],r),
    slide:(map,start,delta)=>slide(start,delta,checks[map])
  }
}
