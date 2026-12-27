import {groups,categories,rule,prompt} from './batch.mjs';
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('./',import.meta.url)));
const read=f=>JSON.parse(fs.readFileSync(f)),gold=read('reference.json');
const run=process.argv[2]??'first';
if(!/^[a-z0-9-]+$/.test(run))throw Error('bad run name');
const out='records/'+run;
fs.mkdirSync(out,{recursive:true});
fs.mkdirSync('../build/empty',{recursive:true});
const online='gemini-4-neon-low',model='hf.co/ressl/Ornith-1.5-9B-uncensored-GGUF:Q4_K_M';
const decode=text=>{try{return JSON.parse(text.trim().replace(/^\x60\x60\x60(?:json)?/i,'').replace(/\x60\x60\x60$/,''))??{}}catch{return {}}};
async function request(key,content,local=false){
 const path=out+'/'+key+'.json';
 if(fs.existsSync(path))return read(path);
 const started=new Date().toISOString(),t=performance.now();
 let rec={key,started,content,model:local?model:online};
 if(local){
 const body={model,prompt:content,stream:false,format:'json',think:false,keep_alive:'3m',options:{num_ctx:4096,num_predict:600,temperature:0,seed:57}};
 const res=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(160000)});
 if(!res.ok)throw Error(await res.text());
 const {response,eval_count,eval_duration,prompt_eval_count,load_duration,done_reason}=await res.json();
 Object.assign(rec,{response,eval_count,eval_duration,prompt_eval_count,load_duration,done_reason,body});
 }else{
 const data=JSON.parse(execFileSync('agy',['--model',online,'--sandbox','--disable-slash-commands','--output-format','json','--print-timeout','135s','-p',content],{cwd:'../build/empty',timeout:150000,encoding:'utf8',maxBuffer:2e6}));
 if(data.status!=='SUCCESS')throw Error('Neon request failed: '+data.status);
 const {response,usage,duration_seconds,num_turns}=data;
 Object.assign(rec,{response,usage,duration_seconds,num_turns});
 }
 rec.ms=Math.round(performance.now()-t);
 rec.parsed=decode(rec.response);
 fs.writeFileSync(path,JSON.stringify(rec,null,2)+'\n',{flag:'wx'});
 console.log(key,rec.ms,rec.usage?.total_tokens??rec.eval_count,JSON.stringify(rec.parsed).slice(0,200));
 return rec
}
const rows=k=>groups[k].rows.filter(x=>!rule(x));
const pack=keys=>'请按分类返回单个嵌套JSON，各分类的键逐字使用 '+keys.join(', ')+'，每个值是各自任务要求的ID到代码对象。不要解释，不用工具。\n'+keys.map(k=>'\n分类 '+k+'\n'+prompt(k,rows(k))).join('\n');
for(const k of categories)await request('cloud-'+k,prompt(k,rows(k)));
await request('cloud-all',pack(categories));
for(const k of categories)await request('local-'+k,prompt(k,rows(k)),true);
if(!fs.existsSync(out+'/unloaded.json')){
 const status=await (await fetch('http://127.0.0.1:11434/api/ps')).json();
 const info=status.models.find(x=>x.name===model);
 const swap=execFileSync('sysctl',['-n','vm.swapusage'],{encoding:'utf8'}).trim();
 const res=await fetch('http://127.0.0.1:11434/api/generate',{method:'POST',body:JSON.stringify({model,keep_alive:0})});
 if(!res.ok)throw Error('failed to unload');
 fs.writeFileSync(out+'/unloaded.json',JSON.stringify({info,swap},null,2));
}
for(const k of categories){
 const local=read(out+'/local-'+k+'.json').parsed;
 const remain=rows(k).filter(([id])=>local[id]!==gold[k][id]);
 if(remain.length)await request('fallback-'+k,prompt(k,remain));
}
