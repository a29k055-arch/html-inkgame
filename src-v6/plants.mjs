// Ink poster R1, 139849cf. Each tuple is the centre of the painted pad or
// corolla, then its diameter in the 640px texture (transparent margins excluded).
const anchors={leaf:[[315,213,460],[322,293,582],[317,215,550]],
  flower:[[320,204,494],[354,166,440],[321,217,436],[367,205,290]]};
const files={leaf:['leaf_01','leaf_02','leaf_03'],flower:['flower_01','flower_02','flower_03','flower_04']};
export const plantURLs=Object.values(files).flat().map(name=>new URL('./art/plants/'+name+'.webp',import.meta.url).href);
const images=new Map();
export async function preloadPlants(){
  await Promise.all(plantURLs.map(async url=>{
    if(!images.has(url)){const im=new Image();im.decoding='async';im.src=url;images.set(url,im);}
    await images.get(url).decode();
  }));
}
export const plantExtent=item=>item.renderSize*(item.kind==='flower'?.99:.55)+4;
export function drawPlant(c,item){
  const group=files[item.kind],variant=(item.variant??0)%group.length;
  const im=images.get(plantURLs[variant+(item.kind==='flower'?files.leaf.length:0)]);
  if(!im?.complete||!im.naturalWidth)return;
  const [cx,cy,diameter]=anchors[item.kind][variant],scale=item.renderSize/diameter;
  c.translate(item.x,item.y);
  // Preserve the painted viewing angle; only mirror left-to-right.
  if(item.flipX)c.scale(-1,1);
  c.drawImage(im,-cx*scale,-cy*scale,im.naturalWidth*scale,im.naturalHeight*scale);
}
