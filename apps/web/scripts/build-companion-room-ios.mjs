import { build } from 'vite'
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webRoot = path.resolve(__dirname, '..')
const tmpOut = path.resolve(webRoot, 'dist/companion-room-ios-tmp')
const iosDest = path.resolve(webRoot, '../ios/Folio/CompanionRoom/apothecary-room.html')

async function run() {
  rmSync(tmpOut, { recursive: true, force: true })
  await build({
    root: webRoot,
    configFile: false,
    logLevel: 'warn',
    build: {
      outDir: tmpOut,
      emptyOutDir: true,
      target: 'es2020',
      minify: true,
      lib: {
        entry: path.resolve(webRoot, 'src/features/worlds/companion/room/ios-entry/main.ts'),
        name: 'FolioApothecaryRoom',
        formats: ['iife'],
        fileName: () => 'room.js',
      },
    },
  })

  const jsCode = readFileSync(path.join(tmpOut, 'room.js'), 'utf8')
    .replace(/<\/script/gi, '<\\/script')

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover,user-scalable=no" />
<title>猫猫的药房</title>
<style>
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    overflow: hidden; background: #122229; color: #f8ecd2;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif;
    user-select: none; -webkit-user-select: none;
  }
  .shell { display: flex; flex-direction: column; width: 100%; height: 100%; }
  .topbar {
    display: flex; align-items: center; justify-content: space-between; gap: 6px;
    padding: calc(8px + env(safe-area-inset-top, 0px)) 10px 8px;
    background: linear-gradient(180deg, rgba(16,30,38,0.96), rgba(18,34,41,0.88));
    border-bottom: 1px solid rgba(242,198,128,0.18);
    flex-shrink: 0;
  }
  .actions { display: flex; align-items: center; gap: 5px; flex-wrap: nowrap; }
  button, select {
    min-height: 32px; padding: 0 10px; border-radius: 999px;
    border: 1px solid rgba(242,198,128,0.3);
    background: rgba(255,240,206,0.12); color: #fcefd4;
    font: 500 12.5px/1 -apple-system, "PingFang SC", sans-serif;
    white-space: nowrap;
  }
  button[aria-pressed="true"] {
    background: rgba(240,184,88,0.3); border-color: #ffd57e;
  }
  .btn-return { font-weight: 600; background: rgba(255,232,184,0.16); }
  .stage { position: relative; flex: 1 1 auto; min-height: 0; overflow: hidden; }
  canvas { display: block; width: 100%; height: 100%; touch-action: none; }
  .toast {
    position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
    max-width: 88%; padding: 7px 14px; border-radius: 999px;
    background: rgba(20,36,44,0.92); border: 1px solid rgba(255,224,154,0.44);
    color: #fff2d4; font-size: 13px; text-align: center; pointer-events: none;
  }
  .itembar {
    position: absolute; bottom: calc(10px + env(safe-area-inset-bottom, 0px));
    left: 50%; transform: translateX(-50%);
    max-width: calc(100% - 20px);
    display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px;
    padding: 7px 10px; border-radius: 16px;
    background: rgba(18,32,39,0.92); border: 1px solid rgba(242,198,128,0.36);
  }
  .itembar[hidden], .toast[hidden] { display: none; }
  .item-label { font-size: 12px; font-weight: 600; color: #ffe2a4; padding-right: 2px; }
  select { background: #213740; min-height: 28px; font-size: 12px; }
  .itembar button { min-height: 28px; font-size: 12px; padding: 0 9px; }
</style>
</head>
<body>
<div class="shell">
  <header class="topbar">
    <button id="btn-return" type="button" class="btn-return">‹ 返回对话</button>
    <div class="actions">
      <button id="btn-craft" type="button" aria-pressed="false">铺竹垫</button>
      <button id="btn-walk" type="button">出门走一圈</button>
      <button id="btn-sound" type="button" aria-pressed="false">静音</button>
      <button id="btn-reset" type="button" aria-label="清空这间药房">清空</button>
    </div>
  </header>
  <main class="stage">
    <canvas id="room-canvas" aria-label="猫猫的药房互动画布"></canvas>
    <div id="room-toast" class="toast" role="status" aria-live="polite" hidden></div>
    <div id="room-itembar" class="itembar" hidden>
      <span id="item-label" class="item-label"></span>
      <button id="item-act" type="button"></button>
      <button id="item-lock" type="button" aria-pressed="false"></button>
      <button id="item-link" type="button"></button>
      <select id="item-move" aria-label="移动位置到"></select>
    </div>
  </main>
</div>
<script>${jsCode}</script>
</body>
</html>
`

  mkdirSync(path.dirname(iosDest), { recursive: true })
  writeFileSync(iosDest, html, 'utf8')
  rmSync(tmpOut, { recursive: true, force: true })
  console.log(`Built offline iOS companion room bundle -> ${iosDest} (${Buffer.byteLength(html)} bytes)`)
}

run().catch(err => {
  console.error(err)
  process.exit(1)
})
