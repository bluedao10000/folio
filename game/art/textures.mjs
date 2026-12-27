import fs from 'node:fs';
import sharp from 'sharp';
import {icon} from './icons.mjs';
// The recipe picks a prototype export size. Keep the master and verify the alpha channel.
const plans={fine:[224,94],glow:[192,92],solid:[160,90]};
export async function buildTextures(assigned,dir){
  fs.mkdirSync(dir+'/master',{recursive:true});
  const stats=[];
  for(const [id,recipe] of Object.entries(assigned)){
    const t=performance.now(), [size,quality]=plans[recipe];
    const png=await sharp(Buffer.from(icon(id))).png().toBuffer();
    fs.writeFileSync(dir+'/master/'+id+'.png',png);
    const begin=performance.now();
    const ref=await sharp(png).resize(size,size).ensureAlpha().raw().toBuffer();
    const webp=await sharp(png).resize(size,size).webp({quality,alphaQuality:100,smartSubsample:true}).toBuffer();
    const pixels=await sharp(webp).ensureAlpha().raw().toBuffer();
    let alphaDiff=0,edge=0,partial=0,opaque=0;
    for(let i=3;i<pixels.length;i+=4){
      const px=(i-3)/4,x=px%size,y=Math.floor(px/size),a=pixels[i];
      alphaDiff=Math.max(alphaDiff,Math.abs(ref[i]-a));
      if(!x||!y||x===size-1||y===size-1)edge=Math.max(a,edge);
      if(a===255)opaque++;else if(a)partial++;
    }
    if(alphaDiff||edge||!partial||!opaque||pixels.length!==size*size*4)throw Error('Bad transparency '+JSON.stringify({id,alphaDiff,edge,partial,opaque}));
    fs.writeFileSync(dir+'/'+id+'.webp',webp);
    stats.push({id,recipe,size,quality,srcBytes:png.length,outBytes:webp.length,srcRGBA:512*512*4,outRGBA:size*size*4,edge,alphaDiff,partial,opaque,pass:true,optimizeMs:performance.now()-begin,ms:performance.now()-t});
  }
  return stats;
}
