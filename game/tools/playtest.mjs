// Exhaust the production reducer, including the choice to keep a reply for a later night.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { archive, fresh, move, offer, quote, status, cash, save, restore } from '../src/core/shop.ts'
import { keepers, crosses } from '../src/content/margins.ts'

const pairs = keepers.flatMap(a => keepers.filter(b => crosses(a, b)).map(b => [a, b]))
const services = ['lend', 'stay']
const act = (s, type, extra) => {
  const next = move(s, { type, ...extra })
  assert.notEqual(next, s, type)
  return next
}

function bind(s, [service, from, to]) {
  let t = act(s, 'accept', { service })
  for (const person of [from, to]) t = act(t, 'choose', { person })
  return t
}
function* finishNight(s, allowHelp) {
  if (allowHelp && quote(s, [s.phase.draft.from, s.phase.draft.to]).discount) yield act(s, 'copy')
  const t = act(s, 'bind')
  if (t.phase.screen !== 'proof') yield t
  else {
    assert(offer(t))
    if (allowHelp) yield act(t, 'aid')
    yield act(t, 'decline')
  }
}
function* enumerate(s, allowHelp) {
  if (s.phase.screen === 'closing') { yield s; return }
  assert.equal(s.phase.screen, 'orders')
  for (const service of services) {
    for (const [from, to] of pairs) {
      const t = bind(s, [service, from, to])
      for (const night of finishNight(t, allowHelp)) yield* enumerate(act(night, 'next'), allowHelp)
    }
  }
}

function audit(start, allowHelp) {
  const out = { paths: 0, wins: 0, allThree: 0, allThreeWins: 0, samePairWins: 0, lostFirstThenWon: 0,
    alwaysLendWins: 0, alwaysStayWins: 0, bestCash: -Infinity, bestCashFriends: [], serviceWins: {}, perfectSSL: 0, perfectSSLWins: 0 }
  for (const s of enumerate(start, allowHelp)) {
    out.paths++
    assert.deepEqual(restore(save(s, 'check'), 'check'), s)
    const { won, completed } = status(s)
    const r = s.receipts
    if (cash(s) > out.bestCash) { out.bestCash = cash(s); out.bestCashFriends = [] }
    if (cash(s) === out.bestCash && !out.bestCashFriends.includes(archive(s).length)) out.bestCashFriends.push(archive(s).length)
    const mode = r.map(n => n.service === 'lend' ? 'L' : 'S').join('')
    if (completed === 3) out.allThree++
    if (mode === 'SSL' && completed === 3 && !r.some(item => item.help)) {
      out.perfectSSL++
      if (won) out.perfectSSLWins++
    }
    if (!won) continue
    out.wins++
    if (completed === 3) out.allThreeWins++
    out.serviceWins[mode] = (out.serviceWins[mode] ?? 0) + 1
    if (mode === 'LLL') out.alwaysLendWins++
    if (mode === 'SSS') out.alwaysStayWins++
    if (!r[0].ok) out.lostFirstThenWon++
    if (new Set(r.map(n => n.sent.slice().sort().join('/'))).size === 1) out.samePairWins++
  }
  return out
}

function play(start, moves) {
  let s = start
  for (const [service, from, to, reply] of moves) {
    const t = bind(s, [service, from, to])
    const result = act(t, reply === 'copy' ? 'copy' : 'bind')
    s = act(result.phase.screen === 'proof' ? act(result, reply === 'edit' ? 'aid' : 'decline') : result, 'next')
  }
  return s
}
const summarize = s => ({
  won: status(s).won, balance: cash(s), archive: archive(s),
  nights: s.receipts.map(r => ({ order: r.service, sent: r.sent, bound: r.bound, fee: r.cost, postage: r.postage, help: r.help, ok: r.ok, balance: r.balance }))
})
const base = audit(fresh(), false)
const full = audit(fresh(), true)
assert.equal(base.paths, 16 ** 3)
assert.equal(base.samePairWins + full.samePairWins, 0)
assert.equal(full.alwaysLendWins + full.alwaysStayWins, 0)
assert(base.lostFirstThenWon > 0)
assert(Object.keys(base.serviceWins).length >= 2)
const tail = [['stay','mio','spike'],['stay','ein','mio']]
const front = play(fresh(), [['lend','mio','ein'], ...tail])
const reverse = play(fresh(), [['lend','ein','mio'], ...tail])
assert(!status(front).won && status(reverse).won)
const recovery = play(fresh(), [['lend','captain','spike'], ['stay','mio','spike'], ['lend','spike','captain']])
assert(status(recovery).won)
const continued = act(reverse, 'reopen', { person: 'mio' })
const alone = act(reverse, 'reopen', { person: null })
const retry = [['stay','mio','spike','edit'], ['lend','spike','captain'], ['lend','mio','ein']]
const withFriend = play(continued, retry), withoutFriend = play(alone, retry)
assert(status(withFriend).won && !status(withoutFriend).won)
// Test that a carried contact can actually waive a charge, not just appear in the ledger.
const discountRoute = [['stay','mio','spike'], ['lend','spike','captain'], ['stay','spike','captain','copy']]
const discount = play(act(reverse,'reopen',{ person: 'spike' }), discountRoute)
assert.equal(discount.receipts[2].help, 'copy')
const continuation = act(withFriend, 'reopen', { person: null })
const nextIssue = audit(continued, true)
const thirdIssue = audit(continuation, true)
for (const sample of [base, full, nextIssue, thirdIssue]) {
  assert(sample.lostFirstThenWon > 0 && sample.wins < sample.paths)
  assert.equal(sample.samePairWins + sample.alwaysLendWins + sample.alwaysStayWins, 0)
}
const paper = JSON.parse(await readFile(new URL('../docs/design/neon-blind-result.txt', import.meta.url), 'utf8'))
const keys = { A: 'mio', B: 'captain', D: 'spike', F: 'ein' }
const route = paper.route.map(([service, a, b]) => [service === 'L' ? 'lend' : 'stay', keys[a], keys[b]])
const blind = play(fresh(), route)
const finalReversed = play(fresh(), [...route.slice(0,2), [route[2][0], route[2][2], route[2][1]]])
assert(!status(blind).won && status(finalReversed).won)
assert(base.perfectSSLWins > 0 && base.perfectSSLWins < base.perfectSSL)
const findings = {
  interpretation: 'Complete action histories, not people or probabilities. Optional branches count separately.',
  base, full, nextIssue, thirdIssue,
  comparisons: { blind: summarize(blind), finalReversed: summarize(finalReversed), front: summarize(front), reverse: summarize(reverse), recovery: summarize(recovery),
    withFriend: summarize(withFriend), withoutFriend: summarize(withoutFriend), discount: summarize(discount) }
}
await writeFile(new URL('../evidence/three-nights.json', import.meta.url), JSON.stringify(findings,null,2) + '\n')
console.log({ base, full, nextIssue, thirdIssue })
