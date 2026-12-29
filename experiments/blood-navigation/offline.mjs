// Build throwaway copies with the real packer. Never write to game/ or use real saves.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const game = resolve(import.meta.dirname, '../../game')
const {chromium} = createRequire(join(game,'package.json'))('playwright-core')
const out = resolve(process.argv[2])
mkdirSync(out, {recursive:true})
const run = mkdtempSync(join(out, 'offline-'))
console.log(run)
const engines = process.argv.slice(3).length ? process.argv.slice(3) : ['A','B','C']
const results = {}
const read = p => readFileSync(p,'utf8')
function replace(file, before, after) {
  const s = read(file)
  assert.equal(s.split(before).length, 2, 'Unexpected input ' + before)
  writeFileSync(file,s.replace(before, () => after))
}
for (const id of engines) {
  assert.ok(['A','B','C'].includes(id))
  const dir = join(run,id,'game')
  const local = name => join(dir,name)
  mkdirSync(local('tools'), {recursive:true})
  for (const name of ['src','package.json','tsconfig.json','tools/build.mjs','tests']) {
    cpSync(join(game,name),local(name),{recursive:true})
  }
  for (const name of ['art','node_modules','tools/pack.mjs']) symlinkSync(join(game,name),local(name))
  const atlas = 'apps/web/src/features/worlds/companion/packs/apothecary-diaries-s3-2026/maomao'
  mkdirSync(local('../'+atlas), {recursive:true})
  cpSync(join(game,'..',atlas,'atlas.png'),local('../'+atlas+'/atlas.png'))
  if (id !== 'A') {
    const main = local('src/rpg/main.ts'), scene = local('src/rain/scene.ts')
    const module = join(import.meta.dirname, id==='B'?'optimized.ts':'wasm.ts')
    const init = id==='B' ? 'createB()'
      : 'createC(Uint8Array.from(atob("'+readFileSync(join(out,'nav.wasm')).toString('base64')+'"), s=>s.charCodeAt(0)))'
    writeFileSync(local('src/engine.ts'), `import {create${id}} from '${module}'
export let engine
export async function init() {engine=await ${init}}`)
    replace(main,"import { route, slide, type Point } from './navigation.ts'", "import {engine, init} from '../engine.ts'")
    replace(main,'async function boot() {','async function boot() {\n  await init()')
    replace(main,'route(player,s,canWalk,','engine.route(trip.map,player,s,')
    replace(main,'route(player,p,canWalk)','engine.route(trip.map,player,p)')
    replace(main,'slide(player,{x:dx/length*pace,y:dy/length*pace},canWalk)','engine.slide(trip.map,player,{x:dx/length*pace,y:dy/length*pace})')
    replace(scene,"import { route, slide, type Point } from '../rpg/navigation.ts'", "import {engine} from '../engine.ts'")
    replace(scene,'route(p,q,road,r)',"engine.route('court',p,q,r)")
    replace(scene,'route(d,q,road,7)',"engine.route('court',d,q,7)")
    replace(scene,'slide(before,{x:dx,y:dy},road)',"engine.slide('court',before,{x:dx,y:dy})")
    // The standalone packer replaces the first script directive with its hash.
    if(id==='C') replace(local('src/rpg/index.html'), "script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")
  }
  execFileSync(process.execPath,['tools/build.mjs'],{cwd:dir})
  const standalone = local('build/潮汐书局.html')
  const js = readFileSync(local('build/bookshop/adventure.js'))
  const html = readFileSync(standalone)
  results[id]={js:js.length, gzipJS:gzipSync(js).length, html:html.length, gzipHTML:gzipSync(html).length, start:[]}
  // A fresh profile per variant. The single-file URL needs no server.
  const browser = await chromium.launch({channel:'chrome'})
  try {
    for (const file of [local('build/bookshop/index.html'),standalone,standalone,standalone]) {
      const page = await browser.newPage({offline:true})
      const errors = []
      page.on('pageerror', err=>errors.push(err.message))
      page.on('console', m=>{if(m.type()==='error')errors.push(m.text())})
      await page.addInitScript(() => {
        const observer = new MutationObserver(()=>{
          if(document.body?.dataset.map==='library' && document.body.dataset.x && document.querySelector('#world canvas')){
            window.readyAt=performance.now()
            observer.disconnect()
          }
        })
        observer.observe(document,{attributes:true,childList:true,subtree:true,attributeFilter:['data-x','data-map']})
      })
      await page.goto(pathToFileURL(file).href)
      try {await page.waitForFunction(()=>window.readyAt>0,null,{timeout:10000})}
      catch(e){throw Error([file,...errors,e.message].join('\n'))}
      if (file===standalone) results[id].start.push(await page.evaluate(()=>window.readyAt))
      await page.locator('#guide').click()
      await page.waitForFunction(()=>Number(document.body.dataset.y)<590,null,{timeout:5000})
      assert.deepEqual(errors,[])
      await page.close()
    }
  } finally { await browser.close() }
  console.log(id,results[id])
  writeFileSync(join(out,'offline.json'), JSON.stringify(results,null,2)+'\n')
}
