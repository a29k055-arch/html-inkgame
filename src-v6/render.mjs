import {HeadFirstPainter,captureForm,prepareDragonGlide} from './creature-painter.mjs';
import {LIVING_RIGS,preloadLivingCreatures} from '../src-v5/ink/living-painter.js';
import {PondEffects} from '../src-v5/reveal/pond-effects.js';
import {preloadPlants,drawPlant,plantExtent} from './plants.mjs';
import {canEat,magnetReach} from './sim.mjs';
import {createEnemyArt} from './enemy-art.mjs';
import {createGround,createPondInk} from './pond-ink.mjs';
import {defaultQuality,qualityLevel,profile,renderPrecision,renderDensity} from './preferences.mjs';
import {lightInk,simpleAnimals,prepareLightDragon} from './light-ink.mjs';
import {applyBankSqueeze,drawBankChords,drawSpiritEyes,updateBankSqueeze} from './spirit-eyes.mjs';

const TAU=Math.PI*2;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

function drawPlayerRim(c,{x,y,r,form},scale){
  if(!(r>0))return;
  // Keep the brightest part on the physical radius and the wash hairline-thin
  // even when the camera is close enough for the body to fill the screen.
  const half=Math.min(r*.24,clamp(r*scale*.06,1.25,2.8)/scale);
  const inner=r-half,outer=r+half;
  const wash=c.createRadialGradient(x,y,inner,x,y,outer);
  wash.addColorStop(0,'rgba(218,186,121,0)');
  wash.addColorStop(.34,'rgba(227,199,145,.13)');
  wash.addColorStop(.50,'rgba(245,221,166,.52)');
  wash.addColorStop(.67,'rgba(182,147,88,.18)');
  wash.addColorStop(1,'rgba(182,147,88,0)');
  c.save();if(form!=='ink')c.globalAlpha*=.52;
  c.fillStyle=wash;c.fillRect(x-outer,y-outer,outer*2,outer*2);c.restore();
}

function drawPaperEdge(c,cam,w,h,world){
  const left=-cam.x*cam.scale,top=-cam.y*cam.scale;
  const right=left+world.width*cam.scale,bottom=top+world.height*cam.scale;
  const depth=7;
  c.save();
  // Only shade the slim band where the cut paper meets the underlying table.
  for(const [x1,y1,x2,y2,x,y,rw,rh] of [
    [left,0,left-depth,0,left-depth,Math.max(0,top),depth,Math.min(h,bottom)-Math.max(0,top)],
    [right,0,right+depth,0,right,Math.max(0,top),depth,Math.min(h,bottom)-Math.max(0,top)],
    [0,top,0,top-depth,Math.max(0,left),top-depth,Math.min(w,right)-Math.max(0,left),depth],
    [0,bottom,0,bottom+depth,Math.max(0,left),bottom,Math.min(w,right)-Math.max(0,left),depth]
  ]){
    if(rw<=0||rh<=0||x+rw<0||y+rh<0||x>w||y>h)continue;
    const wash=c.createLinearGradient(x1,y1,x2,y2);
    wash.addColorStop(0,'rgba(48,47,37,.23)');wash.addColorStop(.35,'rgba(55,51,41,.10)');
    wash.addColorStop(1,'rgba(65,61,53,0)');c.fillStyle=wash;c.fillRect(x,y,rw,rh);
  }
  c.lineWidth=1;c.strokeStyle='rgba(86,79,62,.47)';c.strokeRect(left,top,right-left,bottom-top);c.restore();
}

class PondPainter extends HeadFirstPainter {
  constructor(assets,enemyArt) {
    super({assets});this.enemyArt=enemyArt;this.pond=null;
  }
  visualPadding(e){return e.type==='spike'||e.type==='hole'?e.r*1.36+6:super.visualPadding(e);}
  draw(c,e,...args){
    if(e.type!=='spike'&&e.type!=='hole')return super.draw(c,e,...args);
    this.enemyArt.draw(c,e,this.pond.time,this.camera.scale*(this.density??Math.min(window.devicePixelRatio||1,2)),canEat(this.pond.player,e),this.detail||2);
  }
}

// Spiralling ink ribbons between the two physical centres. Only enemy
// contacts create a link; a small floating ink flake is an ordinary pickup.
function inkLink(c,receiver,donor,t,z,red,alpha=1,wild=false){
  const dx=donor.x-receiver.x,dy=donor.y-receiver.y,d=Math.hypot(dx,dy);
  if(d*z<1)return;
  // Use a broad, irregular ink current rather than three identical braided
  // coils. A large diameter difference widens the contact gently, not forever.
  const small=Math.max(1,Math.min(receiver.r||10,donor.r||8));
  const large=Math.max(small,receiver.r||10,donor.r||8);
  const width=clamp(small*.13*(1+.16*Math.log(large/small)),1.6/z,5.6/z);
  const amplitude=Math.min(d*.07,Math.max(2/z,width*1.5));
  const nx=-dy/d,ny=dx/d,rgb=wild?'86,90,80':red?'174,62,62':'48,143,177';
  const seam=clamp((receiver.r||small)/((receiver.r||small)+(donor.r||small)),.08,.92);
  const inkWash=c.createLinearGradient(receiver.x,receiver.y,donor.x,donor.y);
  inkWash.addColorStop(0,'rgba('+rgb+',.13)');
  inkWash.addColorStop(seam,'rgba('+rgb+',.76)');
  inkWash.addColorStop(1,'rgba('+rgb+',.17)');
  const at=(u,strand)=>{
    const envelope=Math.sin(Math.PI*u);
    const bend=.54*Math.sin(Math.PI*u+t*2.1);
    const ripple=Math.sin((1.2+strand*.13)*TAU*u+t*3.5+strand*1.6)*(.27+strand*.08);
    const wave=envelope*(bend+ripple+(strand-1)*.30)*amplitude;
    return [receiver.x+dx*u+nx*wave,receiver.y+dy*u+ny*wave];
  };
  c.save();c.globalAlpha*=alpha;c.lineCap='round';c.lineJoin='round';
  for(const strand of [1,0,2]){
    c.beginPath();c.moveTo(receiver.x,receiver.y);
    for(let i=1;i<=18;i++){const [x,y]=at(i/18,strand);c.lineTo(x,y);}
    if(strand===1){c.strokeStyle='rgba('+rgb+',.11)';c.lineWidth=width*2.8;c.stroke();}
    c.strokeStyle=strand===1?inkWash:'rgba('+rgb+',.32)';c.lineWidth=width*(strand===1?1.25:.48);c.stroke();
    if(wild&&receiver.type===donor.type)continue;
    const u=1-((t*1.65+strand*.37)%1),[x,y]=at(u,strand);
    // A short travelling brush tip narrows towards the receiver. Its
    // ends soften as it enters or leaves either ink body.
    const [tailX,tailY]=at(Math.min(1,u+.055),strand);
    const taper=width*.48*Math.sin(Math.PI*u);
    c.beginPath();c.moveTo(tailX,tailY);c.quadraticCurveTo(x+nx*taper,y+ny*taper,x,y);
    c.quadraticCurveTo(x-nx*taper,y-ny*taper,tailX,tailY);
    c.fillStyle=red?'rgba(253,192,165,.86)':'rgba(205,238,225,.88)';c.fill();
  }
  c.restore();
}

function drawProjectiles(c,w,z,art,detail) {
  for(const s of w.shots){
    if(s.type==='bubble'){
      art.drawBubble(c,s,w.time,z,detail);
    }else{
      c.save();c.translate(s.x,s.y);
      c.rotate(s.angle||0);c.fillStyle='rgba(38,42,36,.73)';c.beginPath();
      if(!s.shape||s.shape==='circle')c.arc(0,0,s.r,0,TAU);
      else {
        const sides=s.shape==='triangle'?3:s.shape==='square'?4:5;
        for(let i=0;i<sides;i++){const a=i*TAU/sides-Math.PI/2;c.lineTo(Math.cos(a)*s.r,Math.sin(a)*s.r);}
        c.closePath();
      }
      c.fill();c.restore();
    }
  }
}

// Loose ink uses the two existing opacity classes. Batch visible outlines
// in world coordinates so a magnet gathering hundreds of motes does not
// submit hundreds of per-object canvas transforms and fills.
function drawMotes(c,renderer,foods){
  for(const alpha of [.74,.28]){
    c.beginPath();let count=0;
    for(const d of foods){
      if(d.alpha!==alpha||!renderer.visible(d,d.r))continue;
      count++;
      if(d.shape==='circle'){c.moveTo(d.x+d.r,d.y);c.arc(d.x,d.y,d.r,0,TAU);}
      else{
        const sides=d.shape==='triangle'?3:d.shape==='square'?4:5;
        for(let i=0;i<sides;i++){
          const angle=i*TAU/sides-Math.PI/2+d.rot,x=d.x+Math.cos(angle)*d.r,y=d.y+Math.sin(angle)*d.r;
          if(i===0)c.moveTo(x,y);else c.lineTo(x,y);
        }
        c.closePath();
      }
    }
    if(count){c.fillStyle='rgba(39,35,27,'+alpha+')';c.fill();}
  }
}

// The native fluid is a transparent image and must be composited in the
// same stack as a painted animal. A global fluid overlay would leak through
// the leaves, while a background-only fluid would disappear below blue prey.
function drawPond(renderer,arena,w,npcs,effects,art,settings,transfers){
  const c=renderer.ctx,cam=renderer.camera,z=cam.scale,hero=arena.player;
  const food=[],threats=[],dragons=[];
  for(const e of arena.entities){
    if(e===hero||e.morphGhost||e.dead||!renderer.visible(e,npcs.visualPadding(e)))continue;
    if(e.species==='dragon')dragons.push(e);
    else if(e.pickupArt||canEat(w.player,e))food.push(e);
    else threats.push(e);
  }
  const byRadius=(a,b)=>a.r-b.r;
  const paintCreature=e=>npcs.draw(c,e);
  const showPlants=kind=>{
    for(const item of arena.items){
      if(item.kind===kind&&renderer.visible(item,plantExtent(item))){
        c.save();
        if(kind==='leaf'){
          const gap=Math.hypot(w.player.x-item.x,w.player.y-item.y)-item.r;
          c.globalAlpha*=.42+.58*clamp(gap/Math.max(8,w.player.r*.28),0,1);
        }
        drawPlant(c,item);c.restore();
      }
    }
  };
  const drawHero=()=>{
    if(hero.dead)return;
    // The trail is the actual GPU-fluid field; low settings have no synthetic wake.
    // The V6 shader warps just the head of the wake. The light and fallback
    // renderers have no long wake and can use the same affine pose directly.
    if(renderer.localInkSqueeze)renderer.drawWorldInk(c);
    if(hero.squeeze){c.save();applyBankSqueeze(c,hero);}
    if(!renderer.localInkSqueeze)renderer.drawWorldInk(c);
    if(hero.outgoingPaint)paintCreature(hero.outgoingPaint);
    if(hero.form)npcs.drawPlayer(c,hero);
    else drawSpiritEyes(c,hero,w.time);
    if(settings.showRim){
      c.save();c.globalAlpha*=settings.rimOpacity;
      drawPlayerRim(c,w.player,z);drawBankChords(c,hero,z);c.restore();
    }
    if(hero.squeeze)c.restore();
  };
  c.clearRect(0,0,renderer.viewW,renderer.viewH);c.fillStyle='#e7dfcc';
  c.fillRect(0,0,renderer.viewW,renderer.viewH);
  renderer.beginWorldClip();c.save();c.translate(-cam.x*z,-cam.y*z);c.scale(z,z);
  // The overview's food, enemy and painting layers supply their own LOD.
  // Mipmapping the changing full-map canvases again makes each frame stall.
  if(renderer.ground.bounds?.pixelScale<.46)c.imageSmoothingQuality='low';
  renderer.ground.draw(c,arena);
  drawMotes(c,renderer,arena.foods);
  showPlants('flower');
  for(const e of food.sort(byRadius)){
    paintCreature(e);

  }
  if(settings.aura>=2)effects.drawWorld(c,arena,z);drawProjectiles(c,w,z,art,settings.aura);
  const dragon=hero.form?.species==='dragon';
  if(!dragon)drawHero();
  for(const e of threats.sort(byRadius))paintCreature(e);
  for(const contact of w.contacts.values()){
    const {wildA:a,wildB:b}=contact;
      if(!a||!b||!contact.transferred||a.mass<=0||b.mass<=0)continue;
    if(!renderer.visible(a,a.r)&&!renderer.visible(b,b.r))continue;
    const receiver=a.mass>=b.mass?a:b;
    inkLink(c,receiver,receiver===a?b:a,w.time,z,false,.46,true);
  }

  showPlants('leaf');
  dragons.forEach(paintCreature);
  if(dragon)drawHero();
  for(const e of w.enemies){
    const damageAge=w.time-(e.damageLastAt??e.absorption?.lastAt??-Infinity);
    const sipAge=w.time-(e.sipLastAt??-Infinity);
    if(Math.min(sipAge,damageAge)>=.20||!renderer.visible(e,e.r+12))continue;
    if(sipAge<.20&&sipAge<=damageAge)inkLink(c,w.player,e,w.time,z,false,1-sipAge/.20);
    else if(damageAge<.20)inkLink(c,e,w.player,w.time,z,true,1-damageAge/.20);
  }
  for(const e of transfers){
    const age=w.time-e.time;
    if(age<.32)inkLink(c,w.player,e,w.time,z,false,1-age/.32);
  }
  c.restore();renderer.endWorldClip();
}

function drawFocus(c,focus,cam,w,h,t) {
  if(!focus||!Number.isFinite(focus.x))return;
  const x=(focus.x-cam.x)*cam.scale,y=(focus.y-cam.y)*cam.scale;
  c.save();c.lineWidth=1.5;c.strokeStyle='#987342';
  if(x<=10||x>=w-10||y<=10||y>=h-10){
    const dx=x-w/2,dy=y-h/2,k=Math.min((w*.45)/Math.max(.01,Math.abs(dx)),(h*.38)/Math.max(.01,Math.abs(dy)));
    c.translate(w/2+dx*k,h/2+dy*k);c.rotate(Math.atan2(dy,dx));
    c.fillStyle='rgba(244,232,206,.86)';c.beginPath();c.arc(0,0,11,0,TAU);c.fill();
    c.fillStyle='#83633c';c.beginPath();c.moveTo(6,0);c.lineTo(-4,-4);c.lineTo(-2,0);c.lineTo(-4,4);c.closePath();c.fill();
  }
  c.restore();
}

export function createRenderer(canvas) {
  const enemyArt=createEnemyArt(),effects=new PondEffects();
  let quality=defaultQuality(),resolution=100,showRim=true,rimOpacity=1,fieldQuality=0,ink=null,npcs=null,assets=null,world=null,ground=null;
  let previousTime=-1,hero=null,proxies=new WeakMap(),preparation=null,forceFallback=false;
  let basic,transfers=[],transferCursor=0,fieldResolution=0,frameInterval=1000/60;
  const renderProfile=()=>({...profile(quality),resolution,density:renderDensity(resolution),paint:Math.round(2560*resolution/100),wetContact:quality===5,showRim,rimOpacity});
  const prepare=()=>{
    basic??=Promise.all([preloadPlants(),enemyArt.ready]);
    if(!preparation)preparation=Promise.all([preloadLivingCreatures(),basic,prepareLightDragon(LIVING_RIGS.dragon)])
      .then(async ([loaded])=>{await prepareDragonGlide(loaded);assets=loaded;})
      .catch(e=>{preparation=null;throw e;});
    return quality>=4?Promise.all([preparation,enemyArt.prepareFull()]):preparation;
  };
  function sizeOutput(renderer,settings){
    renderer.frameInterval=frameInterval;
    const resize=renderer.resize.bind(renderer);
    function fitOutput(){
      const d=settings.density;
      const width=Math.round(renderer.viewW*d),height=Math.round(renderer.viewH*d);
      if(canvas.width!==width)canvas.width=width;
      if(canvas.height!==height)canvas.height=height;
      renderer.ctx.setTransform(d,0,0,d,0,0);
    }
    renderer.resize=()=>{resize();fitOutput();};
    // The V5 constructor has already allocated its simulation targets.
    fitOutput();
  }
  function enter(w,url) {
    if(ink){ink.renderer.dispose();ink=null;}
    world=w;previousTime=-1;proxies=new WeakMap();effects.clear();transfers=[];transferCursor=w.events.length;
    hero={id:'human',controller:{type:'human'},effects:{},aim:{x:1,y:0},
      x:w.player.x,y:w.player.y,r:w.player.r,form:null,painted:false};
    const settings=renderProfile();
    ground=createGround(w,url,settings);
    if(settings.fluid&&(quality===3||assets)){
      npcs=assets?new PondPainter(assets,enemyArt):simpleAnimals(enemyArt,settings);
      npcs.quality=settings.fluid;npcs.detail=settings.aura;
      ink=createPondInk(canvas,w,ground,npcs,settings.fluid,forceFallback,quality===3);
      sizeOutput(ink.renderer,settings);
    }else{
      npcs=assets?new PondPainter(assets,enemyArt):simpleAnimals(enemyArt,settings);
      npcs.quality='performance';npcs.detail=settings.aura;
      ink=lightInk(canvas,w,ground,settings);ink.renderer.dispose=()=>npcs.dispose?.();
    }
    npcs.pond=w;npcs.density=settings.density;npcs.effectLevel=quality;fieldQuality=quality;fieldResolution=resolution;
  }
  function syncHero(p) {
    const species=p.form==='ink'?null:p.form;
    const rig=species?(p.activeItem?.rigId||LIVING_RIGS[species]):null;
    if((hero.form?.rigId??null)!==rig){
      const painted=hero.painted&&fieldQuality>=4&&!ink.renderer.light?captureForm(npcs,hero,ink.renderer):null;
      hero.outgoingPaint=painted?{id:'morph',morphGhost:painted,x:hero.x,y:hero.y,r:hero.r,opacity:1}:null;
      hero.morphStarted=painted?world.time:undefined;
    }
    const t=clamp((world.time-(hero.morphStarted??-1))/.52,0,1);
    hero.formOpacity=t*t*(3-2*t);
    if(t>=1)hero.outgoingPaint=null;
    if(hero.outgoingPaint)Object.assign(hero.outgoingPaint,{x:p.x,y:p.y,opacity:1-hero.formOpacity});
    hero.aim.x=Math.cos(p.angle);hero.aim.y=Math.sin(p.angle);
    if(species){
      if(hero.form?.rigId!==rig)hero.form={species,rigId:rig,remaining:p.formTime};
      hero.form.remaining=p.formTime;
    }else hero.form=null;
    Object.assign(hero,{x:p.x,y:p.y,r:p.r,vx:p.vx,vy:p.vy,formBody:p.formBody,dead:world.status==='lost',
      hitFlash:0,pondBuffs:null});
    hero.effects.magnet=species==='shrimp'||species==='dragon';
    hero.effects.manualRush=p.emitting&&species!=='fish'&&species!=='dragon';
    hero.effects.giant=false;hero.effects.water=false;
  }
  function scene(w,view) {
    syncHero(w.player);
    const animals=w.items.concat(w.departingItems).map(item=>{
      let animal=proxies.get(item);
      if(!animal){
        animal={id:item.id,pickupArt:true,species:item.type,rigId:item.rigId||LIVING_RIGS[item.type],aim:{x:Math.cos(item.angle),y:Math.sin(item.angle)}};
        proxies.set(item,animal);
      }
      animal.aim.x=Math.cos(item.angle);animal.aim.y=Math.sin(item.angle);
      Object.assign(animal,{x:item.x,y:item.y,vx:item.vx,vy:item.vy,r:item.r,opacity:item.opacity??1});
      return animal;
    });
    if(hero.outgoingPaint)animals.unshift(hero.outgoingPaint);
    const plants=[];
    for(const l of w.leaves) {
      plants.push({x:l.x,y:l.y,r:l.r,renderSize:l.r*2.1,kind:'leaf',variant:l.variant,flipX:l.flipX});
      for(const f of l.flowers)plants.push({...f,renderSize:f.r*2.45,kind:'flower'});
    }
    for(const f of w.detachedFlowers||[])plants.push({...f,renderSize:f.r*2.45,kind:'flower'});
    const hw=canvas.clientWidth/(2*view.scale)+12,hh=canvas.clientHeight/(2*view.scale)+12;
    const bounds={left:view.x-hw,top:view.y-hh,right:view.x+hw,bottom:view.y+hh,
      pixelScale:view.scale*renderDensity(resolution)};
    ground.bounds=bounds;
    const foods=[];
    for(const d of w.drops){
      if(d.x+d.r<bounds.left||d.x-d.r>bounds.right||d.y+d.r<bounds.top||d.y-d.r>bounds.bottom)continue;
      foods.push({x:d.x,y:d.y,r:d.r,rot:d.angle||0,alpha:d.ready?.74:.28,shape:d.shape||'circle'});
    }
    return {player:hero,entities:[hero,...animals,...w.enemies],items:plants,foods,
      waves:[],speed:()=>w.speed,magnetField:{active:hero.effects.magnet,reach:w.player.r+magnetReach(w.player)}};
  }
  function render(w,view,options={}) {
    if(world!==w||fieldQuality!==quality||fieldResolution!==resolution||(assets&&!(npcs instanceof PondPainter)))enter(w,options.artwork);
    const renderer=ink.renderer;
    if(renderer.viewW!==innerWidth||renderer.viewH!==innerHeight)renderer.resize();
    // The dye lives in the pond. Zooming changes how it is sampled on screen;
    // rebuilding its simulation grid here would erase a still-wet trail.
    const settings=renderProfile();
    renderer.mobile=document.body.dataset.controls?document.body.classList.contains('mobile'):matchMedia('(pointer:coarse)').matches;
    const dt=previousTime<0?1/60:clamp(w.time-previousTime,0,.1);
    previousTime=w.time;
    const arena=scene(w,view);
    updateBankSqueeze(hero,w,dt);
    const cameraMoved=ink.updateView(view);
    const cam=renderer.camera,width=renderer.viewW,height=renderer.viewH,viewport={width,height,mobile:renderer.mobile,camera:cam};
    npcs.update(dt,arena,cam,viewport);
    if(dt>0||cameraMoved)ink.step(dt,hero);
    if(dt>0){
      ground.update(dt,renderer,hero);
      if(settings.aura>=2)effects.update(dt,arena,viewport);
    }
    // One-off pickups and the final enemy mouthful remain visible briefly
    // after the corresponding simulation body disappears.
    for(;transferCursor<w.events.length;transferCursor++){
      const event=w.events[transferCursor];
      if(event.type==='eat'&&['spike','hole'].includes(event.target)&&Number.isFinite(event.x)&&Number.isFinite(event.y))
        transfers.push({x:event.x,y:event.y,r:event.r||6,time:event.time});
    }
    if(transfers.length)transfers=transfers.filter(e=>w.time-e.time<.32).slice(-32);
    drawPond(renderer,arena,w,npcs,effects,enemyArt,settings,transfers);
    hero.painted=true;
    const c=renderer.ctx;
    drawPaperEdge(c,cam,width,height,w);
    if(settings.aura>=2)effects.drawScreen(c,hero,viewport,cam);
    drawFocus(c,options.focus,cam,width,height,w.time);
    const reveal=clamp(options.reveal||0,0,1),im=ground.image;
    if(reveal>0&&im.complete&&im.naturalWidth){
      const alpha=reveal*reveal*(3-2*reveal);
      c.save();c.globalAlpha=alpha;c.fillStyle='#e7dfcc';c.fillRect(0,0,width,height);
      c.drawImage(im,-cam.x*cam.scale,-cam.y*cam.scale,w.width*cam.scale,w.height*cam.scale);c.restore();
    }
    Object.assign(window.bokuMetrics??={},{
      quality,resolution,renderDensity:settings.density,renderPixels:[canvas.width,canvas.height],backend:renderer.light?'Light Canvas':renderer.fallback?'V5 Canvas':'V5 LivingInkFluid',heroPreset:renderer.trail.presetKey,
      pigmentMarks:ground.pigmentCount,inkBudget:renderer.fluid.quality,inkUnderLoad:!!renderer.inkUnderLoad,
      heroTrailMode:renderer.fallback?'none':quality===3?'short-gpu':'gpu-cloud',livingInk:renderer.fluid.livingInkMetrics,
      artwork:im.currentSrc||im.src,living:npcs.metrics,renderedFrames:(window.bokuMetrics?.renderedFrames||0)+1
    });
  }
  function setDisplay(prefs){
    frameInterval=1000/([30,45,60].includes(Number(prefs.fps))?Number(prefs.fps):60);
    if(ink)ink.renderer.frameInterval=frameInterval;
    resolution=renderPrecision(prefs.resolution);showRim=prefs.showRim!==false;rimOpacity=clamp(Number(prefs.rimOpacity??1),0,1);setQuality(prefs.quality);
  }
  function setQuality(value){
    const next=qualityLevel(value);
    if(quality===next)return;
    quality=next;prepare().catch(console.error);
  }
  function onRenderError() {
    if(!ink||ink.renderer.fallback)return;
    forceFallback=true;const old=ink.renderer;old.npcs=null;old.dispose();
    ink=createPondInk(canvas,world,ground,npcs,profile(quality).fluid||'performance',true,quality===3);
    sizeOutput(ink.renderer,renderProfile());
  }
  document.addEventListener('boku:render-error',onRenderError);
  function release(){if(ink)ink.renderer.dispose();ink=null;npcs=null;world=null;ground=null;hero=null;}
  return {render,setQuality,setDisplay,prepare,release,get mapLayer(){return ground?.layer;},dispose(){
    document.removeEventListener('boku:render-error',onRenderError);
    release();
  }};
}
