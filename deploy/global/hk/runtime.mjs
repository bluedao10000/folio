import {hash} from 'node:crypto'
import {readFileSync, readlinkSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {extname, join} from 'node:path'

export function validate(kv) {
  const {release} = JSON.parse(kv['tr/v1/current'])
  const base = 'tr/v1/r/' + release + '/'
  const manifest = kv[base+'manifest']
  if (hash('sha256',manifest) !== release) throw Error('Invalid manifest')
  const {artifacts} = JSON.parse(manifest)
  for (const lang of ['en','ja','ko']) if (!artifacts[lang+'/catalog']) throw Error('Missing locale')
  for (const [key,digest] of Object.entries(artifacts)) {
    if (hash('sha256',kv[base+key]) !== digest) throw Error('Invalid artifact')
  }
  return release
}

export function translations(root) {
  let active, last, failed
  return () => {
    let target
    try {
      target = readlinkSync(join(root,'current'))
      if (target !== last) {
        if (!/^versions\/[0-9a-f]{64}$/.test(target)) throw Error('Invalid pointer')
        const kv = JSON.parse(readFileSync(join(root,target,'kv.json'),'utf8'))
        const release = validate(kv)
        if (target !== 'versions/'+release) throw Error('Invalid pointer')
        active = {get: async key => Object.hasOwn(kv,key) ? kv[key] : null}
        failed = false
      }
    } catch (error) {
      if (!active) throw error
      if (!failed || last !== target) console.error('Rejected translation release')
      failed = true
    }
    last = target
    return {active,failed}
  }
}

const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.webp':'image/webp',
  '.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.ico':'image/x-icon',
  '.woff2':'font/woff2','.json':'application/json','.avif':'image/avif'}
export function assets(root) {
  return {async fetch(request) {
    const path = new URL(request.url).pathname
    const type = types[extname(path)]
    if (!type || !/^\/(?:index\.html|folio-assets\.html|(?:assets|brand|art)\/[\w./-]+)$/.test(path))
      return new Response(null,{status:404})
    try {
      const data = await readFile(join(root,path))
      return new Response(data,{headers:{'Content-Type':type,'Cache-Control':
        path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'public,max-age=300'}})
    } catch { return new Response(null,{status:404}) }
  }}
}
export function target(host,path) {
  if (!['story2u.xyz','www.story2u.xyz'].includes(host) || !/^\/(?![\/\\])/.test(path)) return
  const url = new URL('https://'+host+path)
  if (url.host === host) return url
}

// Only the public, query-free root index. Never cache reader sessions or errors.
export function sitemapCache() {
  let pending, version, until = 0
  return (request, release, run) => {
    const url = new URL(request.url)
    if (request.method !== 'GET' || url.host !== 'story2u.xyz' || url.pathname !== '/sitemap.xml' || url.search)
      return run()
    if (version !== release || Date.now() >= until) {
      version = release
      until = Date.now() + 900000
      const job = Promise.resolve().then(run).then(async r => {
        const body = await r.text()
        if (r.status !== 200 && pending === job) until = 0
        return {body,headers:r.headers,status:r.status}
      }).catch(error => {
        if (pending === job) until = 0
        throw error
      })
      pending = job
    }
    return pending.then(result => new Response(result.body,result))
  }
}
