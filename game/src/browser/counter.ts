import type { Portal } from '../core/journey.ts'
import { archive, borrowed, cash, fee, friendList, fresh, move, offer, order, postage, quote, rent, restore, save, status, type Move, type Shop } from '../core/shop.ts'
import { clues, findEdition, keepers, margin, port, type Keeper, type Leaf } from '../content/margins.ts'
import { terms, type Service } from '../content/requests.ts'
import { el, icon, picture } from './elements.ts'

const storageKey = 'folio.game.shop.v1'
const nights = ['第一夜', '第二夜', '第三夜']
const services: Service[] = ['lend', 'stay']
const goal = '亲手配对 2 种 · 至少 1 单留店 · 结余 1 币以上'

export function attachCounter(books: readonly Portal[], view: HTMLElement, stage: HTMLElement,
  exit: HTMLButtonElement, journal: HTMLButtonElement, log: HTMLDialogElement, notice: HTMLElement, leave: () => void) {
  const edition = findEdition(books)
  if (!edition) return null
  const { person, signature } = edition
  let s: Shop = fresh()
  try { s = restore(localStorage.getItem(storageKey), signature) }
  catch { notice.hidden = false }
  let active = false
  const actor = (id: Keeper) => person(id).actor
  const name = (id: Keeper) => actor(id).name
  const token = (id: Keeper) => actor(id).token
  const faces = (ids: readonly Keeper[]) => ids.map(name).join('、')
  function doMove(event: Move) {
    const next = move(s, event)
    if (s === next) return
    s = next
    try { localStorage.setItem(storageKey, save(s, signature)) }
    catch { notice.hidden = false }
    draw()
  }
  function action(key: string, text: string, event: Move, cls = 'primary') {
    const b = el('button', cls, text)
    b.dataset.shop = key
    b.onclick = () => doMove(event)
    if (cls === 'primary') b.append(icon('arrow'))
    return b
  }
  function goHome() {
    active = false
    leave()
    view.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }
  function escape() {
    if (['send', 'receive', 'bind'].includes(s.phase.screen)) doMove({ type: 'back' })
    else goHome()
  }
  function startButton() {
    const started = s.round !== 1 || s.phase.screen !== 'orders' || s.receipts.length > 0
    const start = el('button', 'primary', started ? '继续营业' : '三夜试营业')
    start.append(icon('arrow'))
    start.dataset.shop = 'start'
    start.onclick = () => { active = true; draw() }
    return start
  }
  const lastLoan = '末夜需寄回原稿，首签由笔友提供则免费，否则收 2 币。'
  function condition(key: Service) {
    return s.receipts.length === 2 && key === 'lend' ? lastLoan : terms[key].rule
  }
  function nextLetters(index: number) {
    const details = el('details', 'tomorrow')
    details.append(el('summary', '', '预读明夜来信'))
    for (const key of services) details.append(el('p', '', terms[key].name + ' · ' + order(s, key, index).wish))
    if (index === 2) details.append(el('p', '', lastLoan))
    return details
  }
  function showLedger() {
    const close = el('button', 'close')
    close.setAttribute('aria-label', '关闭营业簿')
    close.append(icon('close'))
    close.onclick = () => log.close()
    const title = el('h2', '', '营业簿')
    title.id = 'log-title'
    log.replaceChildren(close, title)
    const progress = status(s)
    log.append(el('h3', '', '第 ' + s.round + ' 期 · 结余 ' + cash(s) + ' 币'),
      el('p', 'hint', '已亲手配对 ' + progress.unique + ' 种，留店 ' + progress.stays + ' 单。' + goal + '才能续灯。'),
      el('p', 'hint', '每夜任选一封来信，两书各取一签。合订前随时改选。每夜固定支出 2 币，可以先赊账。退书不收款，已用拓印仍计费。'),
      el('p', 'hint', '外借收 4 币。两签随书离店一夜，明夜复用首签花 2 币，回签 1 币。末夜外借收取 2 币回邮费，首签是笔友则免收。留店收 1 币，收签人成为笔友。'),
      el('p', 'hint', '每期共用一次回信。可免笔友那一签的拓印费，或在只有笔友选对时让对方换掉另一签。代改照收款和交友，不计亲手配对。'))
    for (const [i, r] of s.receipts.entries()) {
      log.append(el('h3', '', nights[i] + ' · ' + order(s, r.service, i).title),
        el('p', 'hint', faces(r.bound) + ' · ' + (r.ok ? terms[r.service].name : '退书') +
          ' · 收 ' + r.income + ' − 拓印 ' + r.cost + ' − 回邮 ' + r.postage + ' − 灯油 2 → 余 ' + r.balance + ' 币'))
    }
    log.append(el('h3', '', '通信录 · ' + (s.receipts.some(r => r.help) ? '回信已用' : '本期可用一次回信')))
    for (const id of keepers) {
      const row = el('div', 'row')
      const relation = friendList(s).includes(id) ? '本期笔友' : archive(s).includes(id) ? '旧友' : '未通信'
      row.append(picture(actor(id).portrait), el('strong', '', name(id)), el('span', '', relation))
      log.append(row, el('p', 'memory', token(id) + ' · ' + clues[id]))
    }
    log.showModal()
    log.scrollTop = 0
  }
  function orders(w: HTMLElement) {
    const list = el('div', 'letters')
    const loan = borrowed(s)
    w.append(el('h1', '', '今夜，为谁留灯？'), el('p', 'target', goal))
    for (const key of services) {
      const request = order(s, key)
      const card = action(key, '', { type: 'accept', service: key }, 'request')
      const meta = el('span', 'stamp')
      meta.append(icon(key === 'lend' ? 'book' : 'mark'), terms[key].name, el('b', '', '收 ' + terms[key].income + ' 币'))
      const read = el('span', 'take', '接下这封信')
      read.append(icon('arrow'))
      card.append(meta, el('strong', '', request.title), el('span', 'wish', '“' + request.wish + '”'),
        el('span', 'rule', condition(key)), read)
      list.append(card)
    }
    const today = loan ? token(loan[0]) + '、' + token(loan[1]) + ' 尚未归还。' : '从两本书各选一人，把他们的书签合订。'
    w.append(list, el('p', 'aside', today + ' 每夜灯油 2 币，可赊账。'))
    if (s.receipts.length < 2) w.append(nextLetters(s.receipts.length + 1))
  }
  function choices(w: HTMLElement, service: Service, from?: Keeper) {
    w.append(el('h1', '', from ? '谁来接这张书签？' : '从谁的故事出发？'),
      el('p', 'prompt', '“' + order(s, service).wish + '”'))
    if (from) w.append(el('p', 'target', name(from) + ' 送来「' + token(from) + '」 · ' + clues[from]))
    const map = el('div', from ? 'destinations one' : 'destinations')
    for (const root of ['mio', 'ein'] as const) {
      if (from && port(root) === port(from)) continue
      const book = person(root).book
      const shelf = el('div', 'group')
      const top = el('div', 'bookhead')
      top.append(picture(book.backdrop), el('strong', '', book.title), el('span', '', book.place))
      shelf.append(top)
      for (const id of keepers.filter(a => port(a) === port(root))) {
        const b = action(id, '', { type: 'choose', person: id }, 'keeper')
        const label = el('span')
        const info = el('strong', '', name(id) + ' · ' + token(id))
        if (friendList(s).includes(id)) info.append(el('small', '', '笔友'))
        label.append(info, el('span', '', clues[id]))
        const cost = fee(s, id)
        if (cost) label.append(el('em', '', '拓印 ' + cost + ' 币'))
        b.append(picture(actor(id).portrait), label, icon('arrow'))
        shelf.append(b)
      }
      map.append(shelf)
    }
    w.append(map, el('p', 'aside', terms[service].name + ' · ' + condition(service)))
    if (s.receipts.length < 2) w.append(nextLetters(s.receipts.length + 1))
    w.append(action('back', from ? '重选首签' : '重选委托', { type: 'back' }, 'quiet'))
  }
  function spread(pair: Leaf) {
    const cards = el('div', 'pair')
    for (const [i, id] of pair.entries()) {
      if (i) cards.append(icon('arrow'))
      const leaf = el('div', 'leaf')
      const label = el('div')
      label.append(el('strong', '', token(id)), el('span', '', name(id)))
      leaf.append(picture(actor(id).portrait), label)
      cards.append(leaf)
    }
    return cards
  }
  function binding(w: HTMLElement, service: Service, pair: Leaf) {
    const preview = quote(s, pair)
    const details = order(s, service)
    const actions = el('div', 'paper-actions')
    const mail = postage(s, service, pair[0])
    const future = service === 'lend' ? '明夜复用「' + token(pair[0]) + '」需 2 币，「' + token(pair[1]) + '」需 1 币。' :
      '留店后，' + name(pair[1]) + ' 会成为笔友。'
    w.append(el('h1', '', details.title), el('p', 'prompt', '“' + details.wish + '”'),
      spread(pair), el('p', 'inscription', margin(pair)),
      el('p', 'target', terms[service].name + '收 ' + terms[service].income + ' 币 · 拓印 ' + preview.cost + ' 币 · 灯油 2 币'),
      el('p', 'aside', s.receipts.length === 2 && service === 'lend' ? (mail ? '末夜另付回邮费 2 币。换笔友做首签可免。' : '首签由笔友寄回，已免 2 币回邮费。') : future))
    if (preview.discount) actions.append(action('copy', '用回信省 ' + preview.discount + ' 币并交书', { type: 'copy' }, 'outline'))
    actions.append(action('bind', '合订交书', { type: 'bind' }), action('back', '重选回签', { type: 'back' }, 'quiet'))
    w.append(actions)
  }
  function proof(w: HTMLElement) {
    const help = offer(s)!
    const mail = s.phase.screen === 'proof' ? postage(s, s.phase.draft.service, help.corrected[0]) : 0
    w.append(el('h1', '', name(help.penpal) + ' 的回信'), spread(help.corrected),
      el('p', 'inscription', '“这本书还差一点。让我给你换成「' + token(help.replacement) + '」吧。”'),
      el('p', 'aside', '代改可保住本单，拓印 ' + help.cost + ' 币，回邮 ' + mail + ' 币。会用掉本期唯一回信，不计入亲手配对的种类。'))
    const actions = el('div', 'paper-actions')
    actions.append(action('aid', '接受改签', { type: 'aid' }), action('decline', '接受退书，保留回信', { type: 'decline' }, 'quiet'))
    w.append(actions)
  }
  function receipt(w: HTMLElement) {
    const r = s.receipts.at(-1)!
    const req = order(s, r.service, s.receipts.length - 1)
    const progress = status(s)
    const hint = r.ok ? (r.service === 'lend' ? (s.receipts.length === 3 ? '书签会在下期开门前寄回。' : '两张书签随书借出一夜。') : name(r.bound[1]) + ' 在通信录中留下了名字。') :
      '来客想读的是「' + token(req.pair[0]) + '」和「' + token(req.pair[1]) + '」。'
    w.append(el('h1', '', r.ok ? r.service === 'lend' ? '书被借走了' : '书留在灯下' : '书被退回了'),
      spread(r.bound), el('p', 'inscription', r.ok ? req.after : hint),
      el('p', 'target', '收款 ' + r.income + '  −  拓印 ' + r.cost + (r.postage ? '  −  回邮 ' + r.postage : '') + '  −  灯油 ' + rent + '  ·  结余 ' + r.balance + ' 币'),
      el('p', 'aside', (r.ok ? hint : req.pair.map(id => clues[id]).join('')) +
        (r.help === 'edit' ? ' 本单由笔友代改。' : '')),
      el('p', 'aside', '已亲手配对 ' + progress.unique + ' 种 · 留店 ' + progress.stays + ' 单'),
      action('next', s.receipts.length === 3 ? '三夜结账' : '开启下一夜', { type: 'next' }))
  }
  function closing(w: HTMLElement) {
    const result = status(s)
    w.dataset.win = result.won ? 'yes' : 'no'
    const reason = [cash(s) < 1 ? '灯油钱不足' : '', !result.stays ? '没有书留店' : '',
      result.unique < 2 ? '还需亲手配对两种不同的书签组合' : ''].filter(Boolean)
    w.append(el('h1', '', result.won ? '书局的灯，续上了' : '今晚先打烊'),
      el('p', 'prompt', result.won ? result.stays >= 2 ? '两本小书挤在一起，门边又多了一张读书的椅子。' :
        '借出去的书都回来了。还书箱里，多了一封读者写给你的信。' : reason.join('，') + '。'))
    const ledger = el('div', 'tally')
    for (const [i, r] of s.receipts.entries()) {
      const row = el('div')
      row.append(el('span', '', nights[i]!), el('strong', '', order(s, r.service, i).title),
        el('span', '', !r.ok ? '退书' : r.help === 'edit' ? '代改' : terms[r.service].name),
        el('b', '', '余 ' + r.balance + ' 币'))
      ledger.append(row)
    }
    w.append(ledger, el('p', 'target', '亲手配对 ' + result.unique + ' 种 · 留店 ' + result.stays + ' 单 · 结余 ' + cash(s) + ' 币'))
    const again = el('div', 'paper-actions')
    const contacts = archive(s)
    if (contacts.length) w.append(el('p', 'aside', '新一期的来信会重排。选一位旧友，开局就能收到回信。'))
    for (const id of contacts) again.append(action('invite-' + id, '邀' + name(id) + '开店', { type: 'reopen', person: id }, 'outline'))
    again.append(action('invite-none', contacts.length ? '独自开店' : '再开三夜', { type: 'reopen', person: null }, contacts.length ? 'quiet' : 'primary'))
    w.append(again)
  }
  function draw() {
    const p = s.phase
    const near = 'draft' in p && p.draft.from && p.screen === 'receive'
    const src = near && 'draft' in p ? person(port(p.draft.from!) ? 'ein' : 'mio').book.backdrop : 'art/cover.png'
    if (stage.dataset.src !== src) {
      stage.style.backgroundImage = 'url("' + src + '")'
      stage.dataset.src = src
    }
    document.body.dataset.page = 'shop'
    exit.disabled = false
    exit.replaceChildren(icon('left'), '返回扉页')
    exit.onclick = goHome
    journal.replaceChildren(icon('book'), '营业簿', el('span', '', cash(s) + ' 币'))
    journal.onclick = showLedger
    const w = el('section', 'counter')
    w.dataset.counter = p.screen
    const night = p.screen === 'receipt' ? s.receipts.length - 1 : s.receipts.length
    const sub = el('div', 'subline', '第 ' + s.round + ' 期  ·  ' + (nights[night] ?? '三夜结算'))
    sub.prepend(icon('star'))
    const friends = friendList(s)
    if (friends.length) sub.append(el('span', '', s.receipts.some(r => r.help) ? '回信已用' : '笔友 · ' + faces(friends)))
    w.append(sub)
    switch (p.screen) {
      case 'orders': orders(w); break
      case 'send': choices(w, p.draft.service); break
      case 'receive': choices(w, p.draft.service, p.draft.from); break
      case 'bind': binding(w, p.draft.service, [p.draft.from!, p.draft.to!]); break
      case 'proof': proof(w); break
      case 'receipt': receipt(w); break
      case 'closing': closing(w); break
    }
    view.replaceChildren(w)
    view.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }
  return { active: () => active, escape, startButton }
}
