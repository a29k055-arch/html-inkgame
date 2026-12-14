import {batchDragonLayers} from './dragon-draw.mjs';
import {LivingPainter,denseDragonMesh,livingSpecies,LIVING_RIGS} from '../src-v5/ink/living-painter.js';
import {makeCurve,sampleCurve,sampleSmoothFrame} from '../previews/creature-rig/runtime/ink-creature.mjs';
import {dragonYawRate,playerYawRate,smoothYawRate,swimPivotS} from './dragon-turn.mjs';

const TAU=2*Math.PI;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const turnDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

// The V5 mesh and all joint weights are retained. The leading end steers
// first, while the rest of that same spine samples the recent heading path.
const followTime={fish:.34,shrimp:.27,turtle:.23,dragon:.82};
function bendDelay(species,s) {
  const dragon=species==='dragon';
  const delay=followTime[species]*smooth((s-(dragon?.04:.09))/.85);
  // Start the bend just behind the skull. The additional phase difference
  // tapers through the trunk, so it never delays a stroke at the tail.
  if(dragon)return delay+.064*smooth((s-.075)/.18)*(1-smooth((s-.255)/.41));
  if(species==='fish')return delay+.042*smooth((s-.12)/.24)*(1-smooth((s-.36)/.42));
  return delay;
}

// An ordered enclosing-circle expansion used to change centre and zoom every
// time an animated fin became the farthest vertex. Instead measure a continuous
// heading-aligned envelope. It is independent of the mesh's vertex order and
// the viewing camera. The actual scale comes from a fixed rig calibration.
export function orientedEnvelope(points,heading=0){
  const cs=Math.cos(heading),sn=Math.sin(heading);
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  let minU=Infinity,minV=Infinity,maxU=-Infinity,maxV=-Infinity;
  for(const p of points){
    minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);
    const u=p.x*cs+p.y*sn,v=-p.x*sn+p.y*cs;
    minU=Math.min(minU,u);maxU=Math.max(maxU,u);minV=Math.min(minV,v);maxV=Math.max(maxV,v);
  }
  const u=(minU+maxU)/2,v=(minV+maxV)/2,x=u*cs-v*sn,y=u*sn+v*cs;
  let r2=.0001;
  for(const p of points){const dx=p.x-x,dy=p.y-y;r2=Math.max(r2,dx*dx+dy*dy);}
  return {x,y,r:Math.sqrt(r2),bounds:{minX,minY,maxX,maxY}};
}
function poseGeometry(c){
  if(c.v6Geometry?.pose===c.pose&&c.v6Geometry.time===c.time)return c.v6Geometry;
  const points=[],front=c.v5PlayerDetail?[]:null;
  const rect=(bounds,pivot,m,frontLayer=false)=>{
    if(!bounds)return;
    for(const [x,y] of [[bounds.x,bounds.y],[bounds.x+bounds.w,bounds.y],[bounds.x+bounds.w,bounds.y+bounds.h],[bounds.x,bounds.y+bounds.h]]){
      const dx=x-pivot[0],dy=y-pivot[1];
      const point={x:m.x+m.a*dx+m.c*dy,y:m.y+m.b*dx+m.d*dy};
      points.push(point);if(frontLayer)front.push(point);
    }
  };
  const visit=()=>{
    if(c.species==='turtle'){
      const src=sampleCurve(c.sourceCurve,0),target=sampleCurve(c.targetCurve,0);
      rect(c.bodyBounds,[src.x,src.y],c.rigidTransform(target,Math.atan2(target.ty,target.tx),Math.atan2(src.ty,src.tx)));
    }else if(c.mesh){
      const mapped=c.mapMesh(c.mesh);
      for(const i of c.mesh.activeIndices){
        points.push(mapped[i]);
        if(front&&c.mesh.vertices[i].s<=.5)front.push(mapped[i]);
      }
    }
    for(const l of c.layers){
      const frontLayer=front&&l.anchor?.s<=.5;
      if(l.finMesh){
        const mapped=c.mapMesh(l.finMesh,l);
        for(const i of l.finMesh.activeIndices){
          points.push(mapped[i]);if(frontLayer)front.push(mapped[i]);
        }
      }else rect(l.bounds,l.pivot,c.layerTransform(l),frontLayer);
    }
  };
  visit();
  // The tiny paper edge draws at presentationWidth .012, within the same
  // calibrated envelope and its margin. Avoid remapping all shrimp vertices.
  // Tests may construct a skeleton before attaching the painted layers.
  if(!points.length)for(const [x,y] of c.pose)points.push({x,y});
  return c.v6Geometry={...orientedEnvelope(points,c.heading),front:front?.length?orientedEnvelope(front,c.heading):null,pose:c.pose,time:c.time};
}
function cachePoseMeshes(c){
  const map=c.mapMesh.bind(c),cache=new WeakMap();
  const dragonBody=c.species==='dragon'&&c.mesh;
  // In the dense dragon grid only the painted triangles reach either renderer.
  // Keep their original indices while skipping the transparent texture area.
  const bodyPoints=dragonBody?new Array(dragonBody.vertices.length):null;
  if(dragonBody)for(const i of dragonBody.activeIndices)bodyPoints[i]={x:0,y:0};
  c.mapMesh=function(mesh,layer=null){
    const edge=!!this.shrimpEdgePass,previous=cache.get(mesh);
    if(previous?.pose===this.pose&&previous.time===this.time&&previous.edge===edge)return previous.mapped;
    let mapped;
    if(mesh===dragonBody&&!layer){
      for(const i of mesh.activeIndices){const v=mesh.vertices[i];this.mapPoint(v.s,v.t,bodyPoints[i]);}
      mapped=bodyPoints;
    }else mapped=map(mesh,layer);
    cache.set(mesh,{pose:this.pose,time:this.time,edge,mapped});return mapped;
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
  const sample={};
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
    const k=c.length/source.length;
    let x,y;
    if(v.weight<1){
      const p=sampleSmoothFrame(c.targetCurve,v.s,sample);
      x=p.x+(v.long*p.tx-v.cross*p.ty)*k;y=p.y+(v.long*p.ty+v.cross*p.tx)*k;
    }
    if(v.weight){
      const f=headFrame(),rx=f.x+(f.cs*v.hx-f.sn*v.hy)*k,ry=f.y+(f.sn*v.hx+f.cs*v.hy)*k;
      if(v.weight===1){out.x=rx;out.y=ry;return out;}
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
function articulateTurtle(c,actor) {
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
    const lagged=actor.formBody?.shellHeading??this.angleAt(this.time-.24);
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
    const originalPose=c.buildPose.bind(c);
    c.buildPose=function(){
      const b=actor.formBody;
      if(b?.species==='shrimp'){
        this.shrimpTurnProgress=b.flip;this.shrimpTurnVelocity=b.flipSpeed;
        this.facing=b.facing;this.inclination=b.pitch;
        this.heading=b.facing===1?b.pitch:Math.PI-b.pitch;
      }
      return originalPose();
    };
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
    cachePoseMeshes(c);c.update(0);return;
  }
  c.dragonBend=0;
  c.buildPose=function(){
    // Fit the painted mesh to the exact simulation spine, even on frames
    // skipped by a low-power renderer. Fins and whiskers retain native forces.
    const body=actor.formBody;
    if(body?.species===this.species){
      this.heading=body.heading;
      return body.spine.map(v=>[this.x+v.x*this.length,this.y+v.y*this.length]);
    }
    const p=this.profile,points=[[this.x,this.y]],step=this.length/segments;
    // A straight swim sends only a small travelling wave down the spine.
    // A turn stores the recent yaw and propagates it towards the tail.
    const dragon=this.species==='dragon';
    const amplitude=dragon?.095+.04*this.drive+.24*this.dragonBend:
      p.idle+(p.amplitude-p.idle)*this.drive;
    let preceding=this.heading+Math.PI;
    for(let i=0;i<segments;i++){
      const s=(i+.5)/segments,delay=bendDelay(this.species,s);
      const flex=dragon?smooth((s-.06)/.25):smooth((s-.14)/.86);
      const oscillation=this.species==='dragon'?Math.cos(s*TAU*p.waves-this.wavePhase):
        Math.sin(this.wavePhase-s*TAU*p.waves);
      let angle=this.angleAt(this.time-delay)+Math.PI+amplitude*flex*oscillation;
      if(dragon||this.species==='fish'){
        // Distribute a tight reversal over successive vertebrae. This keeps
        // the neck from folding at one joint while the long tail catches up.
        const maxBend=(dragon?3.4+2*s:4.0+2.4*s)/segments;
        angle=preceding+clamp(turnDelta(preceding,angle),-maxBend,maxBend);
        preceding=angle;
      }
      const last=points[i];
      points.push([last[0]+Math.cos(angle)*step,last[1]+Math.sin(angle)*step]);
    }
    return points;
  };
  if(c.species==='dragon')batchDragonLayers(c);
  if(c.species==='turtle')articulateTurtle(c,actor);
  if(c.species==='fish')skinFish(c);
  cachePoseMeshes(c);
  c.reset(0,0,direction());
  c.update=function(dt){
    const count=Math.max(1,Math.ceil(dt*120)),step=dt/count;
    const target=direction(),dragon=this.species==='dragon';
    const controlled=actor.id==='human'&&(dragon||this.species==='fish');
    const playerRate=controlled?playerYawRate(this.species,turnDelta(this.heading,target),dt):0;
    for(let i=0;step>0&&i<count;i++){
      const previous=this.heading,oldRate=this.angularVelocity;
      const localX=this.x,localY=this.y;
      nativeStep(step); // Preserve V5 fins, legs, wing phase and feeler forces.
      // World position is already advanced by the simulation. The local rig
      // only rotates and waves; it must not accumulate a second translation.
      this.x=localX;this.y=localY;
      const angle=turnDelta(previous,target);
      if(controlled)this.angularVelocity=playerRate;
      else if(dragon)this.angularVelocity=dragonYawRate(angle,oldRate,step);
      else if(this.species==='fish')this.angularVelocity=smoothYawRate(angle,oldRate,step,7,12,39,180);
      else this.angularVelocity=clamp(angle*(-Math.expm1(-5*step))/step,-2.1,2.1);
      this.heading=previous+this.angularVelocity*step;
      if(dragon){
        this.dragonTurnRate=this.angularVelocity;
        const targetBend=Math.min(1,Math.abs(this.angularVelocity)/2.8);
        this.dragonBend+=(targetBend-this.dragonBend)*(1-Math.exp(-step*(targetBend>this.dragonBend?8:3.8)));
      }
      this.targetHeading=target;
      const entry=this.history.at(-1);
      entry.a=this.heading;entry.v=this.angularVelocity;
      if(Math.abs(angle)>.045)this.bentUntil=this.time+followTime[this.species]+.08;
    }
    if(actor.formBody?.species===this.species)this.heading=actor.formBody.heading;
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
        const fit=poseGeometry(c),b=fit.bounds,pad=1.25;
        const x=b.minX-pad,y=b.minY-pad,w=b.maxX-b.minX+pad*2,h=b.maxY-b.minY+pad*2;
        const pixels=460/Math.max(w,h);
        const canvas=document.createElement('canvas');
        canvas.width=Math.ceil(w*pixels);canvas.height=Math.ceil(h*pixels);
        const ctx=canvas.getContext('2d');ctx.setTransform(pixels,0,0,pixels,-x*pixels,-y*pixels);
        c.draw(ctx);
        frames.push({canvas,x:x-c.x,y:y-c.y,w:canvas.width/pixels,h:canvas.height/pixels,radius:fit.r});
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
      const fit=poseGeometry(q.creature),b=q.asset.npcAtlas?.bounds;
      // The atlas is the union of the entire straight-swim cycle, with every
      // painted appendage. Leave an additional margin for articulated turns.
      // A lifetime envelope only expands in the exceptional case that a pose
      // exceeds its calibrated reserve; it never shrinks and pumps back up.
      q.fitRadius=fit.front?fit.front.r*1.07:Math.max(fit.r*1.10,b?Math.hypot(b.w,b.h)*.51:0,
        ...(q.asset.pondGlide||[]).map(frame=>frame.radius*1.10));
      // The player's leading spine carries the rest of the animal. A pivot
      // on the actual spine, rather than the middle of the enclosing disc,
      // keeps the head from orbiting the rim when the player reverses.
      if(q.species==='fish'||q.species==='dragon'){
        if(e.id==='human')q.stableAnchor={s:swimPivotS(q.species)};
        else{
          // NPCs keep their pickup centre at the calibrated atlas origin.
          const c=q.creature,a=fit.front||fit,dx=a.x-c.x,dy=a.y-c.y,cs=Math.cos(c.heading),sn=Math.sin(c.heading);
          q.stableAnchor={x:dx*cs+dy*sn,y:-dx*sn+dy*cs};
        }
      }
      q.circleReady=true;
    }
    return q;
  }
  configure(q,e){
    const r=e.r,c=q.creature,a=q.stableAnchor;
    // Only a change in the simulated radius changes the scale. A naturally
    // curled tail becomes shorter without enlarging the head, fins or body.
    // A calibrated head needs no vertex scan. In particular, an atlas fish
    // should never skin its entire live mesh to draw a precomputed frame.
    const body=e.formBody;
    if(body&&body.species===q.species){
      const pivot=sampleCurve(c.targetCurve,body.pivot);
      q.anchor=c.presentationPoint(pivot);
    }else if(a?.s!==undefined){
      q.anchor=sampleCurve(c.targetCurve,a.s);
    }else if(a){
      const cs=Math.cos(c.heading),sn=Math.sin(c.heading);
      q.anchor={x:c.x+a.x*cs-a.y*sn,y:c.y+a.x*sn+a.y*cs};
    }else{
      const geometry=q.geometry=poseGeometry(c),fit=geometry.front||geometry;
      if(fit.r>q.fitRadius)q.fitRadius=fit.r*1.04;
      q.anchor={x:fit.x,y:fit.y};
    }
    q.scale=body&&body.species===q.species?body.length/c.length:r*.97/q.fitRadius;
    q.coreRadius=q.renderRadius=q.shownRadius=r;
    q.bubble=false;q.x=e.x;q.y=e.y;
  }
  update(dt,arena,camera,viewport){
    if(this.disposed)return;
    dt=clamp(Number(dt)||0,0,.1);this.clock+=dt;this.camera=camera;this.viewport=viewport;
    this.metrics.drawn=this.metrics.animated=this.metrics.culled=0;
    const alive=new Set(arena?.entities||[]);if(arena?.player)alive.add(arena.player);
    for(const [e,q] of this.records){
      if(alive.has(e)&&!e.dead&&LIVING_RIGS[livingSpecies(e)])continue;
      q.creature.dispose();if(q.tile)q.tile.width=q.tile.height=1;
      this.records.delete(e);delete e.livingBody;
    }
    for(const e of alive){
      if(e.dead)continue;
      const q=this.ensure(e);if(!q)continue;
      const margin=this.visualPadding(e)*camera.scale;
      const x=(e.x-camera.x)*camera.scale,y=(e.y-camera.y)*camera.scale;
      q.visible=e.id==='human'||x+margin>=0&&y+margin>=0&&x-margin<viewport.width&&y-margin<viewport.height;
      q.age+=dt;q.renderAge+=dt;
      // V5 base update and V6 override formerly used two separate clocks and
      // synchronised the same rig twice. One pose advance per visible frame
      // keeps steering, body samples and raster on the same animation clock.
      const cadence=this.effectLevel<=3&&e.id!=='human'?1/30:0;
      if(q.visible&&q.age>0&&(q.age>=cadence-1e-5)){
        const c=q.creature,speed=Math.hypot(e.vx||0,e.vy||0);
        const limit=Math.max(1,arena.speed?.(e,false)||100,speed);
        c.setInput((e.vx||0)/limit,(e.vy||0)/limit);
        c.vx=c.vy=0;c.update(Math.min(.1,q.age));q.age=0;
        this.metrics.animated++;
      }else if(!q.visible){
        this.metrics.culled++;
        // Do not skin invisible creatures. Discard stale tiles after two seconds.
        if(q.tile&&this.clock-(q.lastDraw||0)>2){q.tile.width=q.tile.height=1;q.tile=null;q.world=null;}
      }
      if(e.id==='human'&&q.species==='dragon'){
        const k=Math.max(.0001,e.r*.97/q.fitRadius);
        q.creature.vx=(e.vx||0)/k;q.creature.vy=(e.vy||0)/k;
      }
      if(q.visible){this.configure(q,e);this.syncBody(q,e);}
    }
    this.metrics.loaded=this.records.size;
    this.metrics.tiles=[...this.records.values()].filter(q=>q.tile).length;
    this.metrics.atlasBytes=Object.values(this.assets?.byId||{}).reduce((n,a)=>n+(a.npcAtlas?.bytes||0),0);
  }
  visualPadding(e){
    if(e.morphGhost){const f=e.morphGhost;return e.r*Math.max(-f.left,-f.top,f.left+f.width,f.top+f.height);}
    if(e.form?.species==='dragon'||e.species==='dragon')return e.r*4+4;
    if(e.form?.species==='fish'||e.species==='fish')return e.r*1.5+4;
    return e.r*1.08+4;
  }
  raster(q,e,camera,viewport){
    // The collision disc encloses only the dragon's front. Include its entire
    // painted silhouette in the tile, then clip to the visible water.
    const c=q.creature,k=q.scale,pad=12/camera.scale;
    const geometry=poseGeometry(c),bounds=geometry.front||q.stableAnchor?geometry.bounds:null,a=q.anchor;
    const x=Math.max(e.x+(bounds?(bounds.minX-a.x)*k:-e.r)-pad,camera.x-pad);
    const y=Math.max(e.y+(bounds?(bounds.minY-a.y)*k:-e.r)-pad,camera.y-pad);
    const right=Math.min(e.x+(bounds?(bounds.maxX-a.x)*k:e.r)+pad,camera.x+viewport.width/camera.scale+pad);
    const bottom=Math.min(e.y+(bounds?(bounds.maxY-a.y)*k:e.r)+pad,camera.y+viewport.height/camera.scale+pad);
    if(right<=x||bottom<=y)return false;
    const w=right-x,h=bottom-y,span=e.r*2*camera.scale;
    const small=span<395;
    const dragon=q.species==='dragon';
    const cap=dragon?(small?512:viewport.mobile?768:1024):(viewport.mobile?1024:1536);
    const pixelArea=dragon?(small?115000:viewport.mobile?340000:690000):1250000;
    const pixels=Math.min(camera.scale*(this.density??Math.min(globalThis.devicePixelRatio||1,2)),cap/Math.max(w,h),Math.sqrt(pixelArea/(w*h)));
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
    if(small&&glide&&e.id!=='human'&&c.dragonBend<.045&&c.time>=(c.bentUntil||0)){
      const phase=((c.wavePhase/TAU)%1+1)%1,pos=phase*glide.length,index=Math.floor(pos),fraction=pos-index;
      ctx.translate(c.x,c.y);ctx.rotate(c.heading);
      // Blend neighbouring cached phases in an isolated tile at fixed scale.
      // Nearest-frame playback at the dragon's slow wave frequency was jerky.
      const a=glide[index],b=glide[(index+1)%glide.length];
      ctx.globalAlpha=1-fraction;ctx.drawImage(a.canvas,a.x,a.y,a.w,a.h);
      ctx.globalCompositeOperation='lighter';ctx.globalAlpha=fraction;ctx.drawImage(b.canvas,b.x,b.y,b.w,b.h);
    }else c.draw(ctx);
    ctx.restore();
    q.world={x,y,w:q.tile.width/pixels,h:q.tile.height/pixels};
    q.rasterX=e.x;q.rasterY=e.y;q.rasterPose=c.pose;q.renderAge=0;this.metrics.liveRasters++;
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
    // Hysteresis suppresses a visible live/atlas alternation near the threshold.
    const small=span<=(q.atlasSmall?92:68);q.atlasSmall=small;
    if(!small||e.id==='human'||e.controller?.type==='human'||q.creature.time<(q.creature.bentUntil||0))return null;
    // A high-DPI overview can slightly exceed the baked texture density.
    // Accept at most 1.6x enlargement of the original antialiased painting.
    const size=atlas.frames[0].canvas;
    const density=this.density??Math.min(globalThis.devicePixelRatio||1,2);
    if(atlas.bounds.w*pixelScale*density>size.width*1.6||
       atlas.bounds.h*pixelScale*density>size.height*1.6)return null;
    if(q.atlasPhase===undefined){
      let seed=17;for(const ch of String(e.id||'living'))seed=(seed*31+ch.charCodeAt(0))>>>0;
      q.atlasPhase=seed/4294967296;
    }
    // The live rig changes its beat with drive. Continuing that same beat
    // prevents a tail jump when the camera zooms or a turn begins.
    const phase=q.species==='fish'&&Number.isFinite(q.creature.wavePhase)?
      ((q.creature.wavePhase/TAU)%1+1)%1:(this.clock/atlas.seconds+q.atlasPhase)%1;
    const position=phase*atlas.frames.length,index=Math.floor(position);
    return {atlas,index,fraction:position-index,frame:atlas.frames[index],next:atlas.frames[(index+1)%atlas.frames.length]};
  }
  atlasTransform(q,e,sprite){
    const b=sprite.atlas.bounds,c=q.creature;
    const scale=q.scale;
    let x=b.x+b.w/2,y=b.y+b.h/2;
    if(q.stableAnchor&&q.calibration){
      const a=c.mapPoint(q.calibration.anchorS,q.calibration.anchorT),dx=q.anchor.x-a.x,dy=q.anchor.y-a.y;
      x=dx*Math.cos(c.heading)+dy*Math.sin(c.heading);y=-dx*Math.sin(c.heading)+dy*Math.cos(c.heading);
    }
    const mirror=q.species==='shrimp'?c.facing*Math.max(.08,c.presentationWidth):1;
    const theta=q.species==='shrimp'?c.inclination*c.facing:c.heading;
    return {x,y,scale,mirror,theta};
  }
  syncBody(q,e){
    // Native fluid emitters use exactly the same fitted body as the painter.
    // The wake shares the same anatomical pivot as the paint, not a second
    // centre fitted to the moving tail. Physics remains authoritative.
    const c=q.creature,sprite=this.atlasFrame(q,e),pose=sprite?sprite.index+sprite.fraction:c.pose;
    if(q.bodyPose===pose&&q.bodyScale===q.scale&&q.bodyAngle===c.heading)return;
    q.bodyPose=pose;q.bodyScale=q.scale;q.bodyAngle=c.heading;
    const k=q.scale,a=q.anchor;
    let samples,sections,bound=e.r;
    if(sprite){
      const {x,y,scale,mirror,theta}=this.atlasTransform(q,e,sprite),cs=Math.cos(theta),sn=Math.sin(theta);
      if(q.stableAnchor){
        const b=sprite.atlas.bounds;
        bound=Math.hypot(Math.abs(x-b.x-b.w/2)+b.w/2,Math.abs(y-b.y-b.h/2)+b.h/2)*scale;
      }
      const interpolate=(rows,next)=>rows.map((p,i)=>{
        const b=next[i]||p,t=sprite.fraction,dx=(p.x+(b.x-p.x)*t-x)*mirror,dy=p.y+(b.y-p.y)*t-y;
        return {x:(dx*cs-dy*sn)*scale,y:(dx*sn+dy*cs)*scale,w:p.w,r:(p.r+(b.r-p.r)*t)*scale,s:p.s};
      });
      samples=interpolate(sprite.frame.body,sprite.next.body);sections=interpolate(sprite.frame.sections,sprite.next.sections);
    }else{
      const map=p=>{const point=c.mapPoint(p.s,p.t);return{x:(point.x-a.x)*k,y:(point.y-a.y)*k,w:p.w,r:(p.r||0)*c.length/c.sourceCurve.length*k,s:p.s};};
      samples=q.calibration.bodySamples.map(map);sections=q.calibration.bodySections.map(map);
      if(q.stableAnchor){
        const g=poseGeometry(c);
        bound=(g.r+Math.hypot(g.x-a.x,g.y-a.y))*k;
      }
    }
    e.livingBody={species:q.species,coreRadius:e.r,samples,sections,bound,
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
        // At 30 Hz animation cadence the in-between frame only translates
        // the last tile. Re-uploading the identical mesh wastes a GPU pass.
        if(q.tile&&q.rasterPose!==q.creature.pose&&q.renderAge>=1/60-.001)q.renderAge=Math.max(q.renderAge,1/30);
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
