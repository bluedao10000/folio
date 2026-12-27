import { crosses, keepers, type Keeper, type Leaf } from '../content/margins.ts'
import { requests, terms, type Service } from '../content/requests.ts'

export const initialCash = 2
export const rent = 2
export type Receipt = {
  service: Service
  sent: Leaf
  bound: Leaf
  help: 'edit' | 'copy' | null
  ok: boolean
  cost: number
  postage: number
  income: number
  balance: number
}
export type Draft = {
  service: Service
  from?: Keeper
  to?: Keeper
}
type Phase =
  | { screen: 'orders' | 'receipt' | 'closing' }
  | { screen: 'send' | 'receive' | 'bind' | 'proof', draft: Draft }
export type Shop = {
  round: number
  archive: readonly Keeper[]
  invited: Keeper | null
  receipts: readonly Receipt[]
  phase: Phase
}
export type Move =
  | { type: 'accept', service: Service }
  | { type: 'choose', person: Keeper }
  | { type: 'bind' | 'copy' | 'back' | 'aid' | 'decline' | 'next' }
  | { type: 'reopen', person: Keeper | null }

export function fresh(): Shop {
  return { round: 1, archive: [], invited: null, receipts: [], phase: { screen: 'orders' } }
}
export const cash = (s: Shop) => s.receipts.at(-1)?.balance ?? initialCash
export const friendList = (s: Shop) => [...new Set([
  ...(s.invited ? [s.invited] : []),
  ...s.receipts.filter(r => r.ok && r.service === 'stay').map(r => r.bound[1])
])]
export const archive = (s: Shop) => [...new Set([...s.archive, ...friendList(s)])]
export function borrowed(s: Shop): Leaf | null {
  const last = s.receipts.at(-1)
  return last?.ok && last.service === 'lend' ? last.bound : null
}
export function order(s: Shop, service: Service, index = s.receipts.length) {
  // A different rotation keeps recovery possible after a missed opening, even in later issues.
  const offset = (s.round - 1) % requests.length
  const slot = service === 'lend' ? (index + offset) % 3 : [[0,1,2], [2,1,0], [1,0,2]][offset]![index]!
  return requests[slot]![service]
}

export function status(s: Shop) {
  const bound = s.receipts.filter(r => r.ok)
  const unique = new Set(bound.filter(r => r.help !== 'edit').map(r => [...r.bound].sort().join('/'))).size
  const stays = bound.filter(r => r.service === 'stay').length
  const won = s.receipts.length === 3 && cash(s) >= 1 && unique >= 2 && stays > 0
  return { unique, stays, won, completed: bound.length }
}

export function fee(s: Shop, who: Keeper) {
  const loan = borrowed(s)
  return loan?.[0] === who ? 2 : loan?.[1] === who ? 1 : 0
}

// On closing night there is no staff the next morning to retrieve a loan.
export function postage(s: Shop, service: Service, lead: Keeper) {
  return s.receipts.length === 2 && service === 'lend' && !friendList(s).includes(lead) ? 2 : 0
}

export function quote(s: Shop, pair: Leaf) {
  const cost = fee(s, pair[0]) + fee(s, pair[1])
  const friends = friendList(s)
  const unused = !s.receipts.some(r => r.help)
  const discount = unused ? Math.max(...pair.map(id => friends.includes(id) ? fee(s, id) : 0)) : 0
  return { cost, discount }
}

function chosen(draft: Draft): Leaf {
  if (!draft.from || !draft.to || !crosses(draft.from, draft.to)) throw new Error('Invalid binding')
  return [draft.from, draft.to]
}

export function offer(s: Shop) {
  if (s.phase.screen !== 'proof' && s.phase.screen !== 'bind') return null
  const pair = chosen(s.phase.draft)
  const need = order(s, s.phase.draft.service).pair
  const hit = pair.filter(id => need.includes(id))
  const penpal = hit[0]
  const replacement = need.find(id => !pair.includes(id))
  if (!penpal || !replacement || !friendList(s).includes(penpal) || s.receipts.some(r => r.help)) return null
  const corrected: Leaf = pair[0] === penpal ? [penpal, replacement] : [replacement, penpal]
  return { penpal, replacement, corrected, cost: quote(s, corrected).cost }
}

function closeNight(s: Shop, help: Receipt['help']): Shop {
  if (s.phase.screen !== 'proof' && s.phase.screen !== 'bind') return s
  const { draft } = s.phase
  const sent = chosen(draft)
  const { service } = draft
  const correction = offer(s)
  const bound = help === 'edit' && correction ? correction.corrected : sent
  const { cost: gross, discount } = quote(s, bound)
  const cost = gross - (help === 'copy' ? discount : 0)
  const ok = order(s, service).pair.every(id => bound.includes(id))
  const income = ok ? terms[service].income : 0
  const dispatchFee = ok ? postage(s, service, bound[0]) : 0
  const balance = cash(s) + income - cost - dispatchFee - rent
  const receipt = { service, sent, bound, help, ok, cost, postage: dispatchFee, income, balance }
  return { ...s, receipts: [...s.receipts, receipt], phase: { screen: 'receipt' } }
}

export function move(s: Shop, action: Move): Shop {
  const p = s.phase
  const go = (phase: Phase): Shop => ({ ...s, phase })
  switch (action.type) {
    case 'accept':
      if (p.screen !== 'orders' || (action.service !== 'lend' && action.service !== 'stay')) return s
      return go({ screen: 'send', draft: { service: action.service } })
    case 'choose': {
      if (!keepers.includes(action.person)) return s
      if (p.screen === 'send') return go({ screen: 'receive', draft: { ...p.draft, from: action.person } })
      if (p.screen !== 'receive' || !p.draft.from || !crosses(p.draft.from, action.person)) return s
      return go({ screen: 'bind', draft: { ...p.draft, to: action.person } })
    }
    case 'back':
      if (p.screen === 'send') return go({ screen: 'orders' })
      if (p.screen === 'receive') return go({ screen: 'send', draft: { service: p.draft.service } })
      if (p.screen === 'bind') return go({ screen: 'receive', draft: { service: p.draft.service, from: p.draft.from } })
      return s
    case 'bind':
      if (p.screen !== 'bind') return s
      return offer(s) ? go({ screen: 'proof', draft: p.draft }) : closeNight(s, null)
    case 'copy':
      if (p.screen !== 'bind' || !quote(s, chosen(p.draft)).discount) return s
      return closeNight(s, 'copy')
    case 'aid':
      return p.screen === 'proof' && offer(s) ? closeNight(s, 'edit') : s
    case 'decline':
      return p.screen === 'proof' ? closeNight(s, null) : s
    case 'next':
      if (p.screen !== 'receipt') return s
      return go({ screen: s.receipts.length === 3 ? 'closing' : 'orders' })
    case 'reopen': {
      if (p.screen !== 'closing') return s
      const roster = archive(s)
      if (action.person !== null && !roster.includes(action.person)) return s
      return { ...fresh(), round: s.round + 1, archive: roster, invited: action.person }
    }
    default: return s
  }
}

// Only store the decisions of the current issue. Replay them to derive the entire ledger.
function steps(s: Shop): Move[] {
  const events: Move[] = []
  function draft(d: Draft) {
    events.push({ type: 'accept', service: d.service })
    if (d.from) events.push({ type: 'choose', person: d.from })
    if (d.to) events.push({ type: 'choose', person: d.to })
  }
  s.receipts.forEach((r, i) => {
    draft({ service: r.service, from: r.sent[0], to: r.sent[1] })
    events.push({ type: r.help === 'copy' ? 'copy' : 'bind' })
    if (r.help === 'edit') events.push({ type: 'aid' })
    // Declines are only valid when a reply was offered.
    if (!r.ok && !r.help) {
      const before = { ...s, receipts: s.receipts.slice(0, i), phase: { screen: 'bind' as const,
        draft: { service: r.service, from: r.sent[0], to: r.sent[1] } } }
      if (offer(before)) events.push({ type: 'decline' })
    }
    if (i < s.receipts.length - 1 || s.phase.screen !== 'receipt') events.push({ type: 'next' })
  })
  if ('draft' in s.phase) draft(s.phase.draft)
  if (s.phase.screen === 'proof') events.push({ type: 'bind' })
  return events
}
export function save(s: Shop, edition: string) {
  return JSON.stringify({ v: 1, edition, round: s.round, archive: s.archive, invited: s.invited, steps: steps(s) })
}
export function restore(raw: string | null, edition: string): Shop {
  try {
    const data = JSON.parse(raw ?? 'null')
    if (data?.v !== 1 || data.edition !== edition || !Number.isSafeInteger(data.round) || data.round < 1
      || !Array.isArray(data.archive) || data.archive.length > 4 || !data.archive.every((id: Keeper) => keepers.includes(id))
      || (data.invited !== null && !data.archive.includes(data.invited)) || (data.round === 1 && data.archive.length)
      || !Array.isArray(data.steps) || data.steps.length > 18) return fresh()
    let s: Shop = { ...fresh(), round: data.round, archive: [...new Set<Keeper>(data.archive)], invited: data.invited }
    for (const action of data.steps) {
      if (action.type === 'reopen') return fresh()
      const next = move(s, action)
      if (next === s) return fresh()
      s = next
    }
    return s
  } catch { return fresh() }
}
