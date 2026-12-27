// Usage: node bench/choices.mjs [buildDir]. No model calls or reference answers.
// All 24 rows receive distinct, stable permutations of their category's four WebP settings.
import sharp from 'sharp';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {resolve, join} from 'node:path';
import {names} from './batch.mjs';

const dir=resolve(process.argv[2] || 'build');
const size=144;
const materials=[{quality:48},{quality:74},{quality:93},{lossless:true}];
const textures=[{quality:74},{quality:93},{rgbBits:4,lossless:true},{lossless:true}];
const ids=Object.keys(names).sort();
if(ids.length!==12) throw Error('This choice benchmark expects 12 item ids');
function permutation(row){
  // A coprime stride through all 4! permutations, in factorial order.
  let rank=(11*row+17)%24;
  const pool=[0,1,2,3];
  return [6,2,1,1].map(step=>{
    const choice=pool.splice(Math.floor(rank/step),1)[0];
    rank%=step;
    return choice;
  });
}

function compare(reference,candidate,isIcon){
  if(reference.length!==size*size*4||candidate.length!==reference.length)
    throw Error('Expected RGBA8 pixels at 144px');
  let maxAlpha=0,mae=0,worstMSE=0;
  for(const bg of isIcon?[0,255]:[0]){
    let absolute=0,squared=0;
    for(let p=0;p<reference.length;p+=4){
      const a=reference[p+3],b=candidate[p+3];
      maxAlpha=Math.max(maxAlpha,Math.abs(a-b));
      for(let channel=p;channel<p+3;channel++){
        const ref=Math.round((reference[channel]*a+bg*(255-a))/255);
        const value=Math.round((candidate[channel]*b+bg*(255-b))/255);
        const diff=value-ref;
        absolute+=Math.abs(diff);
        squared+=diff*diff;
      }
    }
    mae=Math.max(mae,absolute/(size*size*3));
    worstMSE=Math.max(worstMSE,squared/(size*size*3));
  }
  const psnr=worstMSE===0?99:10*Math.log10(255**2/worstMSE);
  // Keep full precision throughout. Lossless references must pass the round trip.
  const pass=maxAlpha===0&&(isIcon?mae<=2.5&&psnr>=35:mae<=3.5&&psnr>=34);
  return {mae,psnr,pass,maxAlpha};
}

const results={material:{},texture:{}};
let row=0;
for(const type of Object.keys(results)){
  const options=type==='material'?materials:textures;
  const variants=join(dir,'variants',type);
  await mkdir(variants,{recursive:true});
  for(const id of ids){
    const source=await readFile(join(dir,type+'s','master',id+'.png'));
    const {width,height,hasAlpha}=await sharp(source).metadata();
    if(width!==512||height!==512||(!hasAlpha&&type==='texture'))throw Error('Invalid master '+type+'/'+id);
    const rgba=await sharp(source).resize(size,size,{kernel:'lanczos3'}).ensureAlpha().raw().toBuffer();
    if(type==='material'&&rgba.some((v,i)=>i%4===3&&v!==255))throw Error('Material not opaque: '+id);
    const records=results[type][id]=[];
    for(const [i,j] of permutation(row++).entries()){
      const key='ABCD'[i];
      // RGB444 + lossless coding retains the exact alpha plane, unlike nearLossless.
      const {rgbBits,...encoder}=options[j];
      const pixels=rgbBits?rgba.map((v,i)=>i%4===3?v:Math.round(v/17)*17):rgba;
      const data=await sharp(pixels,{raw:{width:size,height:size,channels:4}})
        .webp({alphaQuality:100,...encoder}).toBuffer();
      const decoded=await sharp(data).ensureAlpha().raw().toBuffer();
      const {mae,psnr,pass,maxAlpha}=compare(rgba,decoded,type==='texture');
      if(!rgbBits&&encoder.lossless&&(!pass||mae!==0))throw Error('Lossless mismatch for '+id);
      await writeFile(join(variants,id+'-'+key+'.webp'),data);
      records.push({key,bytes:data.length,mae,psnr,pass,maxAlpha});
    }
  }
}
await writeFile(join(dir,'choices.json'),JSON.stringify(results,null,2)+'\n');
console.log('Wrote',row,'sets of WebP candidates to',dir);
