import {LivingPainter,denseDragonMesh} from '../src-v5/ink/living-painter.js';
import {makeCurve,sampleCurve,sampleSmoothFrame} from '../previews/creature-rig/runtime/ink-creature.mjs';

const TAU=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const turnDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

// The V5 mesh and all joint weights are retained. The leading end steers
// first, while the rest of that same spine samples the recent heading path.
const followTime={fish:.34,shrimp:.27,turtle:.23,dragon:.76};
function bendDelay(species,s) {
  return followTime[species]*smooth((s-(species==='dragon'?.13:.09))/.85);
}

// The complete creature, including ink-bearing fins, fits inside the physical
// radius. Cache the actual drawn mesh once per pose to avoid extra GPU mapping.
function enclosing(points){
  let left=points[0],right=left,top=left,bottom=left;
  for(const p of points){
    if(p.x<left.x)left=p;if(p.x>right.x)right=p;
    if(p.y<top.y)top=p;if(p.y>bottom.y)bottom=p;
  }
  let a=left,b=right;
  if(Math.hypot(bottom.x-top.x,bottom.y-top.y)>Math.hypot(b.x-a.x,b.y-a.y)){a=top;b=bottom;}
  let x=(a.x+b.x)/2,y=(a.y+b.y)/2,r=Math.hypot(b.x-a.x,b.y-a.y)/2;
  // Ritter's expansion preserves containment of every earlier vertex.
  for(const p of points){
    const d=Math.hypot(p.x-x,p.y-y);
    if(d>r){const k=(d-r)/(2*d);x+=(p.x-x)*k;y+=(p.y-y)*k;r=(d+r)/2;}
  }
  return {x,y,r:Math.max(.01,r),bounds:{minX:left.x,minY:top.y,maxX:right.x,maxY:bottom.y}};
}
function poseGeometry(c){
  if(c.v6Geometry?.pose===c.pose&&c.v6Geometry.time===c.time)return c.v6Geometry;
  const points=[];
  const rect=(bounds,pivot,m)=>{
    if(!bounds)return;
    for(const [x,y] of [[bounds.x,bounds.y],[bounds.x+bounds.w,bounds.y],[bounds.x+bounds.w,bounds.y+bounds.h],[bounds.x,bounds.y+bounds.h]]){
      const dx=x-pivot[0],dy=y-pivot[1];
      points.push({x:m.x+m.a*dx+m.c*dy,y:m.y+m.b*dx+m.d*dy});
    }
  };
  const visit=()=>{
    if(c.species==='turtle'){
      const src=sampleCurve(c.sourceCurve,0),target=sampleCurve(c.targetCurve,0);
      rect(c.bodyBounds,[src.x,src.y],c.rigidTransform(target,Math.atan2(target.ty,target.tx),Math.atan2(src.ty,src.tx)));
    }else if(c.mesh){
      const mapped=c.mapMesh(c.mesh);
      for(const i of c.mesh.activeIndices)points.push({...mapped[i]});
    }
    for(const l of c.layers){
      if(l.finMesh){
        const mapped=c.mapMesh(l.finMesh,l);
        for(const i of l.finMesh.activeIndices)points.push({...mapped[i]});
      }else rect(l.bounds,l.pivot,c.layerTransform(l));
    }
  };
  visit();
  if(c.species==='shrimp'&&c.paperEdgeOpacity>0&&!c.shrimpEdgePass){
    c.shrimpEdgePass=true;try{visit();}finally{c.shrimpEdgePass=false;}
  }
  // Tests may construct a skeleton before attaching the painted layers.
  if(!points.length)for(const [x,y] of c.pose)points.push({x,y});
  return c.v6Geometry={...enclosing(points),pose:c.pose,time:c.time};
}
function cachePoseMeshes(c){
  const map=c.mapMesh.bind(c),cache=new WeakMap();
  c.mapMesh=function(mesh,layer=null){
    const edge=!!this.shrimpEdgePass,previous=cache.get(mesh);
    if(previous?.pose===this.pose&&previous.time===this.time&&previous.edge===edge)return previous.mapped;
    const mapped=map(mesh,layer);cache.set(mesh,{pose:this.pose,time:this.time,edge,mapped});return mapped;
  };
  c.visualBounds=function(){return poseGeometry(this).bounds;};
}

// Use the original full source-space vertex positions at the koi's neck.
// Projecting a vertex only to the nearest segment at a bent spine joint used
// to discard its longitudinal offset. At the skull use a rigid frame and
// smoothly blend into the deforming body rather than folding the neck mesh.
function skinFish(c){
  const native=c.mapMesh.bind(c),data=new WeakMap();
  const source=c.sourceCurve,skull=sampleSmoothFrame(source,.105);
  let targetCurve=null,frame;
  function headFrame(){
    if(targetCurve!==c.targetCurve){
      targetCurve=c.targetCurve;
      const head=sampleSmoothFrame(targetCurve,.105);
      const a=Math.atan2(head.ty,head.tx)-Math.atan2(skull.ty,skull.tx);
      frame={x:head.x,y:head.y,cs:Math.cos(a),sn:Math.sin(a)};
    }
    return frame;
  }
  function prepare(s,x,y){
    const f=sampleSmoothFrame(source,s),dx=x-f.x,dy=y-f.y;
    return {s,long:dx*f.tx+dy*f.ty,cross:-dx*f.ty+dy*f.tx,hx:x-skull.x,hy:y-skull.y,weight:1-smooth((s-.18)/.10)};
  }
  function map(v,out={}){
    const k=c.length/source.length,p=sampleSmoothFrame(c.targetCurve,v.s);
    let x=p.x+(v.long*p.tx-v.cross*p.ty)*k,y=p.y+(v.long*p.ty+v.cross*p.tx)*k;
    if(v.weight){
      const f=headFrame(),rx=f.x+(f.cs*v.hx-f.sn*v.hy)*k,ry=f.y+(f.sn*v.hx+f.cs*v.hy)*k;
      x+=(rx-x)*v.weight;y+=(ry-y)*v.weight;
    }
    out.x=x;out.y=y;return out;
  }
  c.mapPoint=function(s,t,out={}){
    const p=sampleCurve(source,s);
    return map(prepare(s,p.x-p.ty*t*source.length,p.y+p.tx*t*source.length),out);
  };
  c.mapMesh=function(mesh,layer=null){
    if(layer?.strandCurve)return native(mesh,layer);
    let cache=data.get(mesh);
    if(!cache){
      const x=layer?.bounds.x||0,y=layer?.bounds.y||0;
      cache={vertices:mesh.vertices.map(v=>prepare(v.s,v.x+x,v.y+y)),mapped:mesh.vertices.map(()=>({x:0,y:0}))};data.set(mesh,cache);
    }
    const anchor=layer?this.mapPoint(layer.anchor.s,layer.anchor.t):null;
    const angle=layer?this.layerMotion(layer)+(this.offsets.get(layer.name)?.rotation||0):0;
    for(let i=0;i<mesh.vertices.length;i++){
      const p=map(cache.vertices[i],cache.mapped[i]),flap=mesh.vertices[i].flap;
      if(!anchor||!flap)continue;
      const cs=Math.cos(angle*flap),sn=Math.sin(angle*flap),dx=p.x-anchor.x,dy=p.y-anchor.y;
      p.x=anchor.x+cs*dx-sn*dy;p.y=anchor.y+sn*dx+cs*dy;
    }
    return cache.mapped;
  };
}

// The shell is a rigid body, but the head is carried by a curved neck. Map
// the root in the shell's frame, bend only the connecting neck, then carry
// the distal skull along the resulting tangent with its shape intact.
const turtleHeadMeshes=new WeakMap();
function articulateTurtle(c) {
  const sourceOrigin=sampleCurve(c.sourceCurve,0);
  const sourceAngle=Math.atan2(sourceOrigin.ty,sourceOrigin.tx);
  const originalNeck=c.layers.find(layer=>layer.kind==='head');
  let neck=originalNeck;
  if(neck?.image){
    let mesh=turtleHeadMeshes.get(neck.image);
    if(!mesh){
      const im=neck.image,w=im.width,h=im.height;
      mesh=denseDragonMesh(im.getContext('2d').getImageData(0,0,w,h).data,w,h,c.sourceCurve,
        {x:neck.bounds.x,y:neck.bounds.y},32);
      turtleHeadMeshes.set(neck.image,mesh);
    }
    neck={...neck,finMesh:mesh};c.layers=c.layers.map(l=>l===originalNeck?neck:l);
  }
  const [px,py]=neck.pivot,dx=sourceOrigin.x-px,dy=sourceOrigin.y-py;
  const distance=Math.hypot(dx,dy)||1,ux=dx/distance,uy=dy/distance;
  const length=distance*.55,nativeMesh=c.mapMesh.bind(c),mapped=neck.finMesh?.vertices.map(()=>({x:0,y:0}));
  c.buildPose=function(){
    const lagged=this.angleAt(this.time-.24);
    const neckTurn=clamp(turnDelta(lagged,this.heading),-.48,.48);
    this.shellHeading=this.heading-neckTurn;this.neckTurn=neckTurn;
    const theta=this.shellHeading+Math.PI-sourceAngle,k=this.length/this.sourceCurve.length;
    this.shellFrame={cs:Math.cos(theta)*k,sn:Math.sin(theta)*k,k};
    return this.rig.spine.map(([x,y])=>{const p=shellPoint(this,x,y);return [p.x,p.y];});
  };
  function shellPoint(q,x,y,out={}){
    const {cs,sn}=q.shellFrame,dx=x-sourceOrigin.x,dy=y-sourceOrigin.y;
    out.x=q.x+cs*dx-sn*dy;out.y=q.y+sn*dx+cs*dy;return out;
  }
  function neckPoint(q,x,y,out={}){
    const along=(x-px)*ux+(y-py)*uy,across=-(x-px)*uy+(y-py)*ux;
    if(along<=0||Math.abs(q.neckTurn)<1e-5)return shellPoint(q,x,y,out);
    const bend=Math.min(length,along),angle=q.neckTurn*bend/length,curvature=q.neckTurn/length;
    const sn=Math.sin(angle),cs=Math.cos(angle),ex=along-bend;
    const u=sn/curvature+ex*cs-across*sn,v=(1-cs)/curvature+ex*sn+across*cs;
    return shellPoint(q,px+ux*u-uy*v,py+uy*u+ux*v,out);
  }
  c.layerTransform=function(layer){
    const anchor=shellPoint(this,...layer.pivot);
    const rotation=layer===neck?0:this.layerMotion(layer);
    return {...this.rigidTransform(anchor,this.shellHeading+Math.PI,sourceAngle,rotation),
      opacity:this.offsets.get(layer.name)?.opacity??1,rotation};
  };
  c.mapMesh=function(mesh,layer=null){
    if(layer!==neck||!mapped)return nativeMesh(mesh,layer);
    for(let i=0;i<mesh.vertices.length;i++){const v=mesh.vertices[i];neckPoint(this,v.x+neck.bounds.x,v.y+neck.bounds.y,mapped[i]);}
    return mapped;
  };
  c.mapPoint=function(s,t,out={}){
    const at=sampleCurve(this.sourceCurve,s);
    const x=at.x-at.ty*t*this.sourceCurve.length,y=at.y+at.tx*t*this.sourceCurve.length;
    return s<neck.anchor.s?neckPoint(this,x,y,out):shellPoint(this,x,y,out);
  };
}

export function steerCreature(c,actor) {
  const nativeStep=c.step.bind(c),segments=c.v5PlayerDetail?96:48;
  const direction=()=>actor.aim&&Math.hypot(actor.aim.x,actor.aim.y)>.01?
    Math.atan2(actor.aim.y,actor.aim.x):Math.atan2(actor.vy||0,actor.vx||0);
  if(c.species==='shrimp'){
    // Use V5's articulated, side-on paper turn. Its native puppet switches
    // handedness at the edge of the turn, so legs remain below the body.
    const pitch=()=>clamp(Math.atan2(Math.sin(direction()),Math.abs(Math.cos(direction()))),-.55,.55);
    const facing=Math.cos(direction())<0?-1:1;
    c.reset(0,0,facing>0?pitch():Math.PI-pitch());
    c.update=function(dt){
      const count=Math.max(1,Math.ceil(dt*120)),h=dt/count;
      for(let i=0;h>0&&i<count;i++){
        const mag=Math.hypot(this.input.x,this.input.y);
        const target=direction(),desired=Math.cos(target);
        const side=Math.abs(desired)>.17?Math.sign(desired):this.desiredFacing;
        const incline=pitch();
        this.desiredFacing=side;this.targetInclination=incline;
        // Keep a side profile even when the player steers straight upwards.
        this.setInput(side*Math.cos(incline)*mag,Math.sin(incline)*mag);
        nativeStep(h);
        this.setInput(Math.cos(target)*mag,Math.sin(target)*mag);
      }
      this.pose=this.buildPose();this.targetCurve=makeCurve(this.pose,false);
    };
    cachePoseMeshes(c);return;
  }
  c.dragonBend=0;
  c.buildPose=function(){
    const p=this.profile,points=[[this.x,this.y]],step=this.length/segments;
    // A straight swim sends only a small travelling wave down the spine.
    // A turn stores the recent yaw and propagates it towards the tail.
    const amplitude=this.species==='dragon'?.095+.04*this.drive+.46*this.dragonBend:
      p.idle+(p.amplitude-p.idle)*this.drive;
    for(let i=0;i<segments;i++){
      const s=(i+.5)/segments,delay=bendDelay(this.species,s);
      const flex=this.species==='dragon'?smooth((s-.12)/.18):smooth((s-.14)/.86);
      const oscillation=this.species==='dragon'?Math.cos(s*TAU*p.waves-this.wavePhase):
        Math.sin(this.wavePhase-s*TAU*p.waves);
      const angle=this.angleAt(this.time-delay)+Math.PI+amplitude*flex*oscillation;
      const last=points[i];
      points.push([last[0]+Math.cos(angle)*step,last[1]+Math.sin(angle)*step]);
    }
    return points;
  };
  if(c.species==='turtle')articulateTurtle(c);
  if(c.species==='fish')skinFish(c);
  cachePoseMeshes(c);
  c.reset(0,0,direction());
  c.update=function(dt){
    const count=Math.max(1,Math.ceil(dt*120)),step=dt/count;
    for(let i=0;step>0&&i<count;i++){
      const previous=this.heading,target=direction();
      nativeStep(step); // Preserve V5 fins, legs, wing phase and feeler forces.
      const angle=turnDelta(previous,target);
      const responsiveness=this.species==='turtle'?5:this.species==='fish'?10:24;
      const limit=this.species==='turtle'?2.1:this.species==='fish'?7:16;
      const turn=clamp(angle*(1-Math.exp(-responsiveness*step)),-limit*step,limit*step);
      this.heading=previous+turn;
      this.angularVelocity=step>0?turn/step:0;
      if(this.species==='dragon'){
        const targetBend=Math.min(1,Math.abs(this.angularVelocity)/2.8);
        this.dragonBend+=(targetBend-this.dragonBend)*(1-Math.exp(-step*(targetBend>this.dragonBend?8:3.8)));
      }
      this.targetHeading=target;
      const entry=this.history.at(-1);
      entry.a=this.heading;entry.v=this.angularVelocity;
      if(Math.abs(angle)>.045)this.bentUntil=this.time+followTime[this.species]+.08;
    }
    this.pose=this.buildPose();
    this.targetCurve=makeCurve(this.pose,false);
  };
  c.update(0);
}

// Cache the actual painted V6 straight swim during the loading screen.
// Turning dragons still draw the articulated mesh at every displayed pose.
const glideCaches=new WeakMap();
export function prepareDragonGlide(assets){
  const asset=assets.dragon;
  if(!glideCaches.has(asset))glideCaches.set(asset,bake());
  return glideCaches.get(asset);
  async function bake(){
    const painter=new HeadFirstPainter({assets}),actor={id:'dragon-glide',species:'dragon',aim:{x:1,y:0}};
    const q=painter.ensure(actor),c=q.creature,frames=[];
    try{
      c.reset(0,0,0);c.drive=.75;c.locomotion=1;
      for(let i=0;i<32;i++){
        const phase=TAU*i/32;
        c.time=i/32*3;c.wavePhase=c.finPhase=c.gaitPhase=phase;
        c.pose=c.buildPose();c.targetCurve=makeCurve(c.pose,false);
        const fit=poseGeometry(c),a={x:fit.x,y:fit.y},b=fit.bounds,pad=1.25;
        const x=b.minX-pad,y=b.minY-pad,w=b.maxX-b.minX+pad*2,h=b.maxY-b.minY+pad*2;
        const pixels=460/Math.max(w,h);
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(w*pixels);canvas.height=Math.ceil(h*pixels);
        const ctx=canvas.getContext('2d');ctx.setTransform(pixels,0,0,pixels,-x*pixels,-y*pixels);
        c.draw(ctx);
        frames.push({canvas,x:x-a.x,y:y-a.y,w:canvas.width/pixels,h:canvas.height/pixels,radius:fit.r});
        if(i%4===3)await new Promise(resolve=>setTimeout(resolve,0));
      }
      asset.pondGlide=frames;
    }finally{painter.dispose();}
  }
}

export class HeadFirstPainter extends LivingPainter {
  ensure(e){
    const q=super.ensure(e);
    if(q&&!q.circleReady){
      steerCreature(q.creature,e);
      q.baseFit=poseGeometry(q.creature).r;q.circleReady=true;
    }
    return q;
  }
  configure(q,e){
    const r=e.r,geometry=poseGeometry(q.creature);
    // Physical size belongs to the simulation. Fit the whole pose within it;
    // a coiled tail may use less room without causing visible size pumping.
    q.geometry=geometry;
    q.scale=r*.97/Math.max(geometry.r,q.baseFit*.90);
    q.anchor={x:geometry.x,y:geometry.y};q.coreRadius=q.renderRadius=q.shownRadius=r;
    q.bubble=false;q.x=e.x;q.y=e.y;
  }
  update(dt,arena,camera,viewport){
    super.update(dt,arena,camera,viewport);
    for(const [e,q] of this.records){
      const margin=this.visualPadding(e)*camera.scale;
      const x=(e.x-camera.x)*camera.scale,y=(e.y-camera.y)*camera.scale;
      q.visible=e.id==='human'||x+margin>=0&&y+margin>=0&&x-margin<viewport.width&&y-margin<viewport.height;
      if(!q.visible||q.age<1/120-.0001||e.dead)continue;
      const c=q.creature,speed=Math.hypot(e.vx||0,e.vy||0);
      const limit=Math.max(1,arena.speed?.(e,false)||100,speed);
      c.setInput((e.vx||0)/limit,(e.vy||0)/limit);
      c.vx=c.vy=0;c.update(Math.min(.1,q.age));q.age=0;
      if(e.id==='human'&&q.species==='dragon'){c.vx=e.vx/q.scale;c.vy=e.vy/q.scale;}
      this.configure(q,e);this.syncBody(q,e);this.metrics.animated++;
    }
  }
  visualPadding(e){
    if(e.morphGhost){const f=e.morphGhost;return e.r*Math.max(-f.left,-f.top,f.left+f.width,f.top+f.height);}
    return e.r*1.08+4;
  }
  raster(q,e,camera,viewport){
    if(q.species!=='dragon')return super.raster(q,e,camera,viewport);
    // Both the straight-swim cache and live turning geometry fit this same
    // physical circle, so the raster can stay tight and avoid long-tail tiles.
    const c=q.creature,k=q.scale,pad=12/camera.scale;
    const x=Math.max(e.x-e.r-pad,camera.x-pad),y=Math.max(e.y-e.r-pad,camera.y-pad);
    const right=Math.min(e.x+e.r+pad,camera.x+viewport.width/camera.scale+pad);
    const bottom=Math.min(e.y+e.r+pad,camera.y+viewport.height/camera.scale+pad);
    if(right<=x||bottom<=y)return false;
    const w=right-x,h=bottom-y,span=e.r*2*camera.scale;
    const small=span<395;
    const cap=small?512:viewport.mobile?768:1024,pixelArea=small?115000:viewport.mobile?340000:690000;
    const pixels=Math.min(camera.scale*Math.min(globalThis.devicePixelRatio||1,2),cap/Math.max(w,h),Math.sqrt(pixelArea/(w*h)));
    const bucket=n=>Math.ceil(n*pixels/96)*96;
    const bw=bucket(w),bh=bucket(h);
    q.tile??=document.createElement('canvas');
    if(bw>q.tile.width||bw*2<q.tile.width)q.tile.width=bw;
    if(bh>q.tile.height||bh*2<q.tile.height)q.tile.height=bh;
    const ctx=q.tile.getContext('2d');ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0,0,q.tile.width,q.tile.height);
    ctx.setTransform(pixels*k,0,0,pixels*k,(e.x-q.anchor.x*k-x)*pixels,(e.y-q.anchor.y*k-y)*pixels);
    const glide=q.asset.pondGlide;
    ctx.save();
    if(small&&glide&&c.dragonBend<.045&&c.time>=(c.bentUntil||0)){
      const phase=((c.wavePhase/TAU)%1+1)%1,frame=glide[Math.floor(phase*glide.length)];
      ctx.translate(q.anchor.x,q.anchor.y);ctx.rotate(c.heading);
      const fit=Math.min(1,q.geometry.r/frame.radius);ctx.scale(fit,fit);
      ctx.drawImage(frame.canvas,frame.x,frame.y,frame.w,frame.h);
    }else c.draw(ctx);
    ctx.restore();
    q.world={x,y,w:q.tile.width/pixels,h:q.tile.height/pixels};
    q.rasterX=e.x;q.rasterY=e.y;q.renderAge=0;this.metrics.liveRasters++;
    return true;
  }
  atlasFrame(q,e){
    // Dragon body samples, head pickup and wake must all use the same moving
    // spine at map overview; its straight-flight cache uses that same rig.
    if(q.species==='dragon')return null;
    const atlas=q.asset.npcAtlas;
    if(!atlas)return null;
    const viewScale=this.camera?.scale||1,pixelScale=viewScale*q.scale;
    const span=Math.max(atlas.bounds.w,atlas.bounds.h)*pixelScale;
    // In the overview a swimming animal may be shorter than a button.
    // Keep the original rig's interpolated painted frames while it turns;
    // reserving live skinning for a close-up avoids frequent GPU readbacks.
    const small=span<=80;
    if(!small&&q.creature.time<q.creature.bentUntil)return null;
    const frame=super.atlasFrame(q,e);
    if(frame||!small||e.id==='human'||e.controller?.type==='human')return frame;
    // A high-DPI overview can slightly exceed the baked texture density.
    // Accept at most 1.6x enlargement of the original antialiased painting.
    const size=atlas.frames[0].canvas;
    const density=Math.min(globalThis.devicePixelRatio||1,2);
    if(atlas.bounds.w*pixelScale*density>size.width*1.6||
       atlas.bounds.h*pixelScale*density>size.height*1.6)return null;
    if(q.atlasPhase===undefined){
      let seed=17;for(const ch of String(e.id||'living'))seed=(seed*31+ch.charCodeAt(0))>>>0;
      q.atlasPhase=seed/4294967296;
    }
    const phase=(this.clock/atlas.seconds+q.atlasPhase)%1;
    const position=phase*atlas.frames.length,index=Math.floor(position);
    return {atlas,index,fraction:position-index,frame:atlas.frames[index],next:atlas.frames[(index+1)%atlas.frames.length]};
  }
  atlasTransform(q,e,sprite){
    const b=sprite.atlas.bounds,c=q.creature;
    const scale=e.r*1.94/Math.hypot(b.w,b.h);
    const x=b.x+b.w/2,y=b.y+b.h/2;
    const mirror=q.species==='shrimp'?c.facing*Math.max(.08,c.presentationWidth):1;
    const theta=q.species==='shrimp'?c.inclination*c.facing:c.heading;
    return {x,y,scale,mirror,theta};
  }
  syncBody(q,e){
    // Native fluid emitters use exactly the same fitted body as the painter.
    // Their offsets are relative to the actual enclosing circle, not the old
    // head/torso anchor. The simulation remains authoritative for collisions.
    const c=q.creature,sprite=this.atlasFrame(q,e),pose=sprite?sprite.index+sprite.fraction:c.pose;
    if(q.bodyPose===pose&&q.bodyScale===q.scale&&q.bodyAngle===c.heading)return;
    q.bodyPose=pose;q.bodyScale=q.scale;q.bodyAngle=c.heading;
    const k=q.scale,a=q.anchor;
    let samples,sections;
    if(sprite){
      const {x,y,scale,mirror,theta}=this.atlasTransform(q,e,sprite),cs=Math.cos(theta),sn=Math.sin(theta);
      const interpolate=(rows,next)=>rows.map((p,i)=>{
        const b=next[i]||p,t=sprite.fraction,dx=(p.x+(b.x-p.x)*t-x)*mirror,dy=p.y+(b.y-p.y)*t-y;
        return {x:(dx*cs-dy*sn)*scale,y:(dx*sn+dy*cs)*scale,w:p.w,r:(p.r+(b.r-p.r)*t)*scale,s:p.s};
      });
      samples=interpolate(sprite.frame.body,sprite.next.body);sections=interpolate(sprite.frame.sections,sprite.next.sections);
    }else{
      const map=p=>{const point=c.mapPoint(p.s,p.t);return{x:(point.x-a.x)*k,y:(point.y-a.y)*k,w:p.w,r:(p.r||0)*c.length/c.sourceCurve.length*k,s:p.s};};
      samples=q.calibration.bodySamples.map(map);sections=q.calibration.bodySections.map(map);
    }
    e.livingBody={species:q.species,coreRadius:e.r,samples,sections,bound:e.r,
      area:(q.calibration.sourceArea||0)*(c.length/c.sourceCurve.length*k)**2,revision:++this.bodyRevision};
  }
  drawPlayer(ctx,player){
    ctx.save();ctx.globalAlpha*=player.formOpacity??1;
    try{this.draw(ctx,player);}finally{ctx.restore();}
  }
  draw(ctx,e,...args){
    if(e.morphGhost){
      const f=e.morphGhost;
      ctx.save();ctx.globalAlpha*=e.opacity;
      ctx.drawImage(f.canvas,e.x+f.left*e.r,e.y+f.top*e.r,f.width*e.r,f.height*e.r);
      ctx.restore();return;
    }
    const q=this.ensure(e);if(!q||!q.visible||e.dead)return;
    this.configure(q,e);
    ctx.save();ctx.globalAlpha*=e.opacity??1;
    try{
      const sprite=this.atlasFrame(q,e);
      if(sprite){
        const {x,y,scale,mirror,theta}=this.atlasTransform(q,e,sprite),b=sprite.atlas.bounds;
        ctx.translate(e.x,e.y);ctx.rotate(theta);ctx.scale(scale*mirror,scale);
        // Blend only at full quality; at overview distance a nearest frame
        // is enough and avoids a per-entity extra canvas composite.
        let picture=sprite.fraction<.5?sprite.frame.canvas:sprite.next.canvas;
        const blend=sprite.atlas.blendCanvas;
        if(blend&&this.quality==='high'){
          const mixed=blend.getContext('2d');mixed.clearRect(0,0,blend.width,blend.height);
          mixed.globalCompositeOperation='source-over';mixed.globalAlpha=1-sprite.fraction;mixed.drawImage(sprite.frame.canvas,0,0);
          mixed.globalCompositeOperation='lighter';mixed.globalAlpha=sprite.fraction;mixed.drawImage(sprite.next.canvas,0,0);
          mixed.globalAlpha=1;mixed.globalCompositeOperation='source-over';picture=blend;
        }
        ctx.drawImage(picture,b.x-x,b.y-y,b.w,b.h);
        q.lastDraw=this.clock;this.metrics.sharedFrames++;this.metrics.drawn++;
      }else{
        if(q.tile&&q.lastDraw!==this.clock&&q.renderAge>=1/60-.001)q.renderAge=Math.max(q.renderAge,1/30);
        super.draw(ctx,e,...args);
      }
    }finally{ctx.restore();}
  }
}

// Capture only the outgoing material, including its actual pose, on a
// transparent tile. It follows the centre at its captured size while the new
// animal becomes opaque. Nothing on the pond floor is captured.
export function captureForm(painter,hero,renderer){
  const {camera}=renderer,formed=!!hero.form;
  let left=-hero.r*2.15,top=left,width=-2*left,height=width;
  if(formed){
    const q=painter.ensure(hero);
    if(!q)return null;
    painter.configure(q,hero);
    const b=q.creature.visualBounds(),k=q.scale;
    left=(b.minX-q.anchor.x)*k-2;top=(b.minY-q.anchor.y)*k-2;
    width=(b.maxX-b.minX)*k+4;height=(b.maxY-b.minY)*k+4;
  }
  const clip=hero.outgoingPaint;
  if(clip){
    const f=clip.morphGhost,r=clip.r;
    const right=Math.max(left+width,(f.left+f.width)*r),bottom=Math.max(top+height,(f.top+f.height)*r);
    left=Math.min(left,f.left*r);top=Math.min(top,f.top*r);width=right-left;height=bottom-top;
  }
  const canvas=document.createElement('canvas');
  const scale=Math.min(camera.scale*Math.min(2,globalThis.devicePixelRatio||1),1024/Math.max(width,height));
  canvas.width=Math.max(1,Math.ceil(width*scale));canvas.height=Math.max(1,Math.ceil(height*scale));
  const c=canvas.getContext('2d');
  c.setTransform(scale,0,0,scale,-(hero.x+left)*scale,-(hero.y+top)*scale);
  if(clip)painter.draw(c,clip);
  if(formed)painter.drawPlayer(c,hero);
  else{
    // The native ink material is a transparent viewport layer (one backing
    // pixel per CSS pixel here, independent of the output canvas density).
    renderer.drawWorldInk(c);
    // Retain the V5 wet edge without cutting a square out of the soft wake.
    const wash=c.createRadialGradient(hero.x,hero.y,hero.r*1.04,hero.x,hero.y,hero.r*2.05);
    wash.addColorStop(0,'#000');wash.addColorStop(1,'transparent');
    c.globalCompositeOperation='destination-in';c.fillStyle=wash;
    c.fillRect(hero.x+left,hero.y+top,width,height);

  }
  return {canvas,left:left/hero.r,top:top/hero.r,width:width/hero.r,height:height/hero.r};
}
