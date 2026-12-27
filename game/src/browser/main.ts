import { icon, el, picture } from './elements.ts'
import { attachCounter } from './counter.ts'
import { advance, begin, letterReady, type Command, type Portal } from '../core/journey.ts'

declare const BOOKSHOP_PACKS: readonly Portal[]
const books = BOOKSHOP_PACKS
const all = books.flatMap(b => b.actors)
const storeKey = 'folio.game.tidal-bookshop.v1'
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const stage = get('stage')
const view = get('view')
const log = get<HTMLDialogElement>('log')
const exit = get<HTMLButtonElement>('exit')
const journal = get<HTMLButtonElement>('journal')
const openStorage = () => {
  try { return localStorage.getItem(storeKey) }
  catch { get('notice').hidden = false; return null }
}
let state = begin(books, openStorage())
const has = (key: string) => state.collected.includes(key)
const counter = attachCounter(books, view, stage, exit, journal, log, get('notice'), () => render())

function button(cls: string, label: string, command: Command) {
  const node = el('button', cls, label)
  node.onclick = () => dispatch(command)
  return node
}
function gold(label: string, event: Command) {
  const action = button('primary', label, event)
  action.append(icon('arrow'))
  return action
}
function dispatch(event: Command) {
  const next = advance(books, state, event)
  if (next === state) return
  if (next.collected !== state.collected) {
    try { localStorage.setItem(storeKey, JSON.stringify({ version: 1, collected: next.collected })) }
    catch { get('notice').hidden = false }
  }
  state = next
  render()
  view.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}
function cover() {
  const wrap = el('section', 'cover')
  const line = el('div', 'decoration')
  line.append(icon('star'))
  wrap.append(el('div', 'small', 'THE TIDAL BOOKSHOP'), el('h1', '', '潮汐书局'), line,
    el('p', 'intro', '借一页故事，去见书中人。'))
  const free = button('read-free', '自由阅读', { type: 'open' })
  if (counter) wrap.append(counter.startButton(), free)
  else wrap.append(gold('进入书局', { type: 'open' }))
  return wrap
}
function shelf() {
  const wrap = el('section', 'shelf')
  const list = el('div', 'volumes')
  books.forEach((book, i) => {
    const item = button('volume', '', { type: 'visit', id: book.id })
    const info = el('span', 'metadata')
    const index = el('span', 'index', 'VOL. ' + String(i + 1).padStart(2, '0'))
    const count = book.actors.filter(a => has(a.key)).length
    const status = el('span', 'count', count + ' / ' + book.actors.length)
    status.prepend(icon('mark'))
    info.append(el('strong', '', book.title), el('span', 'episode', book.episode + ' · ' + book.chapterTitle))
    item.append(picture(book.backdrop), index, status, info, icon('arrow'))
    list.append(item)
  })
  const ready = letterReady(books, state)
  const task = el('p', 'task', ready ? '《归航志》里多了一封信，去回响簿读读吧。' : '从两部作品各带回一枚书签，唤醒《归航志》。')
  task.prepend(icon('star'))
  wrap.append(el('div', 'small', 'THE BOOKSHELF'), el('h1', '', '今夜，去往哪一页？'), list, task)
  return wrap
}
function scene(book: Portal) {
  const wrap = el('section', 'scene')
  const story = el('div', 'story')
  story.append(el('div', 'label', book.title + '  /  ' + book.episode + ' · ' + book.chapterTitle),
    el('h1', '', book.place), el('p', '', book.excerpt))
  const cast = el('div', 'cast')
  cast.append(el('h2', '', '选择想见的人'))
  for (const actor of book.actors) {
    const option = button('actor', '', { type: 'meet', key: actor.key })
    option.append(picture(actor.portrait), el('span', '', actor.name))
    if (has(actor.key)) {
      const status = el('small', '', '已相遇')
      option.append(status)
    }
    option.append(icon('arrow'))
    cast.append(option)
  }
  wrap.append(story, cast)
  return wrap
}
function encounter() {
  const page = state.page
  if (page.mode !== 'meet' && page.mode !== 'echo') throw new Error('Invalid encounter')
  const { actor, book } = page
  const done = page.mode === 'echo'
  const wrap = el('section', 'encounter')
  const text = el('div', 'words')
  const title = el('div', 'label', book.title + '  /  书局番外')
  const name = el('h1', '', actor.name)
  if (done) {
    const token = el('span', 'earned', '书签 · ' + actor.token)
    token.prepend(icon('mark'))
    name.append(token)
  }
  const actions = el('div', 'actions')
  if (done) actions.append(gold('回到书局', { type: 'return' }))
  else actions.append(gold(actor.action, { type: 'act', key: actor.key }))
  actions.append(button('quiet', '换一位角色', { type: 'back' }))
  text.append(title, name, el('p', '', done ? actor.echo : actor.moment), actions)
  wrap.append(picture(actor.portrait), text)
  return wrap
}
function render() {
  journal.onclick = showJournal
  const { page } = state
  const src = 'book' in page ? page.book.backdrop : 'art/cover.png'
  if (src !== stage.dataset.src) {
    stage.style.backgroundImage = 'url("' + src + '")'
    stage.dataset.src = src
  }
  document.body.dataset.page = page.mode
  exit.replaceChildren()
  exit.disabled = page.mode === 'cover'
  if (exit.disabled) {
    exit.append(icon('book'), el('span', 'brand', 'Folio'), el('span', 'series', '时光  ·  原创番外'))
  } else {
    exit.append(icon('left'), page.mode === 'shelf' ? '返回扉页' : '回到书局')
    exit.onclick = () => dispatch({ type: page.mode === 'shelf' ? 'back' : 'return' })
  }
  journal.replaceChildren(icon('mark'), '回响簿', el('span', '', state.collected.length + ' / ' + all.length))
  let screen: HTMLElement
  switch (page.mode) {
    case 'cover': screen = cover(); break
    case 'shelf': screen = shelf(); break
    case 'scene': screen = scene(page.book); break
    default: screen = encounter()
  }
  view.replaceChildren(screen)
}

function showJournal() {
  const close = el('button', 'close')
  close.setAttribute('aria-label', '关闭回响簿')
  close.append(icon('close'))
  close.onclick = () => log.close()
  const heading = el('h2', '', '回响簿')
  heading.id = 'log-title'
  log.replaceChildren(close, heading)
  if (letterReady(books, state)) {
    log.append(el('p', 'letter', '致还书人\n你带回的每个记号，都在海上点亮了一盏灯。现在，就算忘记回来的路，故事也会把你送回家。\n—— 书局管理员 · 汐'))
  } else {
    log.append(el('p', 'hint', '从两部作品各带回一枚书签，展开书局的回信。'))
  }
  for (const book of books) {
    log.append(el('h3', '', book.title))
    for (const a of book.actors) {
      const row = el('div', 'row')
      row.append(picture(a.portrait), el('strong', '', a.name), el('span', '', has(a.key) ? a.token : '尚未相遇'))
      log.append(row)
      if (has(a.key)) log.append(el('p', 'memory', a.echo))
    }
  }
  log.showModal()
  log.scrollTop = 0
}
window.addEventListener('keydown', event => {
  if (log.open || event.key !== 'Escape') return
  if (counter?.active()) counter.escape()
  else dispatch({ type: 'back' })
})
render()

// The shelf is playable before Phaser downloads. Keep the static reader available on low-power hosts.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches
    && new URLSearchParams(location.search).get('stage') !== 'static'
    && document.createElement('canvas').getContext('2d')) {
  const adapter = el('script')
  adapter.src = 'stage.js'
  document.head.append(adapter)
}
