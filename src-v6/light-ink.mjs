import {getRigIcon} from './rig-icons.mjs';
import {dragonYawRate,playerYawRate,swimPivotS} from './dragon-turn.mjs';
const sprites=new Map(),spriteCircles=new WeakMap();
function rigImage(id){
  if(!sprites.has(id)){const im=new Image();im.decoding='async';im.src=getRigIcon(id);sprites.set(id,im);}
  return sprites.get(id);
}
export async function prepareLightDragon(id){
  const im=rigImage(id);
  try{await im.decode();}catch{return;}
  if(im.naturalWidth)spriteCircle(im,true);
}
function spriteCircle(image,dragon=false,fish=false){
  if(spriteCircles.has(image))return spriteCircles.get(image);
  const w=image.naturalWidth,h=image.naturalHeight,c=document.createElement('canvas');
  c.width=w;c.height=h;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,w,h).data;
  let minX=w,minY=h,maxX=0,maxY=0;
  const tops=new Int32Array(w).fill(h),bottoms=new Int32Array(w).fill(-1);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[(y*w+x)*4+3]){
    if(y<tops[x])tops[x]=y;bottoms[x]=y;
    minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
  }
  const cx=(maxX+minX+1)/2,cy=(maxY+minY+1)/2;
  const fx=(cx+maxX+1)/2;
  let r=1,frontRadius=1;
  // In a column the farthest opaque pixel is always its top or bottom.
  for(let x=minX;x<=maxX;x++){
    if(bottoms[x]<0)continue;
    const dy=Math.max(Math.abs(tops[x]+.5-cy),Math.abs(bottoms[x]+.5-cy));
    r=Math.max(r,Math.hypot(x+.5-cx,dy)+.71);
    if(dragon&&x+.5>=cx)frontRadius=Math.max(frontRadius,Math.hypot(x+.5-fx,dy)+.71);
  }
  c.width=c.height=1;
  const circle={x:cx,y:cy,r,front:{x:fx,y:cy,r:frontRadius}};
  if(dragon||fish){
    circle.pivotX=maxX+1-(maxX+1-minX)*swimPivotS(dragon?'dragon':'fish');
    circle.strips=new Map();
    for(const count of [8,12,16,24]){
      const bands=[];
      for(let i=0;i<count;i++){
        const left=Math.round(w*i/count),right=Math.round(w*(i+1)/count);
        let first=h,last=-1;
        for(let x=Math.max(0,left-1);x<Math.min(w,right+2);x++){
          first=Math.min(first,tops[x]);last=Math.max(last,bottoms[x]);
        }
        if(last>=first){const top=Math.max(0,first-2);bands.push({left,right,top,height:Math.min(h,last+3)-top});}
      }
      circle.strips.set(count,bands);
    }
  }
  spriteCircles.set(image,circle);return circle;
}
const TAU=Math.PI*2;
// The inexpensive fish and dragon use the same ink silhouettes, bent continuously
// in source pixels. Adjacent strips share their endpoint so the neck never
// hinges away from the skull, and the turn reaches the tail after the head.
function swimSilhouette(c,im,fit,scale,time,state,zoom,bands,pivotX){
  const w=im.naturalWidth,fish=state.species==='fish';
  const offset=x=>{
    const s=1-x/w;
    // A turn reaches the near neck first, then the midbody and tail.
    const curve=state.neck*(1-s)*(1-s)+2*state.body*s*(1-s)+state.tail*s*s;
    const wave=fish?.04*Math.sin(s*TAU-time*6):.018*Math.sin(s*TAU-time*2.2);
    const bend=fish?s*s*.24:s*(.115+.175*s);
    return w*(bend*curve+s*s*wave);
  };
  c.scale(scale,scale);c.translate(-pivotX,-fit.y-offset(pivotX));
  const span=w*scale*zoom,count=span<192?8:span<288?12:span<384?16:24;
  for(const {left,right,top,height} of bands.get(count)){
    const width=right-left;
    if(width<=0)continue;
    const y=offset(left),next=offset(right);
    c.save();c.translate(left,y);c.transform(1,(next-y)/width,0,1,0,0);
    const extent=Math.min(w-left,width+.65);
    c.drawImage(im,left,top,extent,height,0,top,extent,height);c.restore();
  }
}
export function simpleAnimals(art,quality){
  const orientations=new WeakMap();
  function animal(c,e,species,id){
    const im=rigImage(id);if(!im.complete||!im.naturalWidth)return;
    const dragon=species==='dragon',fish=species==='fish',whole=spriteCircle(im,dragon,fish);
    const fit=dragon&&e.form?whole.front:whole,scale=e.r*(dragon?.94:.97)/fit.r;
    const length=im.naturalWidth*scale,h=im.naturalHeight*scale;
    c.save();c.globalAlpha*=e.opacity??e.formOpacity??1;c.translate(e.x,e.y);
    const desired=Math.atan2(e.aim.y,e.aim.x),time=this?.pond?.time||0;
    let state=orientations.get(e);
    if(!state||state.species!==species||state.form!==e.form){
      state={angle:desired,time,species,form:e.form,turnRate:0,neck:0,body:0,tail:0};
      orientations.set(e,state);
    }
    const delta=Math.atan2(Math.sin(desired-state.angle),Math.cos(desired-state.angle));
    const dt=Math.max(0,Math.min(.1,time-state.time));
    const controlled=e.id==='human'&&(dragon||fish);
    const playerRate=controlled?playerYawRate(species,delta,dt):0;
    if(dragon||controlled){
      const steps=Math.ceil(dt*120);
      for(let i=0;i<steps;i++){
        const h=dt/steps,error=Math.atan2(Math.sin(desired-state.angle),Math.cos(desired-state.angle));
        state.turnRate=controlled?playerRate:dragonYawRate(error,state.turnRate,h);
        state.angle+=state.turnRate*h;
        state.neck+=(state.turnRate/(fish?5.6:4.25)-state.neck)*(-Math.expm1(-h*17));
        state.body+=(state.neck-state.body)*(-Math.expm1(-h*(fish?10:6)));
        state.tail+=(state.body-state.tail)*(-Math.expm1(-h*(fish?7:4)));
      }
    }else state.angle+=delta*(1-Math.exp(-dt*(species==='turtle'?4:fish?9:12)));
    state.time=time;
    const angle=state.angle;
    if(dragon||controlled){
      c.rotate(angle);
      swimSilhouette(c,im,fit,scale,time,state,this.camera.scale,whole.strips,controlled?whole.pivotX:fit.x);
      c.restore();return;
    }
    c.rotate(angle+Math.sin(time*4)*.035);
    if(species==='shrimp'&&Math.cos(angle)<0)c.scale(1,-1);
    c.drawImage(im,-fit.x*scale,-fit.y*scale,length,h);c.restore();
  }
  return {metrics:{mode:'sprite'},pond:null,camera:null,
    visualPadding(e){return e.type?e.r*1.39:e.r*1.08+4;},
    update(dt,arena,camera){this.camera=camera;},
    draw(c,e){if(e.type)return art.draw(c,e,this.pond.time,this.camera.scale,e.mass<this.pond.player.mass,quality.aura,quality.trail===1);
      if(e.morphGhost)return;animal.call(this,c,e,e.species,e.rigId);},
    drawPlayer(c,e){if(e.form)animal.call(this,c,e,e.form.species,e.form.rigId);}
  };
}
export function lightInk(canvas,world,ground,settings){
  const c=canvas.getContext('2d');
  const renderer={ctx:c,ground,fallback:true,light:true,fluid:{},camera:{x:0,y:0,scale:1},
    resize(){this.viewW=canvas.clientWidth||innerWidth;this.viewH=canvas.clientHeight||innerHeight;
      const d=settings.density;canvas.width=Math.round(this.viewW*d);canvas.height=Math.round(this.viewH*d);c.setTransform(d,0,0,d,0,0);},
    visible(e,r){const cam=this.camera;return e.x+r>=cam.x&&e.x-r<=cam.x+this.viewW/cam.scale&&e.y+r>=cam.y&&e.y-r<=cam.y+this.viewH/cam.scale;},
    beginWorldClip(){const cam=this.camera;c.save();c.beginPath();c.rect(-cam.x*cam.scale,-cam.y*cam.scale,world.width*cam.scale,world.height*cam.scale);c.clip();},
    endWorldClip(){c.restore();},dispose(){},
    trail:{presetKey:'light',draw(){}},
    drawWorldInk(ctx){const p=world.player;if(p.form!=='ink')return;ctx.beginPath();
      if(settings.aura){const g=ctx.createRadialGradient(p.x,p.y,p.r*.75,p.x,p.y,p.r*1.08);g.addColorStop(0,'#191e1a');g.addColorStop(.72,'#222a24');g.addColorStop(1,'rgba(34,42,36,0)');ctx.fillStyle=g;}
      else ctx.fillStyle='#202722';
      ctx.arc(p.x,p.y,p.r*(settings.aura?1.08:1),0,TAU);ctx.fill();}
  };
  renderer.resize();
  return {renderer,updateView(view){const cam=renderer.camera;Object.assign(cam,{x:view.x-renderer.viewW/(2*view.scale),y:view.y-renderer.viewH/(2*view.scale),scale:view.scale});return true;},
    step(){}
  };
}
