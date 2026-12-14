import {createRevealRenderer} from '../src-v5/reveal/renderer.js';
import {CometTrail} from '../src-v5/reveal/trail.js';
import {RevealPainter} from '../src-v5/reveal/painter.js';
import {livingShapeEmitters} from '../src-v5/ink/living-fluid.js';
import {createInkDrift} from './ink-drift.mjs';
import {createFoodPainter} from './food-painter.mjs';
import {installPondDisplay} from './fluid-window.mjs';
import {BODY_ALPHA} from './painting-progress.mjs';

// Budgets apply only to the ink texture. Paper, sprites and input retain their
// own resolution and frame cadence.
import {QUALITY as cadenceProfiles} from '../prototypes/ink/src/config.js';
import {QUALITY as solverProfiles} from '../visual-effects/reference-2d00e16/src/config.js';
cadenceProfiles.pondMobile=solverProfiles.pondMobile={...solverProfiles.performance,grid:176,iterations:5,simulationHz:24,renderScale:.84};
for(const key of ['pondMobile','performance','high']){
  const base=solverProfiles[key];
  cadenceProfiles[key+'PondBusy']=solverProfiles[key+'PondBusy']={...base,iterations:Math.max(3,Math.floor(base.iterations*.6)),simulationHz:base.simulationHz*.8};
}
const images=new Map();

function painting(url) {
  if(!images.has(url)) {
    const image=new Image();
    image.decoding='async';
    image.src=url;
    images.set(url,image);
  }
  return images.get(url);
}

// Draw only the pixel footprint actually needed from a large source. Keep
// two source pixels of margin so filtering at neighbouring patch boundaries
// is identical to drawing the full layer and clipping it afterwards.
function cropLayer(c,image,w,h,x,y,xEnd,yEnd){
  const iw=image.naturalWidth||image.width,ih=image.naturalHeight||image.height;
  const sx=Math.max(0,Math.floor(x*iw/w)-2),sy=Math.max(0,Math.floor(y*ih/h)-2);
  const sw=Math.min(iw,Math.ceil(xEnd*iw/w)+2)-sx,sh=Math.min(ih,Math.ceil(yEnd*ih/h)+2)-sy;
  if(sw>0&&sh>0)c.drawImage(image,sx,sy,sw,sh,sx*w/iw,sy*h/ih,sw*w/iw,sh*h/ih);
}

// Keep the actual V5 fluid alpha on the GPU. Each small contact patch cuts
// through the source painting and is deposited on a persistent painted layer.
// No readPixels/getImageData or repeated full-picture compositing is needed.
function createWetContact(world,drift){
  const layer=document.createElement('canvas');
  const scale=Math.min(1,1536/Math.max(world.width,world.height));
  layer.width=Math.ceil(world.width*scale);layer.height=Math.ceil(world.height*scale);
  const pigment=layer.getContext('2d');
  const patch=document.createElement('canvas'),c=patch.getContext('2d'),history=[];
  let previous=null,settled=0;
  function stamp(w,renderer,p,image,painter){
    if(!image.complete||!image.naturalWidth)return;
    // The swimming wake stays visible on the water. It must not stamp the
    // old circular fluid solver into the picture beneath an animal.
    if(p.formBody){previous=null;history.length=0;return;}
    const last=previous;
    const moved=last?Math.hypot(p.x-last.x,p.y-last.y):Infinity;
    const changed=moved>.15||!last||Math.abs(p.r-last.r)>.06||p.form?.species!==last.form||w.player.emitting;
    if(changed)settled=0;else settled+=Math.max(0,w.time-last.time);
    previous={x:p.x,y:p.y,r:p.r,form:p.form?.species,time:w.time,
      frame:p.form?(renderer.inkFrame??renderer.npcs.playerFrame(p)):null};
    if(settled>2.5)return;
    if(last&&moved>Math.max(140,p.r*4,w.speed*(w.time-last.time)*2))history.length=0;
    while(history.length&&w.time-history[0].time>2.2)history.shift();
    history.push(previous);
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
    for(const sample of history){
      // A dragon's painted tail can extend many head diameters. Remember
      // the actual articulated bounds of every recent pose along its wake.
      const reach=sample.r*3+22,frame=sample.frame;
      left=Math.min(left,(frame?.minX??sample.x)-reach);right=Math.max(right,(frame?.maxX??sample.x)+reach);
      top=Math.min(top,(frame?.minY??sample.y)-reach);bottom=Math.max(bottom,(frame?.maxY??sample.y)+reach);
    }
    const i0=Math.max(0,Math.floor(left*scale)),i1=Math.min(layer.width,Math.ceil(right*scale));
    const j0=Math.max(0,Math.floor(top*scale)),j1=Math.min(layer.height,Math.ceil(bottom*scale));
    const cw=i1-i0,ch=j1-j0;
    if(cw<=0||ch<=0)return;
    if(patch.width<cw||patch.height<ch){
      patch.width=Math.max(patch.width,Math.ceil(cw/32)*32);
      patch.height=Math.max(patch.height,Math.ceil(ch/32)*32);
    }
    c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,cw,ch);
    c.save();c.beginPath();c.rect(0,0,cw,ch);c.clip();
    c.setTransform(scale,0,0,scale,-i0,-j0);
    const cam=renderer.inkCamera,sw=renderer.viewW,sh=renderer.viewH;
    renderer.trail.draw(c,'ink',{...cam,width:sw,height:sh},true);
    const x=Math.max(i0/scale,cam.x),y=Math.max(j0/scale,cam.y);
    const xEnd=Math.min(i1/scale,cam.x+sw/cam.scale),yEnd=Math.min(j1/scale,cam.y+sh/cam.scale);
    if(xEnd>x&&yEnd>y){
      const source=renderer.canvas;
      const sx=source.width*cam.scale/sw,sy=source.height*cam.scale/sh;
      c.drawImage(source,(x-cam.x)*sx,(y-cam.y)*sy,(xEnd-x)*sx,(yEnd-y)*sy,x,y,xEnd-x,yEnd-y);
    }
    // The fluid viewport and the local capture patch are finite, while the
    // wet field may still be nonzero at either edge. Fade both sources before
    // deposition; a camera pan must never print the outline of its viewport.
    c.save();c.globalCompositeOperation='destination-in';
    const feather=(a,b,horizontal,width)=>{
      if(b<=a)return;
      const depth=Math.min(.26,width/(b-a));
      const g=horizontal?c.createLinearGradient(a,0,b,0):c.createLinearGradient(0,a,0,b);
      g.addColorStop(0,'transparent');g.addColorStop(depth*.45,'rgba(0,0,0,.27)');
      g.addColorStop(depth,'black');g.addColorStop(1-depth,'black');
      g.addColorStop(1-depth*.45,'rgba(0,0,0,.27)');g.addColorStop(1,'transparent');
      c.fillStyle=g;c.fillRect(i0/scale,j0/scale,cw/scale,ch/scale);
    };
    const soft=Math.max(15/cam.scale,p.r*1.45);
    feather(x,xEnd,true,soft);feather(y,yEnd,false,soft);c.restore();
    drift.draw(c,w.time,false,{left:i0/scale,top:j0/scale,right:i1/scale,bottom:j1/scale});
    c.globalCompositeOperation='source-in';
    cropLayer(c,image,w.width,w.height,i0/scale,j0/scale,i1/scale,j1/scale);
    c.restore();
    pigment.globalAlpha=.54;
    pigment.drawImage(patch,0,0,cw,ch,i0,j0,cw,ch);
    if(painter){
      const d=painter.layer.getContext('2d');
      const fx=painter.layer.width/(w.width*scale),fy=painter.layer.height/(w.height*scale);
      d.save();d.globalAlpha=.54;d.drawImage(patch,0,0,cw,ch,i0*fx,j0*fy,cw*fx,ch*fy);d.restore();
    }
  }
  return {layer,stamp};
}

// Only rebuild the changed portion of the shared world mask. Wet pigment
// finer than a coverage cell remains visible at the original painting resolution.
class WetPaintingRenderer extends RevealPainter {
  constructor(image,run,detail){
    super(image,run);this.detail=detail;
  }
  // Small reusable tiles keep the high-resolution edge independent of the
  // size of the map. Canvas interpolation softens a wet edge when zoomed.
  drawEdges(c,mask,bounds,dx,dy){
    const tile=48,size=tile*4;
    if(!this.edges){
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      this.edges={canvas,ctx:canvas.getContext('2d'),pixels:new ImageData(size,size)};
    }
    const {canvas,ctx,pixels}=this.edges;
    c.imageSmoothingEnabled=true;
    for(let row=bounds.top;row<=bounds.bottom;row+=tile){
      for(let col=bounds.left;col<=bounds.right;col+=tile){
        const rows=Math.min(tile,bounds.bottom-row+1),cols=Math.min(tile,bounds.right-col+1);
        let touched=false;
        for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
          const k=(row+y)*mask.cols+col+x,samples=mask.bodyEdges.get(k)?.values;
          if(samples)touched=true;
          for(let j=0;j<16;j++){
            const dest=((y*4+(j>>2))*size+x*4+(j&3))*4+3;
            pixels.data[dest]=samples?Math.round(samples[j]*BODY_ALPHA):0;
          }
        }
        if(!touched)continue;
        ctx.putImageData(pixels,0,0,0,0,cols*4,rows*4);
        c.drawImage(canvas,0,0,cols*4,rows*4,col*4*dx,row*4*dy,cols*4*dx,rows*4*dy);
      }
    }
  }
  update(){
    const mask=this.run.mask;
    if(this.last===mask.version)return;
    const full={left:0,top:0,right:mask.cols,bottom:mask.rows};
    const rectangles=this.last<0?[full]:(mask.dirtyRects?.length?mask.dirtyRects:[mask.dirty??full]);
    mask.dirty=null;mask.dirtyRects=[];this.last=mask.version;
    const data=this.pixels.data,fog=this.run.config.fogImageOpacity;
    const w=this.layer.width,h=this.layer.height,c=this.layer.getContext('2d');
    const dx=w/(4*mask.cols),dy=h/(4*mask.rows);
    for(const {left,top,right,bottom} of rectangles){
      // Keep fine body contacts in the same persistent world alpha as the
      // progress meter. Batch all edge samples in tiles, not a second
      // full-resolution texture or one canvas operation per body section.
      let contour;
      for(let row=top;row<bottom;row++){
        for(let col=left;col<right;col++){
          const k=row*mask.cols+col;
          let alpha=mask.cells[k];
          const edge=mask.bodyEdges?.get(k);
          if(edge){
            // Reconstruct only the old wash below these partial contacts.
            alpha=Math.max(0,(4080*alpha-BODY_ALPHA*edge.sum)/(4080-edge.sum));
            contour??={left:col,top:row,right:col,bottom:row};
            contour.left=Math.min(contour.left,col);contour.right=Math.max(contour.right,col);
            contour.bottom=row;
          }
          data[k*4]=data[k*4+1]=data[k*4+2]=255;
          data[k*4+3]=Math.round((fog+(1-fog)*alpha)*255);
        }
      }
      this.maskCanvas.getContext('2d').putImageData(this.pixels,0,0,left,top,right-left,bottom-top);
      const x=Math.floor(left*w/mask.cols),y=Math.floor(top*h/mask.rows);
      const xEnd=Math.ceil(right*w/mask.cols),yEnd=Math.ceil(bottom*h/mask.rows);
      c.save();c.beginPath();c.rect(x,y,xEnd-x,yEnd-y);c.clip();
      c.clearRect(x,y,xEnd-x,yEnd-y);cropLayer(c,this.maskCanvas,w,h,x,y,xEnd,yEnd);
      if(contour)this.drawEdges(c,mask,contour,dx,dy);
      c.globalCompositeOperation='source-in';cropLayer(c,this.image,w,h,x,y,xEnd,yEnd);
      c.globalCompositeOperation='source-over';
      if(this.detail.width&&this.detail.height)cropLayer(c,this.detail,w,h,x,y,xEnd,yEnd);
      c.restore();
    }
  }
}

export function createGround(world,url,profile={paint:2560,trail:2}) {
  const mask=world.painting,config=mask.config,run={world,config,mask};
  const image=painting(url);
  const drift=profile.trail?createInkDrift(profile.trail===1):null;
  const drawFood=createFoodPainter(world.foodField);
  const contact=profile.wetContact===true?createWetContact(world,drift):{layer:{width:0,height:0},stamp(){}};
  let painter,clock=0;
  return {image,get pigmentCount(){return drift?.count??0;},get layer(){return painter?.layer;},draw(ctx) {
    if(image.complete && image.naturalWidth) {
      if(!painter){painter=new WetPaintingRenderer(image,run,contact.layer);const ratio=Math.min(1,profile.paint/Math.max(painter.layer.width,painter.layer.height));painter.layer.width=Math.max(1,Math.round(painter.layer.width*ratio));painter.layer.height=Math.max(1,Math.round(painter.layer.height*ratio));}
      painter.update();
      // Camera bounds describe the visible paper, including a small overhang.
      // Crop before submitting the bitmap rather than scaling the whole map.
      const b=this.bounds;
      if(b){
        const left=Math.max(0,b.left),top=Math.max(0,b.top),right=Math.min(world.width,b.right),bottom=Math.min(world.height,b.bottom);
        if(right>left&&bottom>top){
          ctx.fillStyle='#eee5d1';ctx.fillRect(left,top,right-left,bottom-top);
          cropLayer(ctx,painter.layer,world.width,world.height,left,top,right,bottom);
        }
      }else{
        ctx.fillStyle='#eee5d1';ctx.fillRect(0,0,world.width,world.height);
        ctx.drawImage(painter.layer,0,0,world.width,world.height);
      }
      painter.drawBlooms(ctx);
    }else{
      ctx.fillStyle='#eee5d1';ctx.fillRect(0,0,world.width,world.height);
    }
    drift?.draw(ctx,world.time,true,this.bounds);
    drawFood(ctx,this.bounds);
  },update(dt,renderer,player) {
    drift?.update(world,dt,renderer.inkUnderLoad);
    clock+=dt;
    if(clock>=1/config.renderHz){
      contact.stamp(world,renderer,player,image,painter);
      clock=0;
    }
  }};
}

export function createPondInk(canvas,world,ground,npcs,quality,forceFallback=false,shortWake=false) {
  const normalBudget=shortWake?'pondMobile':quality;
  const renderer=createRevealRenderer(canvas,normalBudget,{world,ground,npcPainter:npcs,TrailClass:CometTrail,
    collisionOutline:{enabled:false}},forceFallback);
  // The pool camera only projects the finished wet field. Its independent
  // solver window follows the swimmer in world units, even while looking
  // elsewhere on the minimap or zooming all the way into a single drop.
  let solver=null;
  // Only V6 changes the presentation program; the archived fluid remains
  // untouched. The normal solver cadence is independent of presentation.
  let feathered=false;
  if(!renderer.fallback)try{installPondDisplay(renderer.fluid,shortWake);feathered=true;}
  catch(error){console.warn('V6 feathered display unavailable',error); }
  renderer.localInkSqueeze=feathered;
  const safeInk=document.createElement('canvas'),safeContext=safeInk.getContext('2d');
  const prepareSolver=p=>{
    const width=renderer.viewW,height=renderer.viewH,shortSide=Math.min(width,height);
    const frame=renderer.inkFrame=p.form?.species==='dragon'?npcs.playerFrame?.(p):null;
    // Keep all articulated dragon emitters, including a tail longer than a
    // viewport, inside the simulation regardless of its swimming direction.
    const vx=p.vx||0,vy=p.vy||0;
    const fullBody=frame?shortSide*Math.max((frame.maxX-frame.minX)/width,(frame.maxY-frame.minY)/height):0;
    // Keep old wet pigment behind the moving body rather than cutting it at
    // half the frame. Size follows the physical swimmer, never camera zoom.
    const span=Math.max(920,p.r*15,fullBody*1.42+p.r*4);
    const bias=Math.min(.44,span*.13/Math.max(1,Math.hypot(vx,vy)));
    const cx=(frame?(frame.minX+frame.maxX)/2:p.x)-vx*bias;
    const cy=(frame?(frame.minY+frame.maxY)/2:p.y)-vy*bias;
    if(solver&&Math.abs(span-solver.span)<solver.span*.06
        &&solver.w===width&&solver.h===height
        &&Math.abs(cx-solver.cx)<span*.075&&Math.abs(cy-solver.cy)<span*.075)return;
    // Lock small size changes until genuinely necessary; reproject a pure
    // translation at exact lattice-cell intervals to avoid repeated blur.
    const fixedSpan=solver&&Math.abs(span-solver.span)<solver.span*.06?solver.span:span;
    const scale=shortSide/fixedSpan;
    const next={x:cx-width/(2*scale),y:cy-height/(2*scale),scale,cx,cy,span,w:width,h:height};
    next.span=fixedSpan;
    if(solver&&solver.w===next.w&&solver.h===next.h){
      const gx=renderer.fluid.w,gy=renderer.fluid.h;
      if(solver.scale===next.scale&&gx>0&&gy>0){
        const dx=width/(scale*gx),dy=height/(scale*gy);
        next.x=solver.x+Math.round((next.x-solver.x)/dx)*dx;
        next.y=solver.y+Math.round((next.y-solver.y)/dy)*dy;
      }
      const ratio=solver.scale/next.scale;
      renderer.fluid.reproject(ratio,[(next.x-solver.x)*solver.scale/next.w,
        1-ratio-(next.y-solver.y)*solver.scale/next.h]);
    }
    renderer.inkCamera=solver=next;
  };
  renderer.drawWorldInk=c=>{
    if(!solver)return;
    let source=renderer.canvas;
    const width=renderer.viewW/solver.scale,height=renderer.viewH/solver.scale;
    const cam=renderer.camera,viewRight=cam.x+renderer.viewW/cam.scale,viewBottom=cam.y+renderer.viewH/cam.scale;
    const left=Math.max(solver.x,cam.x),top=Math.max(solver.y,cam.y),right=Math.min(solver.x+width,viewRight),bottom=Math.min(solver.y+height,viewBottom);
    if(right<=left||bottom<=top)return;
    if(!renderer.fallback&&!feathered){
      // Rare shader-creation failure: retain native fluid and soften its
      // boundaries on an isolated surface; never mask the paper layer.
      if(safeInk.width!==source.width||safeInk.height!==source.height){
        safeInk.width=source.width;safeInk.height=source.height;
      }
      const w=safeInk.width,h=safeInk.height,soft=Math.min(w,h)*.14;
      safeContext.clearRect(0,0,w,h);
      safeContext.drawImage(source,0,0,w,h);
      safeContext.globalCompositeOperation='destination-in';
      for(const horizontal of [true,false]){
        const span=horizontal?w:h,depth=Math.min(.4,soft/span);
        const g=horizontal?safeContext.createLinearGradient(0,0,w,0):safeContext.createLinearGradient(0,0,0,h);
        g.addColorStop(0,'transparent');g.addColorStop(depth,'black');g.addColorStop(1-depth,'black');g.addColorStop(1,'transparent');
        safeContext.fillStyle=g;safeContext.fillRect(0,0,w,h);
      }
      safeContext.globalCompositeOperation='source-over';source=safeInk;
    }
    c.save();c.translate(solver.x,solver.y);
    if(!renderer.fallback&&!feathered&&!shortWake)c.globalAlpha*=.78;
    cropLayer(c,source,width,height,left-solver.x,top-solver.y,right-solver.x,bottom-solver.y);
    c.restore();
  };
  renderer.motionSpeedLimit=()=>world.speed;
  // The original V5 shader controls opacity, vorticity, relative motion and
  // size adaptation. Paid ink uses the same solver with longer dye retention.
  const fluid=renderer.fluid;
  let previousRender=0,slowTime=0,healthyTime=0;
  let lastJet=-Infinity,previousShrimp=[],jetMix=0,frameProfile;
  if(!renderer.fallback){
    // V5's restored material paints the ink ball from the evolving density
    // field. The collision cue is drawn separately, after the fluid.
    const inherited=fluid.motionProfile.bind(fluid);
    fluid.motionProfile=()=>{
      if(frameProfile)return frameProfile;
      const profile=inherited();
      // A released stick stops the source, not the evaporation clock of dye
      // already on the water. V5 raised both decay and containment at rest.
      frameProfile=shortWake?{...profile,decay:Math.max(profile.decay??.16,1.8),tailFade:.85,wakeRetention:.26}
        :{...profile,decay:Math.min(profile.decay??.16,.42)*(1-.15*jetMix),
          tailFade:Math.min(profile.tailFade??0,.31),wakeRetention:1};
      return frameProfile;
    };
  }
  const nativeTrail=renderer.trail.preset;
  if(renderer.fallback){
    const draw=renderer.trail.draw.bind(renderer.trail);
    renderer.trail.draw=(c,mode,view,contact=false)=>{
      if(contact)return draw(c,mode,view,true);
      const material=renderer.trail.preset;
      renderer.trail.preset={...material,opacity:material.opacity*.65};
      try{return draw(c,mode,view);}finally{renderer.trail.preset=material;}
    };
  }
  function adaptBudget(){
    const now=performance.now(),elapsed=previousRender?now-previousRender:0;
    previousRender=now;
    if(elapsed<=0||elapsed>1000||document.hidden){slowTime=healthyTime=0;return;}
    // A deliberate 30 fps cap is healthy. Hysteresis avoids switching on a
    // single expensive frame. Both budgets share textures and shader programs.
    const frameInterval=renderer.frameInterval??1000/60;
    const late=shortWake?frameInterval*1.50:43;
    const healthy=shortWake?frameInterval*1.24:38;
    slowTime=Math.max(0,slowTime+(elapsed>late?elapsed:-elapsed*.6));
    healthyTime=elapsed<healthy?healthyTime+elapsed:0;
    if(slowTime>=(shortWake?600:900)){renderer.inkUnderLoad=true;slowTime=0;}
    if(healthyTime>=3200){renderer.inkUnderLoad=false;healthyTime=0;}
    fluid.quality=renderer.inkUnderLoad?normalBudget+'PondBusy':normalBudget;
  }
  function advanceInk(dt,p){
    fluid.bankSqueeze=p.squeeze;
    if(!renderer.fallback)adaptBudget();
    const released=world.player.emitting && p.form?.species!=='fish' && p.form?.species!=='dragon';
    jetMix+=(Number(released)-jetMix)*(1-Math.exp(-dt*(released?10:2)));
    frameProfile=null;
    if(renderer.fallback){
      renderer.trail.preset={...nativeTrail,opacity:0};
    }
    renderer.step(dt,p);
    if(renderer.fallback)return;
    // V5's shrimp lives in a glass bubble. V6 also wets the painted animal
    // inside that bubble. Use the measured, deformed rig sections, not the disk.
    if(p.form?.species==='shrimp' && dt>0) {
      const record=npcs.records?.get(p),pose=npcs.playerPose?.(p),cam=fluid.livingCamera;
      if(record && pose && cam) {
        const {creature,calibration,anchor,scale}=record;
        const sections=calibration.bodySections.map(s=>{
          const q=creature.mapPoint(s.s,s.t);
          return {x:(q.x-anchor.x)*scale,y:(q.y-anchor.y)*scale,r:s.r*creature.length/creature.sourceCurve.length*scale,s:s.s};
        });
        const anchors=livingShapeEmitters({species:'fish',sections},p,pose,'fish',p.r);
        const activity=Math.min(1,Math.hypot(p.vx,p.vy)/30);
        fluid.feedLivingShape(anchors,{camera:cam,velocity:{x:p.vx,y:p.vy},dt,activity,previous:previousShrimp});
        previousShrimp=anchors;
        fluid.livingInkMetrics={form:'shrimp',emitters:activity?anchors.length:0,wholeBody:true};
      }
    }else previousShrimp=[];
    if(released&&dt>0&&world.time-lastJet>.043){
      // This is visual pigment only. The simulation has already paid its mass.
      lastJet=world.time;
      const a=world.player.angle,cam=renderer.camera,s=cam.scale,dx=Math.cos(a),dy=Math.sin(a);
      fluid.inject({living:!!p.form,x:(p.x-dx*p.r*.83-cam.x)*s/renderer.viewW,
        y:(p.y-dy*p.r*.83-cam.y)*s/renderer.viewH,vx:-dx*33,vy:-dy*33,
        radius:Math.max(.001,p.r*s/renderer.viewH*.50),intensity:.86});
    }
  }
  return {renderer,reset(next,nextGround) {
    world=next;renderer.world=next;renderer.ground=nextGround;
    previousRender=slowTime=healthyTime=0;renderer.inkUnderLoad=false;
    renderer.cameraReady=false;renderer.clock=0;renderer.relativeSpeed=0;
    renderer.clearTrails();fluid.clear();renderer.body.reset();lastJet=-Infinity;previousShrimp=[];jetMix=0;frameProfile=null;solver=null;
  },updateView(view) {
    const x=view.x-renderer.viewW/(2*view.scale),y=view.y-renderer.viewH/(2*view.scale);
    const cam=renderer.camera;
    if(renderer.cameraReady&&cam.x===x&&cam.y===y&&cam.scale===view.scale)return false;
    Object.assign(cam,{x,y,scale:view.scale});renderer.cameraReady=true;return true;
  },step(dt,p){
    prepareSolver(p);
    if(dt<=0)return;
    // Every visible frame refreshes the body and its predictive draw, even
    // far away or nearly stopped. GameRenderer still runs pressure/advection
    // on its own cadence; skipping its whole step made the circle and wet
    // body advance at different times.
    const view=renderer.camera;
    renderer.camera=solver;
    try{advanceInk(dt,p);}finally{renderer.camera=view;}
  }};
}
