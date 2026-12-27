import test from 'node:test'
import assert from 'node:assert/strict'
import { route, slide } from '../src/rpg/navigation.ts'

const point = (x, y) => ({ x, y })
const start = point(12, 52), goal = point(108, 52)
const empty = () => true
const room = ({ x, y }) => x < 128 && y < 128
function replay(path, walk, from = start) {
  for (const target of path) {
    const actual = slide(from, point(target.x - from.x, target.y - from.y), walk)
    assert.ok(Math.hypot(actual.x - target.x, actual.y - target.y) < 1e-7)
    from = target
  }
  return from
}

test('直路只保留终点，原地和已在互动范围不用走', () => {
  assert.deepEqual(route(start, goal, room), [goal])
  assert.deepEqual(route(start, start, room), [])
  assert.deepEqual(route(start, goal, room, 96), [])
  assert.deepEqual(route(point(12.5, 5.1), point(21.8, 10.7), room), [point(21.8, 10.7)])
})

test('绕过横在中间的墙，简化后的路线能用实际移动走通', () => {
  const walk = p => room(p) && (p.x < 44 || p.x > 76 || p.y > 76)
  const path = route(start, goal, walk)
  assert.ok(path.length >= 2 && path.length <= 4)
  assert.deepEqual(replay(path, walk), goal)
})

test('斜走和路径简化均无法穿过相接的两个墙角', () => {
  const walk = p => room(p) && ((p.x < 64 && p.y < 64) || (p.x >= 64 && p.y >= 64))
  assert.deepEqual(route(start, point(92, 92), walk, 8), [])
  assert.deepEqual(slide(point(60, 60), point(10, 10), walk), point(63, 63))
})

test('点入障碍停在近侧，互动距离不够则拒绝', () => {
  const wall = p => room(p) && p.x < 90
  assert.deepEqual(route(start, goal, wall), [point(89, 52)])
  assert.deepEqual(route(start, goal, wall, 19), [point(89, 52)])
  assert.deepEqual(route(start, goal, wall, 18), [])
})

test('正面无法互动时绕到另一侧，隔绝区域不能抵达', () => {
  const walk = p => room(p) && (p.y > 88 || p.x < 60 || p.x > 112)
  const end = replay(route(start, goal, walk, 8), walk)
  assert.ok(end.x > 112 && Math.hypot(end.x - goal.x, end.y - goal.y) <= 8)
  assert.deepEqual(route(start, goal, p => room(p) && (p.x < 60 || p.x > 112), 8), [])
})

test('高速移动无法穿过一像素墙，沿墙保留切向位移', () => {
  const wall = p => p.x < 60 || p.x >= 61
  assert.deepEqual(slide(start, point(240, 0), wall), point(59, 52))
  assert.deepEqual(slide(start, point(240, 120), wall), point(59, 172))
  assert.deepEqual(slide(start, point(-100, 100), empty), point(0, 152))
  assert.deepEqual(slide(point(1532, 1020), point(10, 10), empty), point(1535, 1023))
})

test('非法坐标与地图边界在调用碰撞函数前处理', () => {
  assert.deepEqual(route(start, point(1536, 0), empty), [])
  assert.deepEqual(route(start, point(0, 1024), empty), [])
  assert.deepEqual(route(start, goal, () => false), [])
  assert.deepEqual(slide(start, point(Infinity, 0), empty), start)
})
