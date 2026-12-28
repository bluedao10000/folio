import { navigationDefine } from './navigation-asset.mjs'
import { build } from 'esbuild'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
const root=fileURLToPath(new URL('../',import.meta.url))
const out=join(root,'build','pharmacy')
await mkdir(out,{recursive:true})
const css=await readFile(join(root,'src/rain/rain.css'),'utf8')
const page=await readFile(join(root,'src/rain/index.html'),'utf8')
const map=await readFile(join(root,'art/rain/court.png'))
const atlas=await readFile(join(root,'../apps/web/src/features/worlds/companion/packs/apothecary-diaries-s3-2026/maomao/atlas.png'))
const {outputFiles}=await build({
 absWorkingDir:root,define:await navigationDefine(),entryPoints:['src/rain/main.ts'],bundle:true,format:'iife',write:false,target:'es2022',minify:true
})
const code=outputFiles[0].text
await Promise.all([['index.html',page],['rain.css',css],['court.png',map],['maomao.png',atlas],['rain.js',"const RAIN_MAP='court.png',MAO_ATLAS='maomao.png';\n"+code]].map(([name,data])=>writeFile(join(out,name),data)))
const script=("const RAIN_MAP='data:image/png;base64,"+map.toString('base64')+"',MAO_ATLAS='data:image/png;base64,"+atlas.toString('base64')+"';\n"+code)
 .replace(/<\/script/gi,'<\\/script').replaceAll('\r\n','\n')
const digest=createHash('sha256').update(script).digest('base64')
const html=page.replace("script-src 'self'","script-src 'sha256-"+digest+"'")
 .replace('<link rel="stylesheet" href="rain.css">',()=>'<style>'+css+'</style>')
 .replace('<script defer src="rain.js"></script>','')
 .replace('</body>',()=>'<script>'+script+'</script></body>')
await writeFile(join(root,'build','药屋少女的呢喃·月下寻籽.html'),html)
console.log('药屋少女的呢喃·月下寻籽',Buffer.byteLength(html),'bytes')
