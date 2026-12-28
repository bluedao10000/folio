// Encode the recorded frames, verify the decoded movie, and export the README loop.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const root = fileURLToPath(new URL('../../', import.meta.url))
const dir = resolve(process.env.MAOMAO_BUILD || join(root, '.local/maomao'))
const path = name => join(dir, name)
const video = path('maomao-companion-chat.mp4')
const wav = path('foley.wav')
const frames = path('frames/%04d.png')
const keys = [0, 19, 46, 79, 135, 189, 207, 237, 409, 436, 467, 487, 566, 613, 665, 723]
const fps = 30, duration = 25
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'inherit'] })
const ffmpeg = (...args) => run('ffmpeg', '-nostdin', '-v', 'error', '-xerror', '-y', ...args)
const timeline = JSON.parse(await readFile(path('timeline.json')))
assert.equal(timeline.length, fps * duration)
assert.ok(timeline.every((frame, i) => frame.frame === i && !frame.problem))
for (const sub of ['keyframes', 'loop']) await mkdir(path(sub), { recursive: true })
run('python3', join(root, 'tools/maomao/foley.py'), '--events', path('events.json'),
  '--duration', duration, '--out', wav)
ffmpeg('-framerate', fps, '-i', frames, '-i', wav, '-map', '0:v', '-map', '1:a',
  '-vf', 'scale=1080:1920:flags=lanczos:out_color_matrix=bt709,setsar=1,format=yuv420p',
  '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
  '-c:v', 'libx264', '-preset', 'medium', '-threads', 6, '-g', 60, '-crf', 15,
  '-af', 'volume=1.25dB', '-c:a', 'aac', '-ar', 48000, '-b:a', '192k', '-t', duration,
  '-metadata', 'title=猫猫陪聊 · 簪子换牛黄？', '-metadata', 'comment=Folio 实机演示 · 预设剧情与回复时间',
  '-movflags', '+faststart', video)
const probe = run('ffprobe', '-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', video)
await writeFile(path('ffprobe.json'), probe)
const { streams, format } = JSON.parse(probe)
assert.equal(streams.length, 2)
const [v, a] = streams
assert.deepEqual([v.width, v.height, v.codec_name, v.pix_fmt, v.avg_frame_rate, Number(v.nb_read_frames)],
  [1080, 1920, 'h264', 'yuv420p', '30/1', fps * duration])
assert.deepEqual([a.codec_name, a.sample_rate, a.channels], ['aac', '48000', 2])
for (const stream of [v, a, format]) assert.ok(Math.abs(Number(stream.duration) - duration) < .025)
console.log('Verified H.264 + stereo AAC:', format.size, 'bytes,', v.nb_read_frames, 'frames')

// A resize during CDP capture clears the canvas even when both atlases report
// ready. Check two distant props on every decoded frame. Maomao can stand
// directly in front of the lantern or the pinwheel, but never both.
const lightAt = (x, y) => ffmpeg('-i', video, '-vf', 'crop=24:30:' + x + ':' + y + ',format=gray',
  '-an', '-f', 'rawvideo', '-')
const lantern = lightAt(108, 586)
const pinwheel = lightAt(962, 412)
const patch = 24 * 30
assert.equal(lantern.length, patch * timeline.length)
assert.equal(pinwheel.length, lantern.length)
for (const { frame } of timeline) {
  const lit = pixels => pixels.subarray(frame * patch, (frame + 1) * patch).some(x => x > 140)
  assert.ok(lit(lantern) || lit(pinwheel), 'Empty stage in decoded frame ' + frame)
}
const samples = ffmpeg('-i', video, '-vn', '-ac', 1, '-ar', 8000, '-f', 's16le', '-')
assert.ok(samples.length >= duration * 16000 - 2)
for (const { time, type } of JSON.parse(await readFile(path('events.json')))) {
  let peak = 0
  for (let i = Math.floor(time * 8000) * 2; i < Math.min((time + .18) * 16000, samples.length); i += 2)
    peak = Math.max(peak, Math.abs(samples.readInt16LE(i)))
  assert.ok(peak > 20, 'Silent effect: ' + type + ' at ' + time)
}
const keyFiles = path('keyframes/frame-%02d.png')
ffmpeg('-i', video, '-vf', 'select=' + keys.map(n => 'eq(n\\,' + n + ')').join('+'),
  '-fps_mode', 'vfr', keyFiles)
ffmpeg('-i', keyFiles, '-vf', 'scale=336:598:flags=lanczos,tile=4x4:padding=8:margin=8:color=0x27403d',
  '-frames:v', 1, path('keyframes.png'))
await writeFile(path('keyframes/times.json'), JSON.stringify(keys.map(n => n / fps)))
console.log('Verified all stage frames and sound cues. Extracted', keys.length, 'keyframes.')

// Use the same lossless masters as the MP4 to avoid a second lossy conversion.
const loop = path('demo.webp')
const count = 150
ffmpeg('-framerate', fps, '-start_number', 315, '-i', frames, '-vf',
  'select=not(mod(n\\,2)),scale=720:1280:flags=lanczos', '-fps_mode', 'passthrough',
  '-frames:v', count, path('loop/%03d.png'))
for (const quality of [88, 82, 76]) {
  const options = ['-loop', 0, '-lossy', '-q', quality, '-m', 4]
  for (let i = 0; i < count; i++) {
    const delay = Math.round((i + 1) * 1000 / 15) - Math.round(i * 1000 / 15)
    options.push('-d', delay, path('loop/' + String(i + 1).padStart(3, '0') + '.png'))
  }
  run('img2webp', ...options, '-o', loop)
  if ((await stat(loop)).size < 5_000_000) break
}
const size = (await stat(loop)).size
assert.ok(size < 5_000_000)
const webp = await sharp(loop, { animated: true }).metadata()
assert.deepEqual([webp.width, webp.pageHeight, webp.loop, webp.delay.reduce((x,y) => x + y, 0)],
  [720, 1280, 0, 10000])
await mkdir(join(root, 'docs/assets'), { recursive: true })
await copyFile(loop, join(root, 'docs/assets/demo.webp'))
console.log('Verified WebP:', size, 'bytes,', webp.pages, 'frames, looping 10s')
