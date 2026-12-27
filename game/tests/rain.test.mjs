import test from 'node:test'
import assert from 'node:assert/strict'
import { RainRun, along, bowl, length, quiet, road, traces, wick } from '../src/rain/scene.ts'

// Use only actions available to the player. Never set a stage, drop a seed, or teleport.
function shop(seedIndex, fps = 60) {
  const run = new RainRun(seedIndex), sounds = [], effects = []
  run.sound = cue => sounds.push(cue)
  run.effect = id => effects.push(id)
  function advance(seconds, input = quiet) {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      run.step(1 / fps, input)
      for (const actor of [run.player, run.dog]) {
        assert.ok(road(actor), '角色走出了可行走区域')
        assert.ok(Number.isFinite(actor.x + actor.y + actor.phase))
      }
    }
  }
  function until(check, seconds = 5, input = quiet) {
    for (let i = 0; i < Math.round(seconds * fps) && !check(); i++) advance(1 / fps, input)
    assert.ok(check(), '操作超时，阶段 ' + run.stage + '，本轮位置 ' + run.seedIndex + '，时间 ' + run.time.toFixed(2))
  }
  function pet() {
    run.tap(along(run.dog, 0, -32))
    until(() => run.stage === 'borrow')
    until(() => !run.petting)
  }
  function light() {
    pet()
    run.tap(wick)
    until(() => run.stage === 'trace')
    until(() => run.fly === null)
  }
  function sweep(point) {
    run.aim(point)
    run.release()
  }
  function find() {
    light()
    run.tap(traces[run.seedIndex])
    until(() => run.stage === 'lure')
  }
  function collect() {
    find()
    run.tap(bowl)
    until(() => run.stage === 'home')
  }
  return { run, sounds, effects, advance, until, pet, light, sweep, find, collect }
}

test('药屋 · 误点灯、提前找猫猫、空等都不会代替和狗相识', () => {
  const { run, advance, until, effects, sounds } = shop()
  assert.equal(run.seedIndex, 1)
  advance(7)
  run.tap(wick)
  advance(1)
  assert.equal(run.stage, 'meet')
  run.tap(run.maomao)
  advance(5)
  assert.equal(run.stage, 'meet')
  run.tap(run.dog)
  until(() => run.petting && run.dog.action === 'nuzzle')
  assert.equal(run.stage, 'borrow')
  assert.equal(run.player.action, 'pet')
  run.pet()
  assert.equal(run.pets, 1)
  assert.equal(effects.filter(e => e === 'heart').length, 1)
  until(() => run.dog.action === 'shake')
  assert.ok(sounds.includes('shake'))
  advance(4)
  assert.equal(run.stage, 'borrow')
})

test('药屋 · 三处都能藏金籽，第一下找对即可引导，仍需入碟并亲手交付', () => {
  for (const i of [0, 1, 2]) {
    const { run, find, until, advance, sounds } = shop(i)
    assert.equal(run.seedIndex, i)
    find()
    assert.equal(run.marks, 1)
    assert.equal(run.found, true)
    advance(3)
    assert.equal(run.stage, 'lure')
    run.cast(bowl)
    until(() => run.stage === 'home')
    assert.equal(length(run.seed, bowl), 0)
    advance(3)
    assert.equal(run.stage, 'home')
    run.tap(run.maomao)
    until(() => run.stage === 'together')
    run.tap(run.maomao)
    advance(3)
    assert.equal(run.stage, 'together')
    assert.equal(sounds.filter(s => s === 'home').length, 1)
  }
})

test('药屋 · 两处错误线索按任意先后试过，仍要找到真金籽', () => {
  for (const i of [0, 1, 2]) {
    for (const order of [[(i+1)%3,(i+2)%3],[(i+2)%3,(i+1)%3]]) {
      const { run, advance, until, sweep, light } = shop(i)
      light()
      for (const j of order) {
        sweep(traces[j])
        until(() => run.studied.has(j))
        assert.equal(run.stage, 'trace')
      }
      run.tap(traces[order[0]])
      advance(2)
      assert.equal(run.studied.size, 2)
      assert.equal(run.marks, 2)
      assert.equal(run.stage, 'trace')
      sweep(traces[i])
      until(() => run.stage === 'lure')
      run.tap(bowl)
      until(() => run.stage === 'home')
      run.tap(run.maomao)
      until(() => run.stage === 'together')
    }
  }
})

test('药屋 · 按住方向操纵纸鸟时人物留在原地，松开后继续搜寻', () => {
  const { run, advance, until, light } = shop()
  light()
  advance(.6)
  const start = { x: run.player.x, y: run.player.y }
  const target = traces[run.seedIndex]
  const dx = target.x - run.bird.x, dy = target.y - run.bird.y
  const n = Math.hypot(dx, dy)
  until(() => run.fly && length(run.fly, target) < 6, 4, { ...quiet, beam: true, x: dx / n, y: dy / n })
  assert.equal(run.beam, true)
  assert.equal(length(start, run.player), 0)
  until(() => run.stage === 'lure')
  assert.equal(run.beam, false)
  assert.equal(run.aiming, false)
})

test('药屋 · 交付后仍能走动、呼唤和抚摸小狗，奖励不会重复', () => {
  const { run, collect, advance, until, sounds } = shop()
  collect()
  run.tap(run.maomao)
  until(() => run.stage === 'together')
  advance(2.4)
  run.moveTo({ x: 598, y: 559 })
  until(() => run.path.length === 0)
  run.call()
  until(() => run.close)
  run.pet()
  until(() => run.player.action === 'pet' && run.dog.action === 'nuzzle')
  advance(3)
  assert.equal(run.stage, 'together')
  assert.equal(run.pets, 2)
  assert.equal(sounds.filter(s => s === 'home').length, 1)
})

test('药屋 · 呼唤、抚摸、键盘冲刺和刹车，停下不产生额外脚步', () => {
  const { run, sounds, effects, advance, until } = shop()
  run.action()
  run.call()
  assert.equal(sounds.filter(s => s === 'whistle').length, 1)
  until(() => run.close)
  run.action()
  assert.equal(run.petting, true)
  advance(.2)
  const right = { ...quiet, x: 1, sprint: true }
  until(() => run.nearLamp, 3, right)
  assert.equal(run.petting, false)
  assert.equal(run.player.action, 'run')
  assert.equal(sounds.filter(s => s === 'dash').length, 1)
  assert.ok(sounds.includes('step') && sounds.includes('paw'))
  assert.equal(effects.filter(e => e === 'step').length, sounds.filter(s => s === 'step').length)
  until(() => run.player.action === 'brake', .35)
  until(() => run.player.action === 'idle', .5)
  const stopped = { x: run.player.x, y: run.player.y }
  const steps = sounds.filter(s => s === 'step').length
  advance(.45)
  assert.equal(length(run.player, stopped), 0)
  assert.equal(sounds.filter(s => s === 'step').length, steps)
  run.action()
  until(() => run.stage === 'trace')
  assert.equal(run.warm, true)
})

test('药屋 · 在远处拖纸鸟借光，先触发灯光也会停步、清除路径并结束步态', () => {
  const { run, advance, until, sweep } = shop()
  run.call()
  advance(1.4)
  run.pet()
  advance(2)
  sweep(wick)
  until(() => run.stage === 'trace')
  advance(2)
  assert.equal(run.path.length, 0)
  assert.equal(run.marker, null)
  assert.equal(run.player.pace, 0)
  assert.equal(run.player.action, 'idle')
})

test('药屋 · 直接转向接管点击寻路，取消输入后不继续移动', () => {
  const { run, advance } = shop()
  run.tap(run.dog)
  advance(.12)
  assert.ok(run.path.length > 0)
  const x = run.player.x
  advance(.44, { ...quiet, x: 1 })
  assert.ok(run.player.x > x)
  assert.equal(run.path.length, 0)
  assert.equal(run.marker, null)
  run.cancel()
  const stopped = { x: run.player.x, y: run.player.y }
  advance(3)
  assert.equal(length(run.player, stopped), 0)
  assert.equal(run.stage, 'meet')
})

test('药屋 · 空地照明、提前放碟与越过线索都不能自动完成收集', () => {
  const { run, advance, until, light, sweep } = shop()
  light()
  sweep({ x: 440, y: 510 })
  advance(3)
  assert.equal(run.stage, 'trace')
  run.cast(bowl)
  advance(3)
  assert.equal(run.stage, 'trace')
  run.tap(traces[run.seedIndex])
  until(() => run.stage === 'lure')
  run.tap(run.maomao)
  advance(4)
  assert.equal(run.stage, 'lure')
  run.cast(bowl)
  until(() => run.stage === 'home')
  run.tap(run.maomao)
  until(() => run.stage === 'together')
})

test('药屋 · 远端线索照明有效，低频与常规输入都能抵达终点', () => {
  for (const [x, y, fps] of [[149, 410, 30], [1391, 590, 60]]) {
    const { run, light, sweep, until } = shop(1, fps)
    light()
    run.moveTo({ x, y })
    until(() => length(run.player, { x, y }) < 2, 7)
    sweep(traces[run.seedIndex])
    until(() => run.stage === 'lure', 7)
    run.tap(bowl)
    until(() => run.stage === 'home', 8)
    run.moveTo({ x, y })
    until(() => length(run.player, { x, y }) < 2, 8)
    run.tap(run.maomao)
    until(() => run.stage === 'together', 8)
  }
})

test('药屋 · 走到猫猫面前后按互动键交付', () => {
  const { run, collect, until, advance } = shop(2)
  collect()
  run.moveTo(along(run.maomao, 0, 80))
  until(() => run.path.length === 0)
  advance(.2)
  assert.equal(run.stage, 'home')
  run.action()
  until(() => run.stage === 'together')
})

test('药屋 · 拖光引偏后可重新接住金籽，途中金籽有持续位移，入碟前不会完成', () => {
  const { run, find, advance, until } = shop()
  find()
  const start = { ...run.seed }
  run.aim(start)
  advance(.45)
  for (let i = 1; i <= 45; i++) {
    run.aim(along(start, -i * 1.4, -i * 2.8))
    advance(1 / 30)
  }
  run.release()
  advance(4)
  assert.equal(run.stage, 'lure')
  assert.ok(length(run.seed, start) > 100)
  assert.ok(length(run.seed, bowl) > 280)
  run.tap(run.seed)
  until(() => length(run.bird, run.seed) < 30)
  const distance = length(run.seed, bowl)
  run.aim(bowl)
  run.release()
  advance(.32)
  assert.equal(run.stage, 'lure')
  assert.ok(length(run.seed, bowl) < distance)
  until(() => run.stage === 'home')
  assert.equal(length(run.seed, bowl), 0)
})

test('药屋 · 光线只短暂扫过线索，移开后不计作查验', () => {
  const { run, light, until, advance, sweep } = shop()
  light()
  run.aim(traces[1])
  until(() => run.shine > .08)
  sweep({ x: 315, y: 712 })
  advance(2.7)
  assert.equal(run.shine, 0)
  assert.equal(run.studied.size, 0)
  assert.equal(run.stage, 'trace')
  assert.equal(run.found, false)
  run.tap(traces[1])
  until(() => run.stage === 'lure')
  assert.deepEqual([...run.studied], [1])
})

test('药屋 · 交还后再聊，猫猫只给小狗一次点心', () => {
  const {run,collect,until,advance,sounds}=shop()
  collect()
  run.tap(run.maomao)
  until(()=>run.stage==='together')
  advance(2)
  assert.equal(run.rewarded,false)
  run.tap(run.maomao)
  assert.equal(run.treating,true)
  const t=run.treatAt
  advance(3)
  assert.equal(run.treating,false)
  run.tap(run.maomao)
  assert.equal(run.treatAt,t)
  assert.equal(sounds.filter(id=>id==='home').length,1)
})

test('药屋 · 引偏到院角后，直接点碟子仍能把金籽引回',()=>{
  const {run,find,advance,until}=shop()
  find()
  run.cast({x:528,y:472})
  advance(4)
  assert.ok(length(run.seed,bowl)>270)
  run.tap(bowl)
  until(()=>run.stage==='home')
})
