// Offline 2D card grounds. The height and roughness fields are baked, not runtime shaders.
import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const N=512, VIEW=144;
const styles={
  brass: {body:[128,77,28], glint:[253,192,98], frequency:29, gloss:105},
  pearl: {body:[59,95,145], glint:[176,225,255], frequency:17, gloss:45},
  jade:  {body:[20,102,98], glint:[127,245,197], frequency:35, gloss:75},
  ember: {body:[137,46,47], glint:[255,128,86], frequency:22, gloss:124}
};
const clamp=t=>Math.max(0,Math.min(1,t));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=t=>t*t*(3-2*t);
const gauss=(x,s)=>Math.exp(-x*x/(s*s));


function weaveFor(id){
  let state=2147483647;
  for(const key of id)state=Math.imul(state^key.charCodeAt(0),16777619);
  const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const tile=Float32Array.from({length:65536},()=>random()-.5);
  const read=(x,y)=>tile[((y&255)<<8)+(x&255)];
  function noise(x,y){
    const u=Math.floor(x),v=Math.floor(y),a=smooth(x-u),b=smooth(y-v);
    return mix(mix(read(u,v),read(u+1,v),a),mix(read(u,v+1),read(u+1,v+1),a),b);
  }
  return {noise, random};
}

function bake(id,style){
  const {noise,random}=weaveFor(id);
  const spin=random()*Math.PI, C=Math.cos(spin), S=Math.sin(spin);
  const n=N*N,h=new Float32Array(n),band=new Float32Array(n),rough=new Float32Array(n);
  for(let i=0;i<n;i++){
    const u=((i%N)+.5)/N-.5, v=((i/N|0)+.5)/N-.5;
    const x=u*C-v*S, y=u*S+v*C;
    const warp=.29*noise(x*3.8,y*3.8)+.055*noise(y*13,x*11)+.01*noise(x*31,y*42);
    const w=style.frequency*(y+warp+.12*Math.sin(5*x+spin));
    const grain=noise(x*43,y*64);
    const ice=gauss(Math.sin(w*.41+.5),.072);
    band[i]=.17*Math.sin(w)+.12*Math.cos(w*.32)+.06*Math.sin(w*3)+.53*ice+.065*grain;
    h[i]=Math.cos(w*.35)*2.1+.42*Math.sin(w)+.26*ice+grain*.24+random()*.017;
    rough[i]=style.gloss*(1+grain*.64);
  }
  const rgb=Buffer.alloc(n*3);
  for(let i=0;i<n;i++){
    const x=(i%N+.5)/N-.5,y=((i/N|0)+.5)/N-.5;
    const r=Math.sqrt(x*x+y*y),a=Math.atan2(y,x);
    const nx=i%N===0||i%N===N-1?0:(h[i-1]-h[i+1])*1.8;
    const ny=i<N||i>=n-N?0:(h[i-N]-h[i+N])*1.8;
    const invLen=1/Math.sqrt(1+nx*nx+ny*ny);
    // One fixed upper-left key, facing the surface from (-.4,-.5,.768).
    const diffuse=clamp((.768-.4*nx-.5*ny)*invLen);
    const spec=Math.pow(clamp((.94-.213*nx-.266*ny)*invLen),rough[i]);
    const vignette=1-smooth(clamp((r-.15)/.55));
    const light=(.57+.28*diffuse+.56*band[i])*(.44+.56*vignette);
    const gloss=(.30*spec+.12*gauss(r-.326,.088)+.045*Math.cos(a*4-spin))*vignette;
    // Fine inlaid compass, engraved ticks and four bright points.
    const radial=Math.abs(Math.sin(a*4));
    const ray=gauss(radial,.034)*gauss(r-.397,.055);
    const tick=gauss(Math.sin(a*48),.3)*gauss(r-.418,.009);
    const ring=.56*gauss(r-.394,.0016)+.49*gauss(r-.432,.0012)+.26*gauss(r-.314,.00095);
    const star=clamp(1.4-60*Math.abs(r-.395)-10*radial);
    const inlay=clamp(ring+.51*tick+.34*ray+.87*star);
    for(let j=0;j<3;j++){
      const ink=[4,13,25][j];
      const base=ink+style.body[j]*light+style.glint[j]*gloss;
      const enamel=mix(base,[255,226,157][j],inlay);
      rgb[i*3+j]=Math.round(clamp(enamel/255)*255);
    }
  }
  return rgb;
}

const raw=(data,size)=>sharp(data,{raw:{width:size,height:size,channels:3}});
const atView=buf=>sharp(buf).resize(VIEW,VIEW,{kernel:'lanczos3'}).raw().toBuffer();
function metrics(ref,decoded){
  if(ref.length!==decoded.length || ref.length!==VIEW*VIEW*3)throw Error('RGB dimensions do not match');
  let sad=0,sse=0;
  for(let i=0;i<ref.length;i++){
    const d=Math.abs(ref[i]-decoded[i]);
    sad+=d;sse+=d*d;
  }
  return {mae:sad/ref.length,psnr:sse===0?null:10*Math.log10(255**2*ref.length/sse)};
}
const good=({mae,psnr})=>mae<=3.5&&(psnr===null||psnr>=34);
async function compare(ref,decoded,file){
  const diff=Buffer.from(ref.map((v,i)=>Math.min(255,8*Math.abs(v-decoded[i]))));
  const panels=[ref,decoded,diff].map((input,i)=>({
    input,raw:{width:VIEW,height:VIEW,channels:3},left:(VIEW+4)*i,top:0
  }));
  await sharp({create:{width:VIEW*3+8,height:VIEW,channels:3,background:'#e7dcbd'}})
    .composite(panels).png().toFile(file);
}

// Timings include source baking, encoding, validation and comparison image I/O.
// srcRGBA and outRGBA are width * height * 4 estimates, without mipmaps or padding.
// MAE and PSNR compare sRGB RGB bytes at VIEW px. null dB means exact equality.
// The comparison PNG is [reference | optimized | absolute difference x 8].
export async function buildMaterials(assignments,outDir){
  const masters=join(outDir,'master'),comparisons=join(outDir,'compare');
  await Promise.all([masters,comparisons].map(d=>mkdir(d,{recursive:true})));
  const records=[];
  for(const [id,material] of Object.entries(assignments)){
    if(!/^[a-z0-9_-]+$/i.test(id)||typeof material!=='string'||!Object.hasOwn(styles,material))
      throw Error('Unsupported material entry: '+id);
    const t=performance.now();
    const master=await raw(bake(id,styles[material]),N).png().toBuffer();
    await writeFile(join(masters,id+'.png'),master);
    const t1=performance.now();
    const ref=await atView(master);
    const trials=[];
    for(const [size,quality] of [[144,85],[192,90],[192,94],[144,'lossless']]){
      const webp=await sharp(master).resize(size,size,{kernel:'lanczos3'})
        .webp(quality==='lossless'?{lossless:true}:{quality}).toBuffer();
      const decoded=await atView(webp);
      const row={size,quality,outBytes:webp.length,...metrics(ref,decoded)};
      trials.push(row);
      if(!good(row))continue;
      await writeFile(join(outDir,id+'.webp'),webp);
      const t2=performance.now();
      await compare(ref,decoded,join(comparisons,id+'.png'));
      records.push({id,material,...row,srcBytes:master.length,srcRGBA:N*N*4,
        outRGBA:size*size*4,viewPx:VIEW,pass:true,trials,
        bakeMs:t1-t,optimizeMs:t2-t1,ms:performance.now()-t});
      break;
    }
    if(!good(trials.at(-1)))throw Error('Quality gate failed: '+id);
  }
  return records;
}
