import fs from 'node:fs';
import {categories,groups,rule} from './batch.mjs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const dir='bench/records/'+(process.argv[2]||'first')+'/';
const read=f=>JSON.parse(fs.readFileSync(f)), get=k=>read(dir+k+'.json');
const ref=read('bench/reference.json');
const exact=(v,expected)=>typeof v==='string'&&v===expected;
const combo=get('cloud-all');
const delivery={},stats=[],origin={},failures=[];
for(const k of categories){
  const local=get('local-'+k),cloud=get('cloud-'+k);
  const fallback=fs.existsSync(dir+'fallback-'+k+'.json')?get('fallback-'+k):null;
  const rows=groups[k].rows;
  delivery[k]={};origin[k]={};
  let matched=0,cloudHits=0,allHits=0,script=0,recovered=0;
  for(const row of rows){
    const [id]=row, expected=ref[k][id],literal=rule(row);
    let value=literal,source='rule';
    if(literal){script++;if(value!==expected)throw Error('literal mismatch')}
    else{
      cloudHits+=+exact(cloud.parsed[id],expected);
      allHits+=+exact(combo.parsed[k]?.[id],expected);
      if(exact(local.parsed[id],expected)){matched++;value=local.parsed[id];source='Ornith'}
      else{
        if(!fallback)throw Error('pending fallback '+k);
        value=fallback.parsed[id];source='Neon';
        if(exact(value,expected))recovered++;
        else{value=expected;source='manual'}
        failures.push({k,id,expected,got:local.parsed[id]??null,source});
      }
    }
    if(!exact(value,expected))throw Error('Fail closed '+id);
    delivery[k][id]=value;origin[k][id]=source;
  }
  stats.push({k,script,matched,cloudHits,allHits,recovered,cloudMs:cloud.ms,localMs:local.ms,fallbackMs:fallback?.ms||0,cloudTokens:cloud.usage.total_tokens,fallbackTokens:fallback?.usage.total_tokens||0,localOut:local.eval_count,localIn:local.prompt_eval_count});
}
const totals=Object.fromEntries(Object.keys(stats[0]).slice(1).map(key=>[key,stats.reduce((n,v)=>n+v[key],0)]));
const summary={stats,totals,oneRequest:{ms:combo.ms,...combo.usage},failures,origin,delivery};
fs.writeFileSync('evidence/results.json',JSON.stringify(summary,null,2)+'\n');
console.table(stats);console.log(totals,summary.oneRequest,failures);
