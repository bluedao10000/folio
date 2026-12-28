import { cp, mkdir, mkdtemp, rm, rename, symlink, readlink, readFile, readdir, lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFile } from 'node:child_process'
import assert from 'node:assert/strict'
import { directories, publicReader, snapshot } from './translation-source.mjs'
import { prepare, save, json } from './episode-translations.mjs'
import { compile, reviews } from './translations.mjs'
import { validate } from '../../deploy/global/hk/runtime.mjs'
import { fresh } from './auto-translate.mjs'

const hour = 3600000
export const backoff = failures => Math.min(24 * hour, 900000 * 2 ** (failures-1))
export function due(state, hash, now) {
  if (state.failureHash === hash && state.retryAt > now) return false
  return state.hash !== hash || !state.fullCheck || now - state.fullCheck >= 12 * hour
}
export function limited(request, count) {
  return (...args) => {
    if (--count < 0) throw Error('Origin request budget exhausted')
    return request(...args)
  }
}
function model(input) {
  return new Promise((ok, fail) => {
    const child = execFile(process.execPath, ['/etc/folio-hk/model.mjs'], { timeout: 170000 }, (err, raw) => {
      if (err) return fail(Error('Translation gateway unavailable'))
      try { ok(JSON.parse(raw)) } catch { fail(Error('Invalid model output')) }
    })
    child.stdin.on('error', fail)
    child.stdin.end(JSON.stringify(input))
  })
}
export async function candidate(source, baseline, workdir, cache, ask, omitted = []) {
  const folder = join(workdir, 'reviews')
  await cp(baseline, folder, {recursive:true})
  for (const key of omitted) {
    assert(/^[a-z0-9-]+\/chapter\/[a-z0-9-]+$/.test(key))
    if (source.inventory.has(key)) continue
    for (const lang of ['en','ja','ko']) for (const ext of ['.json','.review.json'])
      await rm(join(folder, lang, key + ext), {force:true})
  }
  const report = await prepare(source, folder, folder, cache, ask, 3)
  const checked = await reviews(folder, source, undefined, 'catalog')
  const built = await compile(checked, undefined, 'catalog')
  await save(join(workdir, 'kv.json'), Object.fromEntries([built.pointer,...built.batches.flat()].map(x=>[x.key,x.value])))
  return {release:built.release,...report}
}
export async function activate(root, tmp, release) {
  assert(/^[0-9a-f]{64}$/.test(release))
  const name = 'versions/' + release
  const target = join(root,name)
  const check = async dir => assert.equal(validate(JSON.parse(await readFile(join(dir,'kv.json'),'utf8'))),release)
  await check(tmp)
  try { await rename(tmp,target) } catch (error) {
    if (!['EEXIST','ENOTEMPTY'].includes(error.code)) throw error
    await check(target)
    await rm(tmp,{recursive:true,force:true})
  }
  const previous = await readlink(join(root,'current'))
  if (previous === name) return
  for (const [pointer,value] of [['previous',previous],['current',name]]) {
    const next = join(root,pointer+'-'+process.pid)
    await symlink(value,next)
    await rename(next,join(root,pointer))
  }
}

async function cleanup(root) {
  const keep = new Set(await Promise.all(['current','previous'].map(p=>readlink(join(root,p)).catch(()=>''))))
  for (const entry of await readdir(join(root,'versions'))) {
    const key = 'versions/'+entry
    if (!/^[0-9a-f]{64}$/.test(entry) || keep.has(key)) continue
    const dir = join(root,key)
    const meta = await lstat(dir)
    if (meta.isDirectory() && Date.now()-meta.mtimeMs > 7*24*hour) await rm(dir,{recursive:true})
  }
}

async function sync(root) {
  const stateFile = join(root,'sync.json')
  const state = await json(stateFile)
  const read = publicReader('https://origin.story2u.xyz',false,{fetch:limited(fetch,1800)})
  let hash, tmp
  try {
    if (!state.failureHash && state.retryAt > Date.now()) return
    const feeds = await directories(read)
    hash = feeds.hash
    const current = await readlink(join(root,'current'))
    if (current === 'versions/'+state.release && !due(state,hash,Date.now())) return
    tmp = await mkdtemp(join(root,'staging-'))
    const source = await snapshot(join(tmp,'source'),read,feeds)
    const omitted = current === 'versions/'+state.seed ? state.archived : []
    const report = await candidate(source,join(root,'current/reviews'),tmp,join(root,'cache'),model,omitted)
    if (current !== 'versions/'+report.release) {
      await fresh(read,feeds,source,report.changed)
      await save(join(tmp,'report.json'), report)
      await activate(root,tmp,report.release)
      tmp = undefined
    }
    await save(stateFile,{release:report.release,hash,fullCheck:Date.now()})
    await cleanup(root)
    console.log('Reviewed',report.release,report.changed.length,report.translated)
  } catch (err) {
    const failures = (state.failures || 0)+1
    await save(stateFile,{...state,failures,failureHash:hash,retryAt:Date.now()+backoff(failures)})
    throw err
  } finally {
    if (tmp) await rm(tmp,{recursive:true,force:true})
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.umask(0o077)
  sync('/var/lib/folio-hk').catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1})
}
