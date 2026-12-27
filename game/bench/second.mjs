// Follow-up only. Caches every call. No shell or file names accepted from models.
import {groups,categories,rule,prompt} from './batch.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const read=p=>JSON.parse(fs.readFileSync(p)),gold=read('bench/reference.json');
const base='bench/records/second/';
fs.mkdirSync(base,{recursive:true});
fs.mkdirSync('build/empty',{recursive:true});
const model='hf.co/ressl/Ornith-1.5-9B-uncensored-GGUF:Q4_K_M';
async function send(key,text,fields){
 const file=base+key+'.json';
 if(fs.existsSync(file))return read(file);
 const t=performance.now(),rec={started:new Date().toISOString(),text,key};
 if(fields){
  const format={type:'object',properties:fields,required:Object.keys(fields),additionalProperties:false};
  const req={model,format,prompt:text,think:false,stream:false,keep_alive:'3m',options:{num_ctx:4096,num_predict:500,temperature:0,seed:57}};
  const r=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',body:JSON.stringify(req),signal:AbortSignal.timeout(100000)});
  if(!r.ok)throw Error(await r.text());
  const {response,eval_count,prompt_eval_count,load_duration,eval_duration,done_reason}=await r.json();
  Object.assign(rec,{response,eval_count,prompt_eval_count,load_duration,eval_duration,done_reason,req,model});
 }else{
  const engine='gemini-4-neon-low';
  const {response,usage,status,duration_seconds,num_turns}=JSON.parse(execFileSync('agy',['--model',engine,'--sandbox','--disable-slash-commands','--output-format','json','--print-timeout','135s','-p',text],{cwd:'build/empty',timeout:150000,encoding:'utf8'}));
  if(status!=='SUCCESS')throw Error(status);
  Object.assign(rec,{response,usage,duration_seconds,num_turns,model:engine});
 }
 rec.ms=Math.round(performance.now()-t);
 try{rec.parsed=JSON.parse(rec.response.trim().replace(/^\x60\x60\x60(?:json)?/i,'').replace(/\x60\x60\x60$/,''))??{}}catch{rec.parsed={}}
 fs.writeFileSync(file,JSON.stringify(rec,null,2)+'\n',{flag:'wx'});
 console.log(key,rec.ms,rec.usage?.total_tokens??rec.eval_count,rec.parsed);return rec
}
const examples={texture:'发光魔杖外有半透明光圈 -> glow。主体剪影厚实 -> solid。极细丝线 -> fine。',material:'黄铜板 -> brass，白贝壳 -> pearl，绿色石板 -> jade，红漆木 -> ember。',gear:'伤害5护盾1无治疗 -> 510；伤害2回复4无护盾 -> 204。先分别算出总伤害、盾、治疗。',ui:'武器配攻击 -> wa，背包配盾 -> ig。第一位选择 w 或 i，第二位选择 a 或 g 或 h。'};
let rem=[];
const fields=(rows,spec)=>Object.fromEntries(rows.map(([id])=>[id,spec]));
const select=list=>({type:'string',enum:list});
for(const k of categories){
 const rows=groups[k].rows.filter(x=>!rule(x));
 const spec=k==='gear'?{type:'string',pattern:'^[0-9]{3}$'}:select(groups[k].fields);
 const a=await send('local-'+k,'示例（仅参考，不要包含在答案中）'+examples[k]+'\n'+prompt(k,rows),fields(rows,spec));
 const misses=rows.filter(([id])=>a.parsed[id]!==gold[k][id]);
 if(misses.length)rem.push('分类 '+k+'\n'+prompt(k,misses));
}
const choices=read('build/choices.json');
const opt=Object.entries(choices).flatMap(([cat,items])=>Object.entries(items).map(([id,vs])=>[cat[0]+'_'+id,vs]));
function optimize(rows){return '不要用工具。每行是一件素材，列出了四种压缩选项和文件字节数，X代表质量不合格禁止使用。选每行合格中最小字节数。只返回严格 JSON 对象，键为行ID，值为一个大写字母，如 {"example":"B"}。\n'+rows.map(([id,vs])=>id+' '+vs.map(v=>v.key+'='+(v.pass?v.bytes:'X')).join(' ')).join('\n')}
for(const k of ['m','t']){
 const rows=opt.filter(([id])=>id[0]===k);
 await send('opt-'+k,optimize(rows),fields(rows,select(['A','B','C','D'])));
}
if(!fs.existsSync(base+'unload.json')){
 const swap=execFileSync('sysctl',['-n','vm.swapusage'],{encoding:'utf8'}).trim();
 const info=(await (await fetch('http://127.0.0.1:11434/api/ps')).json()).models.find(x=>x.name===model);
 await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',body:JSON.stringify({model,keep_alive:0})});
 fs.writeFileSync(base+'unload.json',JSON.stringify({swap,info},null,2));
}
if(rem.length)await send('fallback','请返回嵌套 JSON 对象，第一层是下面列出的分类名，第二层 ID 到字符串代码。不要调用工具或读取文件。\n'+rem.join('\n'));
await send('opt-cloud',optimize(opt));
