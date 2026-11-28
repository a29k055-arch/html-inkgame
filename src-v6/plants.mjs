const files={leaf:['lotus-leaf-v2'],flower:['lotus-flower-v2','lotus-flower-v3','lotus-flower-v5']};
export const plantURLs=Object.values(files).flat().map(name=>new URL('./art/plants/'+name+'.webp',import.meta.url).href);
const images=new Map();
export async function preloadPlants(){
  await Promise.all(plantURLs.map(async url=>{
    if(!images.has(url)){const im=new Image();im.decoding='async';im.src=url;images.set(url,im);}
    await images.get(url).decode();
  }));
}
export const plantExtent=item=>item.renderSize*.55+4;
export function drawPlant(c,item){
  const group=files[item.kind],name=group[item.variant%group.length];
  const im=images.get(new URL('./art/plants/'+name+'.webp',import.meta.url).href);
  if(!im?.complete||!im.naturalWidth)return;
  const scale=item.renderSize/Math.max(im.naturalWidth,im.naturalHeight),w=im.naturalWidth*scale,h=im.naturalHeight*scale;
  c.drawImage(im,item.x-w/2,item.y-h/2,w,h);
}
