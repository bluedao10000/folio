import { navigationDefine } from './navigation-asset.mjs'
import { build } from 'esbuild'
import { copyFile, mkdir, stat, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { library, artwork } from './pack.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const out = join(root, 'build', 'bookshop')
const books = library()

async function copy(from, to) {
  const target = join(out, to)
  await mkdir(dirname(target), { recursive: true })
  await copyFile(from, target)
  return (await stat(target)).size
}
let bytes = await copy(join(root, 'art/cover.png'), 'art/cover.png')
const images = new Set(books.flatMap(b => [b.backdrop, ...b.actors.map(a => a.portrait)]))
for (const path of images) bytes += await copy(artwork(path.slice(4)), path)
const maps = ['library','harbor','alley'].map(id=>'art/'+id+'.png')
for (const path of maps) bytes += await copy(join(root,'art/rpg',path==='art/library.png'?'starhall.png':path.slice(4)),path)
bytes+=await copy(join(root,'art/rain/court.png'),'art/court.png')
bytes+=await copy(join(root,'../apps/web/src/features/worlds/companion/packs/apothecary-diaries-s3-2026/maomao/atlas.png'),'art/maomao.png')
maps.push('art/court.png','art/maomao.png')
// Share the courtyard HUD with the standalone edition, without bootstrapping a second Phaser game.
const rainSource=async file=>readFile(join(root,'src/rain',file),'utf8')
const courtLayout=(await rainSource('index.html')).split('<body>')[1].split('</body>')[0]
const courtStyles=(await rainSource('rain.css')).replace(':root{',':host{')
const courtTemplate='<style>'+courtStyles+':host{background:transparent}</style>'+courtLayout
for (const file of ['index.html','adventure.css']) bytes += await copy(join(root,'src/rpg',file),file)
for (const file of ['index.html', 'style.css', 'counter.css']) bytes += await copy(join(root, 'src/browser', file), file === 'index.html' ? 'archive.html' : file)
const nav = await navigationDefine()
for (const entry of ['main', 'stage', 'adventure', 'worlds']) {
  const isGame = entry==='adventure'||entry==='worlds'
  const outfile = join(out, entry + '.js')
  await build({
    absWorkingDir: root, entryPoints: [isGame ? 'src/rpg/main.ts' : 'src/browser/' + entry + '.ts'],
    bundle: true, format: 'iife', outfile, target: 'es2022', minify: true,
    define: { WORLD_DEMO:String(entry==='worlds'), ...(isGame ? nav : {}), BOOKSHOP_PACKS: JSON.stringify(books), COURT_TEMPLATE:JSON.stringify(courtTemplate) },
  })
  const size = (await stat(outfile)).size
  if(entry!=='worlds') bytes += size
  console.log(entry, size, 'bytes')
}
console.log(books.length, 'reader portals, 3 RPG shelves,', bytes, 'bytes of runtime files in', out)

// The stand-alone edition contains just the RPG. Keep the older reader in the directory build.
const assets = {}
for (const file of new Set([...maps, ...books.flatMap(b => b.actors.map(a => a.portrait))])) {
  const mime = file.endsWith('.png') ? 'image/png' : 'image/webp'
  assets[file] = 'data:' + mime + ';base64,' + (await readFile(join(out,file))).toString('base64')
}
const text = file => readFile(join(out,file), 'utf8')
for(const edition of ['adventure','worlds']){
  const css=(await text('adventure.css'))+(edition==='worlds'?await readFile(join(root,'src/rpg/worlds.css'),'utf8'):'')
  if(edition==='worlds'){
    await writeFile(join(out,'worlds.css'),css)
    await writeFile(join(out,'worlds.html'),(await text('index.html')).replace('adventure.js','worlds.js').replace('adventure.css','worlds.css'))
  }
  const js = ('const RPG_ASSETS=' + JSON.stringify(assets) + ';\n' + await text(edition+'.js'))
    .replace(/<\/script/gi,'<\\/script').replaceAll('\r\n','\n')
  const hash = createHash('sha256').update(js).digest('base64')
  const html = (await text('index.html'))
    .replace("script-src 'self'", "script-src 'sha256-" + hash + "'")
    .replace('<link rel="stylesheet" href="adventure.css">', () => '<style>'+css+'</style>')
    .replace('<script defer src="adventure.js"></script>', '')
    .replace('<a href="archive.html">自由阅读与试营业</a>', '')
    .replace('id="archive" href="archive.html"', 'id="archive"')
    .replace('</body>', () => '<script>'+js+'</script></body>')
  await writeFile(join(root,'build',edition==='worlds'?'潮汐书局·作品之夜.html':'潮汐书局.html'), html)
  console.log('Standalone RPG', Buffer.byteLength(html), 'bytes')
}
