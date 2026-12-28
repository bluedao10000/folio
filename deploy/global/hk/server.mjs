import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {pipeline} from 'node:stream/promises'
import worker from './dist/cloudflare/worker.mjs'
import {assets,translations,target,sitemapCache} from './runtime.mjs'

const env = {...JSON.parse(readFileSync('/etc/folio-hk/site.json')),ASSETS:assets('./dist/site')}
const cached = sitemapCache()
const load = translations('/data')
load()
createServer(async (req,res) => {
  try {
    const url = target(req.headers.host,req.url)
    if (!url) return res.writeHead(421).end()
    const headers = new Headers()
    for (const [name,value] of Object.entries(req.headers)) {
      if (!/^(connection|transfer-encoding|upgrade|forwarded|x-real-ip|x-forwarded-.*|cf-.*|true-client-ip)$/i.test(name))
        headers.set(name,value)
    }
    const abort = new AbortController()
    res.on('close',()=>abort.abort())
    const request = new Request(url,{method:req.method,headers,signal:abort.signal,duplex:'half',
      body:['GET','HEAD'].includes(req.method) ? undefined : req})
    const {active,failed} = load()
    if (failed && url.pathname === '/healthz') return res.writeHead(503).end()
    const result = await cached(request,active,()=>worker.fetch(request,{...env,TRANSLATIONS_KV:active}))
    for (const [key,value] of result.headers) {
      if (!['content-encoding','content-length','transfer-encoding','connection','set-cookie'].includes(key))
        res.setHeader(key,value)
    }
    const cookies = result.headers.getSetCookie()
    if (cookies.length) res.setHeader('Set-Cookie',cookies)
    res.setHeader('X-Folio-Region','hk')
    res.writeHead(result.status)
    if (result.body) await pipeline(result.body,res)
    else res.end()
  } catch (error) {
    if (res.destroyed) return
    console.error('Reader failed',error.name)
    if (!res.headersSent) res.writeHead(502,{'Cache-Control':'no-store'})
    res.end()
  }
}).listen(4380,'0.0.0.0')
