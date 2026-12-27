import assert from 'node:assert/strict'
import test from 'node:test'
import {
  archive, borrowed, cash, fee, fresh, friendList, move, offer, order, quote, restore, save, status
} from '../src/core/shop.ts'

const edition = 'two-books@1'
const accept = service => ({ type: 'accept', service })
const choose = person => ({ type: 'choose', person })
const reopen = person => ({ type: 'reopen', person })
const draft = (service, from, to) => [accept(service), choose(from), choose(to)]

// Walk only public transitions. Check the save before moving beyond each screen.
function play(state, ...events) {
  for (const event of events) {
    const action = typeof event === 'string' ? { type: event } : event
    const next = move(state, action)
    assert.notEqual(next, state, JSON.stringify([state.phase, action]))
    const raw = save(next, edition)
    assert.deepEqual(restore(raw, edition), next, JSON.stringify([next.phase, action]))
    state = next
  }
  return state
}

function ignored(state, ...events) {
  const before = structuredClone(state)
  for (const event of events) {
    const action = typeof event === 'string' ? { type: event } : event
    assert.equal(move(state, action), state, JSON.stringify(action))
    assert.deepEqual(state, before)
  }
}

const captainStart = () => play(fresh(), ...draft('stay', 'spike', 'captain'), 'bind', 'next')

test('只允许跨书配对，退回改选不扣租、不记账', () => {
  ignored(fresh(), 'next', 'bind', 'copy', 'aid', 'decline', 'back', 'unknown', choose('mio'), accept('unknown'), reopen(null))
  for (const [first, other] of [['mio', 'captain'], ['captain', 'mio'], ['ein', 'spike'], ['spike', 'ein']]) {
    const selecting = play(fresh(), accept('lend'), choose(first))
    ignored(selecting, choose(first), choose(other), choose('jet'), 'bind', 'copy', 'next')
    const ready = play(selecting, choose(first === 'mio' || first === 'captain' ? 'ein' : 'mio'))
    ignored(ready, 'copy', 'decline', 'aid', choose(other), accept('stay'))
    assert.deepEqual(play(ready, 'back'), selecting)
    assert.deepEqual(play(ready, 'back', 'back', 'back'), fresh())
  }
})

test('退书无收益，照收租与拓印费，不登记借出及笔友', () => {
  for (const service of ['stay', 'lend']) {
    const failed = play(fresh(), ...draft(service, 'mio', 'spike'), 'bind')
    assert.deepEqual(failed.receipts, [{
      service, sent: ['mio', 'spike'], bound: ['mio', 'spike'],
      help: null, ok: false, cost: 0, postage: 0, income: 0, balance: 0
    }])
    assert.equal(borrowed(failed), null)
    assert.deepEqual(friendList(failed), [])
    assert.deepEqual(status(failed), { completed: 0, stays: 0, unique: 0, won: false })
  }
  const night2 = play(fresh(), ...draft('lend', 'mio', 'ein'), 'bind', 'next')
  const failed = play(night2, ...draft('lend', 'ein', 'mio'), 'bind')
  assert.equal(failed.receipts[1].cost, 3)
  assert.equal(failed.receipts[1].income, 0)
  assert.equal(cash(failed), -1)
  assert.equal(borrowed(failed), null)
})

test('外借按当晚实际首签收两币、回签一币。复用时方向无关，下一夜归还', () => {
  for (const pair of [['mio', 'ein'], ['ein', 'mio']]) {
    const night2 = play(fresh(), ...draft('lend', ...pair), 'bind', 'next')
    assert.equal(cash(night2), 4)
    assert.deepEqual(friendList(night2), [])
    assert.deepEqual(borrowed(night2), pair)
    assert.equal(fee(night2, pair[0]), 2)
    assert.equal(fee(night2, pair[1]), 1)
    assert.equal(fee(night2, 'spike'), 0)
    assert.deepEqual(quote(night2, [...pair].reverse()), { cost: 3, discount: 0 })
    const night3 = play(night2, ...draft('lend', 'ein', 'captain'), 'bind', 'next')
    const price = pair[0] === 'ein' ? 2 : 1
    assert.equal(night3.receipts[1].cost, price)
    assert.equal(cash(night3), 6 - price)
    assert.equal(fee(night3, 'mio'), 0)
    assert.deepEqual(borrowed(night3), ['ein', 'captain'])
    assert.equal(fee(night3, 'ein'), 2)
    assert.equal(fee(night3, 'captain'), 1)
  }
})

test('留店只结交收签人。未结交的发签人命中时不能代笔', () => {
  const second = captainStart()
  assert.deepEqual(friendList(second), ['captain'])
  assert.equal(cash(second), 1)
  assert.equal(borrowed(second), null)
  const miss = play(second, ...draft('stay', 'captain', 'spike'))
  assert.equal(offer(miss), null)
  assert.equal(play(miss, 'bind').phase.screen, 'receipt')
  const reversed = play(fresh(), ...draft('stay', 'captain', 'spike'), 'bind', 'next')
  assert.deepEqual(friendList(reversed), ['spike'])
  const corrected = play(reversed, ...draft('stay', 'spike', 'captain'), 'bind', 'aid')
  assert.deepEqual(corrected.receipts[1].bound, ['spike', 'mio'])
  assert.deepEqual(friendList(corrected), ['spike', 'mio'])
  assert.deepEqual(status(corrected), { unique: 1, stays: 2, completed: 2, won: false })
})

test('改签能收款但不计独立署名，反向重复搭档不能获胜，回信消耗后不能再免拓印', () => {
  const pending = play(captainStart(), ...draft('lend', 'captain', 'spike'), 'bind')
  assert.equal(pending.phase.screen, 'proof')
  assert.equal(pending.receipts.length, 1)
  assert.deepEqual(offer(pending), {
    penpal: 'captain', replacement: 'ein', corrected: ['captain', 'ein'], cost: 0
  })
  ignored(pending, 'bind', 'next', 'copy', 'back')
  const receipt = play(pending, 'aid')
  assert.deepEqual(receipt.receipts[1], {
    service: 'lend', sent: ['captain', 'spike'], bound: ['captain', 'ein'],
    help: 'edit', ok: true, income: 4, cost: 0, postage: 0, balance: 3
  })
  ignored(receipt, 'bind', 'decline', 'aid', 'copy', 'back', reopen(null))
  const last = play(receipt, 'next', ...draft('lend', 'captain', 'spike'))
  assert.deepEqual(quote(last, ['captain', 'spike']), { cost: 2, discount: 0 })
  ignored(last, 'copy')
  const closing = play(last, 'bind', 'next')
  assert.equal(cash(closing), 3)
  assert.deepEqual(status(closing), { unique: 1, stays: 1, completed: 3, won: false })
})

test('拒绝改签会退书，回信机会留到下一夜，拒绝记录可重放', () => {
  const rejected = play(captainStart(), ...draft('lend', 'captain', 'spike'), 'bind', 'decline')
  assert.equal(rejected.phase.screen, 'receipt')
  assert.equal(rejected.receipts[1].ok, false)
  assert.equal(rejected.receipts[1].help, null)
  assert.equal(cash(rejected), -1)
  ignored(rejected, 'decline', 'aid', 'bind')
  const reconsidered = play(rejected, 'next', ...draft('lend', 'ein', 'captain'), 'bind')
  assert.equal(reconsidered.phase.screen, 'proof')
  assert.deepEqual(offer(reconsidered).corrected, ['spike', 'captain'])
  const closed = play(reconsidered, 'aid', 'next')
  assert.equal(status(closed).unique, 1)
  assert.equal(status(closed).won, false)
})

function firstClosing() {
  return play(captainStart(), ...draft('lend', 'ein', 'captain'), 'bind', 'next',
    ...draft('lend', 'captain', 'spike'), 'copy', 'next')
}

test('三夜封账、重复结算与新周目邀请。旧藏不自动成为新笔友', () => {
  const closed = firstClosing()
  assert.equal(closed.phase.screen, 'closing')
  assert.equal(closed.receipts[2].help, 'copy')
  assert.equal(closed.receipts[2].cost, 0)
  assert.equal(cash(closed), 5)
  assert.equal(status(closed).won, true)
  assert.deepEqual(archive(closed), ['captain'])
  ignored(closed, 'next', 'bind', 'copy', 'aid', accept('lend'), reopen('spike'))
  const none = play(closed, reopen(null))
  assert.deepEqual(none, { ...fresh(), round: 2, archive: ['captain'] })
  assert.deepEqual(friendList(none), [])
  assert.equal(cash(none), 2)
  assert.deepEqual(order(none, 'lend').pair, ['captain', 'ein'])
  assert.deepEqual([0, 1, 2].map(i => order(none, 'stay', i).pair), [
    ['mio', 'ein'], ['mio', 'spike'], ['captain', 'spike']
  ])
  const invited = play(closed, reopen('captain'))
  assert.deepEqual(friendList(invited), ['captain'])
  assert.equal(invited.receipts.length, 0)
  ignored(invited, reopen('captain'), 'next')
})

test('新周目刷新一次回信。免拓印只抵笔友一端并与改签共用', () => {
  const round2 = play(firstClosing(), reopen('captain'))
  const second = play(round2, ...draft('lend', 'captain', 'ein'), 'bind', 'next')
  assert.deepEqual(quote(second, ['ein', 'captain']), { cost: 3, discount: 2 })
  const choice = play(second, ...draft('lend', 'ein', 'captain'))
  const corrected = play(choice, 'bind', 'aid')
  assert.deepEqual(corrected.receipts[1].bound, ['spike', 'captain'])
  assert.equal(corrected.receipts[1].cost, 2)
  assert.equal(corrected.receipts[1].income, 4)
  const missed = play(choice, 'copy')
  assert.equal(missed.receipts[1].cost, 1)
  assert.equal(missed.receipts[1].income, 0)
  const waived = play(second, ...draft('lend', 'captain', 'spike'), 'copy')
  assert.equal(waived.receipts[1].cost, 0)
  assert.equal(cash(waived), 6)
  ignored(waived, 'copy', 'aid', 'bind')
  const last = play(waived, 'next', ...draft('stay', 'captain', 'ein'))
  assert.equal(offer(last), null)
  ignored(last, 'copy', 'aid')
  assert.equal(play(last, 'bind').receipts[2].ok, false)
})

test('无法解析、过期、伪造邀请、非法步骤和超长档案回到开店状态', () => {
  const valid = save(firstClosing(), edition)
  const snapshot = JSON.parse(valid)
  for (const raw of [null, '', 'null', '{', '[]', 'true']) assert.deepEqual(restore(raw, edition), fresh())
  assert.deepEqual(restore(valid, edition + '-new'), fresh())
  for (const patch of [
    { v: 2 }, { round: 0 }, { round: 1.5 }, { round: Number.MAX_SAFE_INTEGER + 1 },
    { archive: ['captain'] }, { round: 2, archive: ['jet'] }, { round: 2, archive: ['mio'], invited: 'ein' },
    { archive: null }, { round: 2, archive: Array(5).fill('mio') }, { steps: {} },
    { steps: [...snapshot.steps, reopen(null)] },
    ...[[null], ['bad'], ['aid'], ['bind'], ['next'], ['copy'], ['back', 'unknown']].map(types => ({
      steps: [accept('lend'), ...types.map(type => type === null ? null : { type })]
    })),
    { steps: draft('stay', 'captain', 'mio') },
    { steps: [accept('stay'), choose('jet')] },
    { steps: [...Array.from({ length: 9 }, () => [accept('stay'), { type: 'back' }]).flat(), accept('lend')] }
  ]) {
    assert.deepEqual(restore(JSON.stringify({ ...snapshot, ...patch }), edition), fresh(), JSON.stringify(patch))
  }
  const forged = { ...snapshot, balance: 999, receipts: [{ balance: 999 }], phase: { screen: 'orders' } }
  assert.deepEqual(restore(JSON.stringify(forged), edition), firstClosing())
})

test('末夜外借只看首签是否来自笔友，免回邮不消耗校对机会', () => {
  const third = play(fresh(), ...draft('stay', 'captain', 'spike'), 'bind', 'next',
    ...draft('stay', 'spike', 'mio'), 'bind', 'next')
  const costly = play(third, ...draft('lend', 'captain', 'spike'), 'bind', 'next')
  const free = play(third, ...draft('lend', 'spike', 'captain'), 'bind', 'next')
  assert.equal(costly.receipts[2].postage, 2)
  assert.equal(free.receipts[2].postage, 0)
  assert.equal(free.receipts[2].help, null)
  assert.equal(cash(costly), 0)
  assert.equal(cash(free), 2)
  assert.equal(status(costly).won, false)
  assert.equal(status(free).won, true)
  const rejected = play(third, ...draft('lend', 'captain', 'ein'), 'bind')
  assert.equal(rejected.receipts[2].postage, 0)
})
