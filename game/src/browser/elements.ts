const paths = {
  book: 'M12 7C9 4 6 3 2 4v14c4-1 7 0 10 3 3-3 6-4 10-3V4c-4-1-7 0-10 3v14M6 8l3 1M15 9l3-1',
  mark: 'M6 3h12v18l-6-4-6 4zM12 6v7M9 9.5h6',
  left: 'M20 12H4m7-7-7 7 7 7',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  star: 'M12 1c0 7 4 11 11 11-7 0-11 4-11 11 0-7-4-11-11-11 7 0 11-4 11-11Z',
  close: 'M5 5l14 14M19 5 5 19',
  tick: 'M4 12l5 5L20 6'
}

export function icon(name: keyof typeof paths) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name])
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(path)
  return svg
}
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', content = '') {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = content
  return node
}
export function picture(src: string) {
  const img = el('img')
  img.src = src
  img.alt = ''
  return img
}
