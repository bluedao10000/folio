import {test} from 'node:test'
import assert from 'node:assert/strict'
import {hash} from 'node:crypto'
import {mkdtemp, mkdir, readlink, rm, symlink, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {assets,target,translations,sitemapCache} from '../../../../../deploy/global/hk/runtime.mjs'
import {activate,backoff,due,limited} from '../../../../../tools/global/sync-local.mjs'

test('poll unchanged directories until detail sweep, bound origin traffic and back off on repeated failure',()=>{
  const state={hash:'original',fullCheck:1,failureHash:'broken',retryAt:900001}
  assert(!due(state,'original',300000))
  assert(due(state,'original',43200001))
  assert(!due(state,'broken',900000))
  assert(due(state,'fixed',100))
  assert.equal(backoff(1),900000)
  assert.equal(backoff(2),1800000)
  assert.equal(backoff(20),86400000)
  let hits=0
  const read=limited(()=>++hits,2)
  read();read()
  assert.throws(read,/budget/)
  assert.equal(hits,2)
})

test('only canonical and www hosts can access the adapter',async()=>{
  assert.equal(target('www.story2u.xyz','/a?b=1').search,'?b=1')
  assert.equal(target('codeiy.com','/'),undefined)
  for(const path of ['//external','/\\external','https://external']) assert(!target('story2u.xyz',path))
  for(const path of ['/site.json','/assets/../site.json','/assets/%2e%2e%2fsite.json'])
    assert.equal((await assets('.').fetch(new Request('https://story2u.xyz'+path))).status,404)
})

test('sitemap reuses in-flight work, invalidates after switch and retries after 503',async()=>{
  const get=sitemapCache(), req=new Request('https://story2u.xyz/sitemap.xml')
  let calls=0
  const run=()=>new Response(String(++calls),{status:calls===2?503:200})
  assert.deepEqual(await Promise.all([get(req,1,run),get(req,1,run)].map(async r=>(await r).text())),['1','1'])
  assert.equal((await get(req,2,run)).status,503)
  assert.equal(await (await get(req,2,run)).text(),'3')
  for(let i=0;i<2;i++) await get(new Request('https://story2u.xyz/reader-auth/state'),2,run)
  assert.equal(calls,5)
})

test('publish atomically, keep old requests consistent, reject damage and support rollback',async t=>{
  const root=await mkdtemp(join(tmpdir(),'hk-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  await mkdir(join(root,'versions'))
  await symlink('versions/initial',join(root,'current'))
  async function stage(value,bad=false){
    const artifacts=Object.fromEntries(['en','ja','ko'].map(l=>[l+'/catalog',hash('sha256',value)]))
    const manifest=JSON.stringify({artifacts}),release=hash('sha256',manifest)
    const prefix='tr/v1/r/'+release+'/'
    const kv={'tr/v1/current':JSON.stringify({release}),[prefix+'manifest']:manifest}
    for (const key in artifacts) kv[prefix+key]=bad?'corrupt':value
    const tmp=await mkdtemp(join(root,'staging-'))
    await writeFile(join(tmp,'kv.json'),JSON.stringify(kv))
    await activate(root,tmp,release)
    return release
  }
  const first=await stage('first'),load=translations(root),orig=load().active
  await assert.rejects(stage('bad',true),/Invalid artifact/)
  assert.equal(load().active,orig)
  const pointer=join(root,'current')
  await rm(pointer)
  assert.deepEqual(load(),{active:orig,failed:true})
  assert.throws(translations(root),/ENOENT/)
  await symlink('versions/'+'a'.repeat(64),pointer)
  assert.deepEqual(load(),{active:orig,failed:true})
  await rm(pointer)
  await symlink('versions/'+first,pointer)
  assert.equal(load().failed,false)
  await stage('second')
  assert.notEqual(load().active,orig)
  assert.equal(await readlink(join(root,'previous')),'versions/'+first)
  assert.equal(JSON.parse(await orig.get('tr/v1/current')).release,first)
  await stage('first')
  assert.equal(JSON.parse(await load().active.get('tr/v1/current')).release,first)
})
