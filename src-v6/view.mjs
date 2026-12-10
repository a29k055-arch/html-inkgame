import {constrainPlayerPoint} from './sim.mjs';
import {openingSpan} from './levels-scale.mjs';
import {cameraHeight} from './preferences.mjs';
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const cameraMass=p=>p.mass>0?p.mass:(p.r/2)**2;
// Cubic Bézier with control points (⅓,0) and (⅔,1). Its x-coordinate is time.
const ease=t=>t*t*(3-2*t);
const lerp=(a,b,t)=>a+(b-a)*t;
export const AUTO_OVERVIEW_MASS=250000;

export function createCamera(canvas,meter=null) {
  const camera={x:0,y:0,scale:1};
  let zoomRatio=1,offsetX=0,offsetY=0,inspected=null,dragon=false;
  let motion=null,cachedWidth=0,cachedHeight=0,top=0;
  let growthScale=1,manualZoom=false,mode='auto',allowZoom=true;
  let stageScale=1,homeRadius=1,manualMass=0;
  let baseHeight=100,activeHeight=100;
  function ranges(w) {
    const width=canvas.clientWidth||innerWidth,height=canvas.clientHeight||innerHeight;
    if(width!==cachedWidth||height!==cachedHeight){
      top=Math.min(height*.24,(meter?.getBoundingClientRect().bottom||0)+12);
      cachedWidth=width;cachedHeight=height;
    }
    const overview=Math.min((width-12)/w.width,(height-top-9)/w.height);
    // Keep the closer framing after every change of mass, including a restart.
    return {width,height,overview,initial:Math.max(overview,Math.min(width,height)/openingSpan(homeRadius)*100/activeHeight)};
  }
  function travel(duration,hold=0){
    motion={from:{...camera},elapsed:0,duration,hold};
  }
  function update(w,dt=0) {
    if(!manualZoom&&!inspected&&activeHeight!==baseHeight){activeHeight=baseHeight;travel(.35);}
    const {width,height,initial,overview}=ranges(w),p=w.player;
    const transformed=p.form==='dragon';
    if(transformed!==dragon){
      dragon=transformed;travel(dragon ? .85 : .7);
    }
    const mass=cameraMass(p);
    // A pickup during a pinch must not cancel the next minimap inspection.
    // Resume growth tracking when the player explicitly returns to follow.
    if(mode==='auto'&&manualZoom&&!inspected&&!motion?.interactive&&Math.abs(mass-manualMass)>1e-8){
      manualZoom=false;zoomRatio=1;inspected=null;offsetX=offsetY=0;
      travel(.65);
    }
    if(!manualZoom&&!inspected){
      const leading=!w.tutorial&&Number.isFinite(w.largest)&&mass>w.largest;
      const floor=Math.min(1,overview*(leading?1:1.12)/initial);
      if(mode==='auto'){
        // Ink mass represents area. Inverse radius keeps its projected size
        // constant until the camera reaches the limits of this painting.
        const wanted=clamp((leading?.9:1)*homeRadius/(2*Math.sqrt(Math.max(mass,1e-8))),floor,3.5);
        growthScale=lerp(growthScale,wanted,1-Math.exp(-Math.max(0,dt)*4));
      }else{
        const next=mass<1000?0:mass<10000?.16:mass<50000?.34:mass<150000?.60:mass<AUTO_OVERVIEW_MASS?.83:1;
        if(stageScale!==next){
          stageScale=next;
          if(!motion)travel(.9);
        }
        growthScale=Math.exp(Math.log(floor)*stageScale);
      }
    }
    const targetScale=clamp(initial*growthScale*zoomRatio*(dragon ? .74 : 1),overview,initial*9);
    let t=1;
    if(motion){
      motion.elapsed+=Math.max(0,dt);
      t=ease(clamp((motion.elapsed-motion.hold)/motion.duration,0,1));
      camera.scale=Math.exp(lerp(Math.log(motion.from.scale),Math.log(targetScale),t));
    }else camera.scale=targetScale;
    const halfW=width/camera.scale/2,halfH=height/camera.scale/2;
    const position=(target,half,size)=>size<=2*half?size/2:clamp(target,half,size-half);
    const blend=clamp(1-(camera.scale/overview-1)/.45,0,1);
    const inset=top*blend/camera.scale,bottom=9*blend/camera.scale;
    const aim=inspected||p;
    const tx=position(aim.x+offsetX,halfW,w.width);
    const ty=position(aim.y+offsetY,halfH-(inset+bottom)/2,w.height)-(inset-bottom)/2;
    camera.x=motion?lerp(motion.from.x,tx,t):tx;
    camera.y=motion?lerp(motion.from.y,ty,t):ty;
    if(t>=1)motion=null;
    if(!inspected&&!motion){
      const decay=Math.exp(-dt*Math.min(1.6,Math.hypot(p.vx||0,p.vy||0)*.014));
      offsetX*=decay;offsetY*=decay;
    }
    return camera;
  }
  function zoom(w,factor,x,y) {
    const {width,height,initial,overview}=ranges(w),box=canvas.getBoundingClientRect();
    if(!allowZoom||!Number.isFinite(factor)||factor<=0||factor===1)return;
    manualZoom=true;manualMass=cameraMass(w.player);
    const formScale=growthScale*(dragon ? .74 : 1);
    // Accumulate wheel/pinch events even if they arrive before the next paint.
    const old=motion?.interactive?initial*zoomRatio*formScale:camera.scale;
    const scale=clamp(old*factor,overview,initial*3.5);
    if(factor>1){
      inspected=null;offsetX=offsetY=0;
    }else{
      const aim=inspected||w.player,u=x-box.left-width/2,v=y-box.top-height/2;
      offsetX=camera.x-aim.x+u*(1/camera.scale-1/scale);
      offsetY=camera.y-aim.y+v*(1/camera.scale-1/scale);
    }
    zoomRatio=scale/(initial*formScale);
    if(!motion?.interactive){travel(.22);motion.interactive=true;}
  }
  function inspect(w,x,y){
    inspected={x:clamp(x,0,w.width),y:clamp(y,0,w.height)};
    offsetX=offsetY=0;
    if(!motion?.map){travel(.36);motion.map=true;}
    return camera;
  }
  function follow(){
    if(inspected){inspected=null;offsetX=offsetY=0;travel(.40);}
  }
  function introduce(w,duration=3){
    const {initial,width,height}=ranges(w);
    // The arrival close-up must still fit the biggest starting drop.
    const span=Math.min(width,height)/(Math.max(1,w.player.r)*initial);
    const start=Math.max(1,Math.min(span*.32,clamp(span*.145,3.3,9)));
    zoomRatio=start;update(w);zoomRatio=1;
    travel(Math.max(.01,duration*.86),duration*.14);return camera;
  }
  function reset(w){
    activeHeight=baseHeight;
    cachedWidth=cachedHeight=0;inspected=motion=null;dragon=w.player.form==='dragon';
    homeRadius=w.player.mass>0?2*Math.sqrt(w.player.mass):w.player.r;
    stageScale=0;
    growthScale=1;manualZoom=false;zoomRatio=1;offsetX=offsetY=0;return update(w);
  }
  return {update,zoom,inspect,follow,introduce,reset,
    configure(next,manual=true,height=100){
      baseHeight=cameraHeight(height);
      const chosen=next==='staged'?'staged':'auto';
      if(mode!==chosen||allowZoom!==manual){
        mode=chosen;allowZoom=manual;manualZoom=false;zoomRatio=1;
        offsetX=offsetY=0;inspected=null;travel(.35);
      }
    },
    screenToWorld(w,x,y){const box=canvas.getBoundingClientRect(),{width,height}=ranges(w);
      return constrainPlayerPoint(w,camera.x+(x-box.left-width/2)/camera.scale,camera.y+(y-box.top-height/2)/camera.scale);
    }};
}

export function createMinimap(canvas,onInspect,onFollow) {
  const surface=canvas.parentElement;
  let layout=null,drag=null,lastTap=null;
  function look(e){
    if(!layout)return;
    const box=canvas.getBoundingClientRect();
    const {ox,oy,mapW,mapH,scale}=layout;
    const x=clamp(e.clientX-box.left-ox,0,mapW)/scale;
    const y=clamp(e.clientY-box.top-oy,0,mapH)/scale;
    onInspect(x,y);
  }
  surface.addEventListener('pointerdown',e=>{
    if(drag||e.button!==0||e.isPrimary===false)return;
    e.preventDefault();e.stopPropagation();surface.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,time:e.timeStamp,tap:true};look(e);
  });
  surface.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return;
    if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8)drag.tap=false;
    look(e);
  });
  surface.addEventListener('pointerup',e=>{
    if(e.pointerId!==drag?.id)return;
    const tap=drag.tap&&e.timeStamp-drag.time<400;drag=null;
    if(!tap){lastTap=null;return;}
    const second=lastTap&&lastTap.type===e.pointerType&&e.timeStamp-lastTap.time<=360
      &&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<=18;
    if(second){lastTap=null;onFollow?.();}
    else lastTap={time:e.timeStamp,type:e.pointerType,x:e.clientX,y:e.clientY};
  });
  for(const type of ['pointercancel','lostpointercapture'])surface.addEventListener(type,e=>{
    if(e.pointerId===drag?.id){drag=null;lastTap=null;}
  });

  const c=canvas.getContext('2d');
  const terrain=document.createElement('canvas'),map=terrain.getContext('2d');
  let lastWorld=null,nextMapTime=0;
  return (world,camera,view,paintLayer)=>{
    const w=canvas.clientWidth||120,h=canvas.clientHeight||80,dpr=Math.min(window.devicePixelRatio||1,1);
    const resized=canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr);
    if(resized){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
    const scale=Math.min((w-9)/world.width,(h-9)/world.height);
    if(scale<=0)return;
    const mapW=world.width*scale,mapH=world.height*scale,ox=(w-mapW)/2,oy=(h-mapH)/2;
    layout={ox,oy,mapW,mapH,scale};
    function dot(ctx,x,y,r,color){ctx.beginPath();ctx.arc(ox+x*scale,oy+y*scale,r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();}
    // Opponents move fractions of a minimap pixel between updates. Keep the
    // camera rectangle and player at the display frame rate while reusing the map.
    if(resized||world!==lastWorld||world.time>=nextMapTime||world.status==='won'){
      if(terrain.width!==canvas.width||terrain.height!==canvas.height){terrain.width=canvas.width;terrain.height=canvas.height;}
      lastWorld=world;nextMapTime=world.time+.22;
      map.setTransform(dpr,0,0,dpr,0,0);map.clearRect(0,0,w,h);
      map.fillStyle='#f1e7d3';map.fillRect(ox,oy,mapW,mapH);
      if(paintLayer)map.drawImage(paintLayer,ox,oy,mapW,mapH);
      map.lineWidth=.7;map.strokeStyle='#a2926a77';map.strokeRect(ox,oy,mapW,mapH);
      map.save();map.beginPath();map.rect(ox,oy,mapW,mapH);map.clip();
      for(const leaf of world.leaves){
        dot(map,leaf.x,leaf.y,Math.max(1.45,leaf.r*scale),'#799477');
        for(const flower of leaf.flowers)dot(map,flower.x,flower.y,.8,'#fff0c5');
      }
      for(const flower of world.detachedFlowers||[])dot(map,flower.x,flower.y,.8,'#fff0c5');
      for(const e of world.enemies){
        const r=Math.max(1.05,Math.min(3.2,e.r*scale));
        dot(map,e.x,e.y,r,e.mass<world.player.mass?'#427e8a':'#996759');
        if(e.major||e.cornerBoss||e.mass===world.largest){
          map.beginPath();map.arc(ox+e.x*scale,oy+e.y*scale,r+1.25,0,Math.PI*2);
          map.lineWidth=(e.major||e.cornerBoss)?1.15:.7;map.strokeStyle='#7a4b3f';map.stroke();
        }
      }
      map.restore();
    }
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.drawImage(terrain,0,0,w,h);
    c.save();c.beginPath();c.rect(ox,oy,mapW,mapH);c.clip();
    const hw=view.clientWidth/(2*camera.scale),hh=view.clientHeight/(2*camera.scale);
    const x=clamp(camera.x-hw,0,world.width),y=clamp(camera.y-hh,0,world.height);
    const x2=clamp(camera.x+hw,0,world.width),y2=clamp(camera.y+hh,0,world.height);
    // On the large trial pond a phone can see less than one map pixel.
    // Preserve the fractional bounds rather than subtracting a whole pixel.
    const boxW=(x2-x)*scale,boxH=(y2-y)*scale;
    c.lineWidth=Math.min(1.2,Math.max(.65,Math.min(boxW,boxH)*.55));
    c.strokeStyle='#44574f';c.strokeRect(ox+x*scale,oy+y*scale,boxW,boxH);
    dot(c,world.player.x,world.player.y,3.1,'#fff8e4');dot(c,world.player.x,world.player.y,1.9,'#172c29');
    c.restore();
  };
}
