// Deterministic pond physics. All positions and radii use painting coordinates.
import {resolveLivingRig} from '../src-v5/game/living-rigs.js';
import {START_MASS,openingSpan} from './levels-scale.mjs';
import {rivalIntent,patrolIntent,checkPursuit,wildlifeHeading} from './rival-ai.mjs';
import {directedTurn,swimYawRate} from './dragon-turn.mjs';
import {createFoodField,visibleFood,removeFood,regrowFood,MAX_FIELD_RADIUS,looseFoodRadius} from './food-field.mjs';
import {createPaintingProgress,updatePaintingProgress} from './painting-progress.mjs';
import {updateFormBody} from './form-body.mjs';

const TICK = 1 / 60;
const DRAGON_RESCUE_START = 4 * 60;
const EPSILON = 1e-8;
const TAU = Math.PI * 2;
export const radius = mass => 2 * Math.sqrt(Math.max(0, mass));
// The dragon keeps the head and body size of the original 1,750-ink form.
export const DRAGON_RADIUS = radius(1750) * 1.16;
export const playerRadius = (mass,form) => form==='dragon'?DRAGON_RADIUS:radius(mass)*(form==='fish'?.85:1);
export const FORM_SECONDS=Object.freeze({fish:7,shrimp:7,turtle:7,dragon:10});
export const ITEM_LOCK_SECONDS=2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const touching = (a, b, tolerance = 0) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= (a.r + b.r + tolerance) ** 2;
const shielded = p => p.form === 'turtle' || p.form === 'dragon';
const bubbles = p => p.form === 'fish' || p.form === 'dragon';
const flakeShapes=['circle','triangle','square','pentagon'];
const jetRadius=5.3;
// Opaque contours of plants/leaf_01..03, around the drawPlant anchors.
// Sample every 7.5° clockwise from east, in units of each painted radius.
// The third pad is strongly foreshortened below the centre.
const lotusEdges=[
  [.87,.97,1,.99,.93,.89,.76,.77,.73,.80,.85,.83,.89,.89,.91,.86,.87,.95,1,.97,.98,.95,.74,.97,.99,.99,.89,.96,.95,.89,.79,.89,.90,.93,.93,.87,.90,.87,.85,.85,.78,.71,.86,.93,.97,.92,.98,.99],
  [.99,.87,.82,.91,.92,.91,.82,.80,.84,.89,.87,.83,.82,.88,.90,.91,.86,.89,.94,.88,.95,.95,1,.95,.92,1,.99,.94,.83,.82,.88,.84,.90,.94,.88,.85,.79,.90,.91,.85,.89,.90,.85,.74,.85,.94,.90,.99],
  [.98,.97,.68,.56,.51,.51,.52,.53,.54,.55,.54,.53,.54,.59,.64,.77,.85,.88,.92,.87,1.03,1,.90,.98,.92,.88,.88,.82,.68,.58,.67,.68,.69,.69,.62,.68,.73,.72,.77,.77,.72,.71,.87,.89,.95,.97,.97,.73]
];
export const isMajorEnemy = enemy => Boolean(enemy.cornerBoss || enemy.major);
export const canEat = (player, enemy) => player.mass > enemy.mass && enemy.mass > EPSILON;

function random(w) {
  w.rng = (Math.imul(1664525, w.rng) + 1013904223) >>> 0;
  return w.rng / 4294967296;
}
function emissionRoll(w){
  w.emissionRng=(Math.imul(1664525,w.emissionRng)+1013904223)>>>0;
  return w.emissionRng/4294967296;
}
function event(w, type, details = {}) {
  w.events.push({ seq: ++w.sequence, time: w.time, type, ...details });
}
function cue(w, type, details, key, interval = .42) {
  if ((w.cueTimes.get(key) ?? -Infinity) + interval <= w.time) {
    w.cueTimes.set(key, w.time);
    event(w, type, details);
  }
}
function body(w, def, prefix) {
  return { x: 0, y: 0, vx: 0, vy: 0, angle: 0, ...def, id: def.id ?? prefix + (++w.idCounter) };
}
// The ink spreads into the junction of two banks. A 0.68-radius inset lets
// the player's circle cover the very tip of the corner (0.68 * sqrt(2) < 1).
// Straight banks allow the ink rim to press in by 10% of its radius.
function bankInset(r,adjacentDistance,form){
  const straight=form&&form!=='ink'?1:.90;
  return r*(.68+(straight-.68)*clamp(adjacentDistance/r-1,0,1));
}
export function constrainPlayerPoint(w,x,y,out={}) {
  const r=Math.max(EPSILON,w.player.r);
  const marginX=Math.min(w.width/2,bankInset(r,Math.min(y,w.height-y),w.player.form));
  const marginY=Math.min(w.height/2,bankInset(r,Math.min(x,w.width-x),w.player.form));
  out.x=clamp(x,marginX,w.width-marginX);
  out.y=clamp(y,marginY,w.height-marginY);
  return out;
}
function bounded(w, entity, bounce = false) {
  if(entity===w.player){
    const {x,y}=entity;
    constrainPlayerPoint(w,x,y,entity);
    // Cancel only the velocity into a wall. Tangential and outward movement
    // remain free, including the first frame of steering away.
    if((x-entity.x)*entity.vx>0)entity.vx=0;
    if((y-entity.y)*entity.vy>0)entity.vy=0;
    return;
  }
  const {r} = entity;
  const x = clamp(entity.x, r, w.width-r), y = clamp(entity.y, r, w.height-r);
  if (bounce) {
    if (x !== entity.x && (entity.x-x)*entity.vx > 0) entity.vx *= -.72;
    if (y !== entity.y && (entity.y-y)*entity.vy > 0) entity.vy *= -.72;
  }
  entity.x = x; entity.y = y;
}
function syncPlayer(p) {
  p.r = playerRadius(p.mass,p.form);
}
export function spawnEnemy(w, def) {
  const e = body(w, def, 'enemy');
  e.mass = Math.max(EPSILON, def.mass ?? 50);
  e.r = radius(e.mass);
  e.type = def.type ?? 'spike';
  if(e.homeRadius){e.homeX=e.x;e.homeY=e.y;}
  e.kickX = 0; e.kickY = 0;
  w.enemies.push(e);
  if(isMajorEnemy(e))w.majorRemaining++;
  return e;
}
function animalRadius(w,type,base){
  const limit=Math.min(w.width,w.height)*(type==='dragon'?(w.tutorial?.20:.16):.08);
  return Math.min(limit,base*(w.pondScale??1));
}
function turtleBaseRadius(w,fallback){
  if(w.tutorial||!w.leaves.length)return fallback;
  // Match a normal painted pad, not the largest fixed sanctuary. The painter
  // fits the rig into its circle, so allow some margin for its narrow shell.
  const ordinary=w.leaves.filter(l=>l.baseRadius<220);
  const sizes=(ordinary.length?ordinary:w.leaves).map(l=>l.baseRadius).sort((a,b)=>a-b);
  // At the normal opening follow distance the shortest viewport spans this
  // many world units. Oversized trial pads must not create a screen-wide rig.
  const cap=openingSpan(w.startRadius??w.player.r)*.49;
  return Math.min(cap,Math.max(fallback,sizes[Math.floor((sizes.length-1)/2)]*1.28));
}
function wildDragonRadius(w){return animalRadius(w,'dragon',DRAGON_RADIUS*2.5);}
function dragonPresent(w){
  return w.player.form==='dragon'||w.player.inventory.some(item=>item.type==='dragon')||
    w.items.some(item=>item.type==='dragon');
}
export function spawnItem(w, def) {
  if(def.type==='dragon'&&dragonPresent(w))return null;
  const item = body(w, def, 'item');
  item.baseRadius=def.type==='dragon'?DRAGON_RADIUS*2.5:
    def.type==='turtle'?turtleBaseRadius(w,def.r??17):(def.r??17);
  item.r=animalRadius(w,item.type,item.baseRadius);
  item.angle = def.angle ?? Math.atan2(item.vy,item.vx);
  const ordinal=w.rigCounts.get(item.type) ?? 0;
  if(!w.tutorial && w.leaves.length && (item.type==='fish'||item.type==='shrimp')){
    const variation=((Math.imul(w.rigSeed+1,31)+Math.imul(ordinal+1,17))>>>0)%11/10;
    const ratio=item.type==='fish'?.79+.19*variation:.72+.19*variation;
    item.baseRadius=turtleBaseRadius(w,def.r??17)*ratio;
    item.r=animalRadius(w,item.type,item.baseRadius);
  }
  item.rigId=def.rigId ?? resolveLivingRig(item.type,undefined,w.tutorial?0:w.rigSeed+ordinal);
  w.rigCounts.set(item.type,ordinal+1);
  const turtle=item.type==='turtle';
  const patrol=turtle ? !w.tutorial : (item.type==='fish'||item.type==='shrimp')&&
    (!w.tutorial||String(item.id).startsWith('lesson-'));
  if(patrol){
    const phase=((w.rigSeed%997)*.017+ordinal*2.40+(item.vx<0?Math.PI:0)+(turtle?1.6:0))%TAU;
    const range=def.swimRange??(w.tutorial?21:item.type==='fish'?64:turtle?49:33);
    item.swim={phase,range,originX:item.x,originY:item.y,start:phase,age:0};
    if(!w.tutorial&&!item.crossing&&def.angle===undefined){
      // Start tangent to the actual patrol rather than snapping from an
      // arbitrary east-facing pose on the first simulation tick.
      const dx=Math.cos(phase);
      item.angle=Math.atan2(item.type==='shrimp'?.18*dx:-.42*Math.sin(phase),dx);
    }
  }
  w.items.push(item);
  return item;
}
export function spawnDrop(w, def) {
  const d = body(w, def, 'drop');
  d.mass = def.mass ?? 2;
  d.r = def.r ?? looseFoodRadius(d.mass);
  d.shape=def.shape ?? flakeShapes[Math.floor(emissionRoll(w)*flakeShapes.length)];
  d.angle=def.angle ?? emissionRoll(w)*TAU;
  d.readyAt = w.time + (def.delay ?? (def.ready === false ? .45 : 0));
  d.ready = w.time >= d.readyAt;
  w.drops.push(d);
  return d;
}
function flowerSites(w,leaf,layoutRadius) {
  // Preserve the flower-to-pad ratio on the large trial sanctuaries too.
  const r=layoutRadius*.425;
  const lotusEdge=lotusEdges[leaf.variant%lotusEdges.length];
  const petalRadius=r*1.225;
  const centre=leaf.angle+(w.rigSeed%113)*.037+leaf.x*.013+leaf.y*.017;
  const arc=2*Math.asin(petalRadius/(layoutRadius+petalRadius));
  const contour=(dx,dy)=>{
    const angle=Math.atan2(dy,leaf.flipX?-dx:dx);
    const sector=((angle/TAU%1+1)%1)*lotusEdge.length,index=Math.floor(sector);
    return lotusEdge[index]+(lotusEdge[(index+1)%lotusEdge.length]-lotusEdge[index])*(sector-index);
  };
  // All art retains its original top/bottom perspective. The two stems can
  // point left or right by mirroring horizontally, never by image rotation.
  const stems=[{variant:1,dx:-119,dy:286,d:440},{variant:3,dx:-246,dy:-132,d:290}];
  let best=[],bestScore=-1;
  for(let i=0;i<144;i++){
    const step=i%72;
    const base=centre+(step%2?1:-1)*Math.ceil(step/2)*TAU/72;
    const sites=[];
    for(const offset of i<72?[0,arc*1.16,-arc*1.36]:[0,arc*1.36,-arc*1.36]){
      const angle=base+offset,cs=Math.cos(angle),sn=Math.sin(angle);
      const edge=contour(cs,sn);
      const choices=[];
      // Stemless overhead flowers are suitable for every direction.
      choices.push({variant:(leaf.variant+sites.length)%2?2:0,flipX:(w.rigSeed+sites.length)%2===0,
        reach:Math.max(layoutRadius+.5,layoutRadius*Math.min(1,1.05*edge)+petalRadius*.91)});
      for(const stem of stems)for(const flipX of [false,true]){
        const dx=stem.dx*(flipX?-1:1)*r*2.45/stem.d,dy=stem.dy*r*2.45/stem.d;
        // Require the real painted stem to point toward the leaf interior.
        if((-cs*dx-sn*dy)/Math.hypot(dx,dy)<.88)continue;
        const reach=Math.max(layoutRadius+.5,layoutRadius*Math.min(1,1.05*edge)+petalRadius*.65);
        const tipX=reach*cs+dx,tipY=reach*sn+dy;
        if(Math.hypot(tipX,tipY)>layoutRadius*Math.min(.72,contour(tipX,tipY)*.77))continue;
        choices.unshift({variant:stem.variant,flipX,reach});
      }
      for(const choice of choices){
        const x=leaf.x+choice.reach*cs,y=leaf.y+choice.reach*sn;
        if(x<petalRadius||x>w.width-petalRadius||y<petalRadius||y>w.height-petalRadius)continue;
        if(sites.some(other=>Math.hypot(other.x-x,other.y-y)<2*petalRadius*.91))continue;
        sites.push({x,y,r,slot:sites.length,variant:choice.variant,flipX:choice.flipX});
        break;
      }
    }
    const score=sites.length*10+sites.filter(f=>f.variant%2===1).length;
    if(score>bestScore){best=sites;bestScore=score;}
    if(score===33)return sites;
  }
  return best;
}
// Pick one stem direction per flower for its entire life. A layout that
// fits the full-grown pad also fits each intermediate size nearer its centre.
function sizeFlowerSites(leaf) {
  for(const site of leaf.sites){
    site.x=leaf.x+site.offsetX*leaf.r;site.y=leaf.y+site.offsetY*leaf.r;
    site.r=site.radiusRatio*leaf.r;
  }
  for(const flower of leaf.flowers){
    const site=leaf.sites[flower.slot];
    flower.x=site.x;flower.y=site.y;flower.r=site.r;
  }
}
function placeFlower(leaf) {
  const site=leaf.sites.find(s=>!leaf.flowers.some(f=>f.slot===s.slot));
  if(site)leaf.flowers.push({...site,id:leaf.id+'-f'+site.slot,mass:leaf.capacity});
}
export function spawnLeaf(w, def) {
  const leaf = body(w, def, 'leaf');
  leaf.variant=def.variant??((w.rigSeed+w.leaves.length)%3);
  leaf.flipX=def.flipX??((w.rigSeed+w.leaves.length)%2===1);
  leaf.r = def.r ?? 66; leaf.baseRadius=leaf.r; leaf.capacity = def.capacity ?? w.flowerMass;
  leaf.stored = def.stored ?? 0; leaf.flowers = [];
  leaf.maxRadius=leaf.baseRadius;
  if(!w.tutorial&&leaf.baseRadius<220){
    leaf.maxRadius=Math.max(leaf.baseRadius,Math.min(leaf.baseRadius*3.4,Math.min(w.width,w.height)*.35));
  }
  leaf.sites=flowerSites(w,leaf,leaf.maxRadius);
  while(leaf.sites.length<3&&leaf.maxRadius>leaf.baseRadius){
    leaf.maxRadius=Math.max(leaf.baseRadius,leaf.maxRadius*.85);
    leaf.sites=flowerSites(w,leaf,leaf.maxRadius);
  }
  for(const s of leaf.sites){
    s.offsetX=(s.x-leaf.x)/leaf.maxRadius;s.offsetY=(s.y-leaf.y)/leaf.maxRadius;
    s.radiusRatio=s.r/leaf.maxRadius;
  }
  leaf.targetRadius=leaf.r;
  sizeFlowerSites(leaf);
  const count = Array.isArray(def.flowers) ? def.flowers.length : def.flowers ?? 0;
  for(let i=0;i<Math.min(3,count);i++) placeFlower(leaf);
  w.leaves.push(leaf);
  return leaf;
}
export function createWorld(config = {}) {
  const seed=config.seed ?? 1;
  // Appearance has its own per-species sequence. Selecting a fish painting
  // must never draw from the generator that controls currents and arrivals.
  let rigSeed=typeof seed==='number'?seed>>>0:2166136261;
  if(typeof seed!=='number')for(const c of String(seed))rigSeed=Math.imul(rigSeed^c.charCodeAt(0),16777619)>>>0;
  const w = {kind:config.kind,width:config.width ?? 1800,height:config.height ?? 1100,
    speed:(config.speed ?? 150)*.86, seed, rng:seed>>>0, rigSeed, rigCounts:new Map(),
    // Only the live ponds spend a little more ink. Each spent fleck
    // returns at its actual cost, without the natural food multiplier.
    jetMass:config.tutorial ? .76 : .95,
    time:0, remainder:0, status:'playing', tutorial:!!config.tutorial,
    spawnItems:config.spawnItems ?? !config.tutorial, nextItem:config.nextItem ?? 17,
    itemInterval:config.itemInterval ?? 25, flowerMass:config.flowerMass ?? 30,
    sipDurationScale:config.sipDurationScale ?? 1,
    idCounter:0,sequence:0,events:[],cueTimes:new Map(),contacts:new Map(),
    enemies:[], enemySweep:[], drops:[], leaves:[], detachedFlowers:[], items:[], departingItems:[], shots:[],
    largest:0, majorRemaining:0, held:false, waitRelease:false, nextJet:0, bubbleDelay:0,
    emissionRng:(rigSeed^0x2ef54bc1)>>>0,
    travel:0, recordedMove:false};
  const p = w.player = body(w,{x:w.width/2,y:w.height/2,mass:START_MASS,...config.player},'player');
  p.form='ink'; p.formTime=0; p.itemLock=0; p.activeItem=null; p.formBody=null; p.emitting=false; p.inventory=[];
  syncPlayer(p);
  w.startRadius=p.r;
  if(!w.tutorial && config.spawnItems!==false) w.stalemate={milestone:p.mass,paintMilestone:0,lastGain:0,checkAt:1,retryAt:0};
  w.painting=createPaintingProgress(w.width,w.height);
  w.foodField=createFoodField(w.width,w.height,config.foodSpacing,rigSeed,config.foodMassScale,config.arenaSupply);
  for (const def of config.enemies ?? []) spawnEnemy(w,def);
  for (const def of config.drops ?? []) spawnDrop(w,def);
  for (const def of config.leaves ?? []) spawnLeaf(w,def);
  for(const def of config.items??[]){
    if(def.type!=='dragon'||w.tutorial)spawnItem(w,def);
  }
  w.largest = Math.max(0,...w.enemies.map(e=>e.mass));
  return w;
}

function bank(w,leaf,ink) {
  const amount = Math.max(0,Math.min(ink, (leaf.sites.length-leaf.flowers.length)*leaf.capacity-leaf.stored));
  leaf.stored += amount;
  while(leaf.flowers.length < leaf.sites.length && leaf.stored + EPSILON >= leaf.capacity) {
    leaf.stored=Math.max(0,leaf.stored-leaf.capacity);
    placeFlower(leaf);
    event(w,'bloom',{id:leaf.id});
  }
  return amount;
}
function adaptLeaves(w,dt) {
  if(w.tutorial)return;
  const growth=clamp(1+Math.log2(Math.max(1,w.player.mass/(START_MASS*8)))*.32,1,3.4);
  let adapted=false;
  const fraction=-Math.expm1(-dt*.94);
  // Keep a short reserve after a meal. It drains slowly after a loss, so
  // jetting ink does not make flowers and swimming creatures pulse.
  const reserve=w.pondReserve??1;
  if(growth>=reserve)w.pondRetainUntil=w.time+2.4;
  w.pondReserve=growth>=reserve?growth:w.time<w.pondRetainUntil?reserve:
    reserve+(growth-reserve)*-Math.expm1(-dt*.65);
  w.pondScale=(w.pondScale??1)+(w.pondReserve-(w.pondScale??1))*fraction;
  for(const item of w.items)item.r=animalRadius(w,item.type,item.baseRadius);
  for(const leaf of w.leaves){
    // The large authored sanctuaries keep their shape. Smaller pads open
    // gradually with the growing ink, and keep their original stem anchors.
    if(leaf.baseRadius>=220)continue;
    leaf.targetRadius=Math.min(leaf.baseRadius*w.pondReserve,leaf.maxRadius);
    const remaining=leaf.targetRadius-leaf.r;
    if(remaining===0)continue;
    leaf.r+=Math.abs(remaining)<.01?remaining:remaining*fraction;
    sizeFlowerSites(leaf);
    adapted=true;
  }
  if(!adapted)return;
  for(let i=0;i<w.leaves.length;i++){
    const a=w.leaves[i];
    for(let j=i+1;j<w.leaves.length;j++){
      const b=w.leaves[j],d=distance(a,b);
      if(d>=.90*(a.r+b.r)||a.r<=a.baseRadius+1&&b.r<=b.baseRadius+1)continue;
      const survivor=a.baseRadius>=220?a:b.baseRadius>=220?b:a.r>=b.r?a:b,removed=survivor===a?b:a;
      for(const flower of removed.flowers)w.detachedFlowers.push({...flower,leafId:removed.id});
      const transferred=bank(w,survivor,removed.stored);
      if(removed.stored>transferred)spawnDrop(w,{x:removed.x,y:removed.y,mass:removed.stored-transferred});
      w.leaves.splice(survivor===a?j:i,1);
      event(w,'leafMerge',{id:removed.id,survivorId:survivor.id});
      if(survivor===a)j--;else {i--;break;}
    }
  }
}
function paidInk(w,shot,mass,vx=0,vy=0) {
  if(mass>EPSILON)spawnDrop(w,{x:clamp(shot.x,3,w.width-3),y:clamp(shot.y,3,w.height-3),
    vx,vy,mass,shape:shot.shape,angle:shot.angle,r:shot.r,delay:.48});
}
function deposit(w,leaf,shot) {
  const stored=bank(w,leaf,shot.mass);
  if(stored>EPSILON) cue(w,'store',{id:leaf.id,mass:stored},'store:'+leaf.id,.18);
  paidInk(w,shot,shot.mass-stored);
}
function shoot(w,type,mass=0,growth=0) {
  const p=w.player;
  const bubble=type==='bubble';
  const mid=p.angle+(bubble?0:Math.PI);
  const spread=(bubble?9:17)*Math.PI/180;
  const bearing=mid+(2*emissionRoll(w)-1)*spread;
  const dx=Math.cos(bearing),dy=Math.sin(bearing);
  const v=bubble?215+emissionRoll(w)*78:(151+emissionRoll(w)*100)*(1+.68*growth);
  const r=bubble?3.9+emissionRoll(w)*2.6:jetRadius;
  const shot=body(w,{type,x:p.x+dx*(p.r+2),y:p.y+dy*(p.r+2),
    vx:dx*v,vy:dy*v,dx,dy,mass,r,launchMass:p.mass,thrust:(bubble?2900:815)*(1+1.8*growth),angle:emissionRoll(w)*TAU,
    shape:bubble?'circle':flakeShapes[Math.floor(emissionRoll(w)*flakeShapes.length)],
    lifetime:bubble?.79+.16*emissionRoll(w):.255+.195*emissionRoll(w),age:0},'shot');
  if(type==='spray'){
    const leaf=w.leaves.find(l=>distance(l,p)<=l.r || distance(l,shot)<=l.r);
    if(leaf){ deposit(w,leaf,shot); return; }
  }
  w.shots.push(shot);
}
function changeForm(w,item) {
  const p=w.player;
  p.turnVelocity=0;
  p.activeItem=item;
  p.form=item?.type ?? 'ink'; p.formTime=item?FORM_SECONDS[p.form]:0;
  syncPlayer(p);
  bounded(w,p);
  updateFormBody(p);
  p.emitting=false;
  w.waitRelease=w.held;
  event(w,'form',{form:p.form,id:item?.id ?? null});
}
export function useItem(w,index) {
  if(w.status!=='playing' || w.player.itemLock>0 || !Number.isInteger(index) || !w.player.inventory[index]) return false;
  const item=w.player.inventory[index];
  if(!Object.hasOwn(FORM_SECONDS,item.type)) return false;
  w.player.inventory.splice(index,1);
  w.player.itemLock=ITEM_LOCK_SECONDS;
  // If a dragon is awakened on its pickup frame, its only painted body is now
  // the incoming player form. Retire the collected copy still fading in place.
  if(item.type==='dragon')w.departingItems=w.departingItems.filter(other=>other!==item);
  if(w.player.form===item.type && w.player.formTime>0){
    // Extend this exact body; don't restart its steering, skin or current jet.
    w.player.formTime+=FORM_SECONDS[item.type];
    event(w,'form',{form:item.type,id:item.id,extended:true});
  }else changeForm(w,item);
  return true;
}
function playerStep(w,input,dt) {
  const p=w.player;
  if(p.itemLock>0)p.itemLock=p.itemLock<=dt+EPSILON?0:p.itemLock-dt;
  if(input.brake)p.vx=p.vy=0;
  w.held=!!input.action;
  if(!w.held) w.waitRelease=false;
  if(p.formTime>0) {
    p.formTime=Math.max(0,p.formTime-dt);
    if(p.formTime<1e-7) changeForm(w,null);
  }
  const ix=Number(input.x)||0,iy=Number(input.y)||0;
  const len=Math.hypot(ix,iy),strength=Math.min(1,len);
  const requested=len>EPSILON?Math.atan2(iy,ix):p.angle;
  const currentSpeed=Math.hypot(p.vx,p.vy);
  const animal=p.form!=='ink';
  const turnRate=p.form==='turtle'?1.45:4.8;
  const smoothTurn=p.form==='fish'||p.form==='dragon';
  const waypoint=smoothTurn&&Number.isFinite(input.waypointDistance);
  if(p.arrivalTurn&&(strength>0||currentSpeed>.1||p.arrivalTurn.form!==p.form))p.arrivalTurn=null;
  const turnToward=(target,engagement=1)=>{
    const error=Math.atan2(Math.sin(target-p.angle),Math.cos(target-p.angle));
    if(smoothTurn){
      p.turnVelocity=swimYawRate(error,p.turnVelocity||0,dt,p.form==='fish',engagement);
      p.angle+=p.turnVelocity*dt;
    }else p.angle+=clamp(error*(1-Math.exp(-dt*(p.form==='turtle'?3.1:7.2))),-turnRate*dt,turnRate*dt);
  };
  if(smoothTurn&&strength>0){
    const t=waypoint?1:clamp((strength-.02)/.12,0,1);
    turnToward(requested,t*t*(3-2*t));
  }else if(animal&&strength>.015){
    // Heading is a state even when stationary. This lets the neck and spine
    // anticipate a turn, rather than snapping when the first thrust arrives.
    turnToward(requested);
  }else if(input.keyboard && currentSpeed>2 && strength>.015){
    // A key changes the requested bearing instantly. Steer through the turn
    // at steady swimming speed so successive quarter-turns describe a circle.
    const bearing=Math.atan2(p.vy,p.vx);
    const turn=Math.atan2(Math.sin(requested-bearing),Math.cos(requested-bearing));
    p.angle=bearing+clamp(turn,-turnRate*dt,turnRate*dt);
  }else if(!animal&&strength>.015)p.angle=requested;
  p.emitting=w.held&&!w.waitRelease;
  const growth=clamp(Math.log2(Math.max(1,p.mass/START_MASS))/7,0,1);
  const lateGrowth=clamp(Math.log2(Math.max(1,p.mass/70000))/2.5,0,1);
  const fishSprint=p.form==='fish'&&strength>0?clamp(input.fishSprint||0,0,1):0;
  const formSpeed=p.form==='fish'?1.15+1.05*fishSprint:p.form==='dragon'?1.36:p.form==='turtle'?.91:1;
  // Preserve the first meals, then spread the extra cruising speed over
  // logarithmic mass so neither swallowing a rival nor spending ink snaps it.
  const sizeProgress=clamp(Math.log(Math.max(1,p.mass/2000))/Math.log(100),0,1);
  const sizeBoost=1+sizeProgress*sizeProgress*(3-2*sizeProgress);
  const cruise=w.speed*1.10*(.88+.78*growth+.94*lateGrowth)*sizeBoost*formSpeed;
  const boost=.22+.46*growth+.24*lateGrowth;
  const throttle=p.form==='fish'?strength*(.68+.32*strength):strength;
  let speed=cruise*throttle*(input.tapSprint&&p.form!=='fish'?1.55:1);
  if(p.emitting && !bubbles(p)) {
    // Each visible flake is paid for once at launch. A larger body emits
    // slightly more often; one stroke never sheds a percentage of its mass.
    const jetMass=w.jetMass;
    if(p.mass>jetMass+EPSILON){
      if(w.time+EPSILON>=w.nextJet){
        p.mass-=jetMass;syncPlayer(p);shoot(w,'spray',jetMass,growth);
        const rate=7+2.4*growth;
        w.nextJet=w.time+(.72+.56*emissionRoll(w))/rate;
        cue(w,'spray',{},'spray',.3);
      }
      speed+=cruise*boost;
    }else p.emitting=false;
  } else {
    if(p.emitting) {
      speed+=cruise*throttle*boost;
      w.bubbleDelay-=dt;
      if(w.bubbleDelay<=0) {
        shoot(w,'bubble',0,growth); event(w,'bubble',{form:p.form}); w.bubbleDelay=.22+emissionRoll(w)*.14;
      }
    } else w.bubbleDelay=0;
  }
  // Only the heavy shell brakes when cornering. A fish or dragon bends
  // into a turn without spending any of its cruising or sprint speed.
  if(strength>.015&&p.form==='turtle'){
    const alignment=Math.max(0,Math.cos(requested-p.angle));
    speed*=1-.62*(1-alignment);
  }
  const dx=Math.cos(p.angle),dy=Math.sin(p.angle);
  if(speed===0){
    // With no thrust, water drag acts on the actual velocity vector. Releasing a
    // stick mid-turn must keep that tangent, just like releasing the keyboard.
    const releasedSprint=p.form==='fish'&&p.fishSprint>0;
    const drag=releasedSprint?0:Math.exp(-(p.form==='ink'?4.8:p.form==='fish'?3.8:p.form==='dragon'?3:p.form==='turtle'?1.35:1.8)*dt);
    p.vx*=drag;p.vy*=drag;
    if(currentSpeed*drag>.1){
      const bearing=Math.atan2(p.vy,p.vx);
      if(animal){
        if(smoothTurn)turnToward(bearing);
        else {const turn=Math.atan2(Math.sin(bearing-p.angle),Math.cos(bearing-p.angle));p.angle+=clamp(turn,-turnRate*dt,turnRate*dt);}
      }else p.angle=bearing;
    }else if(p.arrivalTurn){
      // The nose may not have completed a reversal before a tiny waypoint
      // has been reached. Finish the bend in place, without restarting thrust.
      turnToward(p.arrivalTurn.angle);
      if(Math.abs(Math.sin((p.arrivalTurn.angle-p.angle)*.5))<.001)p.arrivalTurn=null;
    }else if(smoothTurn)p.turnVelocity=0;
  }else if(smoothTurn){
    // A long stroke follows the leading head. Blend *speed* separately
    // from direction: averaging two velocity vectors alone loses speed.
    // Feathered strokes can still home in on a close tap or come to rest.
    const fish=p.form==='fish',t=clamp((strength-.28)/.42,0,1);
    let steering=t*t*(3-2*t),response=fish?13.5:10.5;
    if(waypoint){
      // A nearby tap can be inside the swimmer's turning circle, especially
      // while sprinting. Let the current guide translation to that point as
      // the head turns, instead of forcing a complete lap to line up with it.
      const reach=Math.max(cruise,speed,currentSpeed)*(fish?.46:.57);
      const u=clamp((input.waypointDistance/Math.max(1,reach)-.65)/1.5,0,1);
      const free=u*u*(3-2*u);
      steering*=free;
      response+=18*(1-free);
      if(input.waypointDistance<=1.5+Math.max(currentSpeed,speed)*dt*2)
        p.arrivalTurn={angle:requested,form:p.form};
    }
    const ease=1-Math.exp(-dt*response);
    const gap=Math.atan2(Math.sin(requested-p.angle),Math.cos(requested-p.angle));
    const bearing=p.angle+directedTurn(gap,p.turnVelocity)*(1-steering);
    p.vx+=(Math.cos(bearing)*speed-p.vx)*ease;
    p.vy+=(Math.sin(bearing)*speed-p.vy)*ease;
    const blended=Math.hypot(p.vx,p.vy);
    if(steering>0&&blended>EPSILON){
      const next=currentSpeed+(speed-currentSpeed)*ease;
      const gain=1+steering*(next/blended-1);
      p.vx*=gain;p.vy*=gain;
    }
  }else if(animal){
    const ease=1-Math.exp(-dt*(p.form==='turtle'?3.5:7.5));
    p.vx+=(dx*speed-p.vx)*ease;p.vy+=(dy*speed-p.vy)*ease;
  }else if(input.keyboard){
    const ease=1-Math.exp(-dt*9);
    const nextSpeed=currentSpeed+(speed-currentSpeed)*ease;
    p.vx=dx*nextSpeed;p.vy=dy*nextSpeed;
  }else{
    const ease=1-Math.exp(-dt*15);
    p.vx+=(dx*speed-p.vx)*ease;p.vy+=(dy*speed-p.vy)*ease;
  }
  if(speed===0 && Math.hypot(p.vx,p.vy)<.1) p.vx=p.vy=0;
  p.fishSprint=fishSprint;
  p.x+=p.vx*dt;p.y+=p.vy*dt;
  bounded(w,p);
  if(strength>.04){ w.travel+=Math.hypot(p.vx,p.vy)*dt;
    if(!w.recordedMove && w.travel>=2){ event(w,'move');w.recordedMove=true; }
  }
}
function obstacle(w,e) {
  for(const l of w.leaves){
    const dx=e.x-l.x,dy=e.y-l.y,reach=l.r+e.r;
    if(dx*dx+dy*dy>=reach*reach)continue;
    const d=Math.hypot(dx,dy),gap=reach-d;
    const nx=d?dx/d:1,ny=d?dy/d:0;
    e.x+=nx*gap;e.y+=ny*gap;
    const inward=e.vx*nx+e.vy*ny;
    if(inward<0){e.vx-=1.2*inward*nx;e.vy-=1.2*inward*ny;}
  }
  bounded(w,e,true);
}
function projectileStep(w,dt) {
  for(const s of w.shots){
    s.x+=s.vx*dt;s.y+=s.vy*dt;s.age+=dt;
    if(s.type==='spray') {
      const leaf=w.leaves.find(l=>distance(s,l)<=l.r);
      if(leaf){deposit(w,leaf,s);s.done=true;continue;}
    }
    const e=w.enemies.find(e=>e.mass>EPSILON&&touching(e,s));
    if(e) {
      // Large ponds used to make both abilities effectively disappear.
      // Use the launcher's growth for the main impulse, with a little extra
      // lift for tiny targets. Giants retain at least 70% of the main push.
      const relative=e.mass/Math.max(1,s.launchMass);
      const response=1-.30*clamp(Math.log2(Math.max(2,relative)/2)/3,0,1);
      const impulse=Math.min(240,Math.max(1.5*s.thrust/Math.max(10,e.mass),s.thrust/50*response));
      e.kickX+=s.dx*impulse;e.kickY+=s.dy*impulse;
      event(w,'push',{id:e.id,target:e.type,source:s.type,form:w.player.form});
    }
    if(e || s.age>=s.lifetime || s.x<2 || s.x>w.width-2 || s.y<2 || s.y>w.height-2) {
      if(s.type==='spray') paidInk(w,s,s.mass,s.vx*.18,s.vy*.18);
      s.done=true;
    }
  }
  w.shots=w.shots.filter(s=>!s.done);
}
export function magnetReach(p){return p.form==='dragon'?520:316;}
function magnet(w,obj,dt,kind) {
  const p=w.player;
  if((p.form!=='shrimp' && p.form!=='dragon') || obj.mass>=p.mass) return;
  const d=distance(obj,p),reach=p.r+magnetReach(p);
  if(!d || d>=reach) return;
  // Fine ink is light enough to be drawn in rapidly. A rival is still a
  // body in the pond: larger edible opponents respond more sluggishly.
  const ratio=obj.mass/p.mass;
  const strength=kind==='drop'?410:(p.form==='shrimp'?56+32*(1-ratio):20)*(1-.6*Math.sqrt(ratio));
  const speed=strength*(p.form==='dragon'?1.25:1)*(.5+.5*(1-d/reach));
  const travel=Math.min(speed*dt,d);
  obj.x+=(p.x-obj.x)*travel/d; obj.y+=(p.y-obj.y)*travel/d;
  cue(w,'magnet',{target:kind,id:obj.id,form:p.form},'magnet:'+kind,.5);
}
function drift(w,dt) {
  for(const e of w.enemies) {
    // A charge ends with a turn away, not another target directly beyond
    // the player. Stagger nearby attackers to leave a genuine escape lane.
    if(e.arena&&e.targetId===w.player.id&&(w.time-e.chaseSince>2.6||shielded(w.player))){
      e.breakUntil=w.time+2.4;e.nextHunt=0;
    }
    const patrol=e.patrol&&(!e.id.startsWith('twin-gate')||w.time>7);
    if(e.huntSpeed||e.aiSpeed||patrol){
      // Decide at each profile's reaction rate; steer at simulation rate.
      // A failed charge leaves a window to get clear or counterattack.
      if(w.time>=(e.nextHunt??0)){
        if(e.personality){
          const motion=patrol?patrolIntent(w,e):rivalIntent(w,e);
          e.turnSide=motion.turnSide;
          if(motion.targetId!==e.targetId)e.chaseSince=w.time;
          e.targetId=motion.targetId;
          e.nextHunt=w.time+motion.delay;e.chaseX=motion.x;e.chaseY=motion.y;e.intent=motion.intent;
        }else{
        e.nextHunt=w.time+.32;
        let best=Infinity;
        e.chaseX=e.chaseY=0;
        for(const prey of w.enemies){
          if(prey.school!==e.school || prey.bankMajor || isMajorEnemy(prey) ||
            prey.mass>=e.mass || prey.mass<=EPSILON)continue;
          const dx=prey.x-e.x,dy=prey.y-e.y,d2=dx*dx+dy*dy;
          if(d2>=best)continue;
          best=d2;
          const scale=e.huntSpeed/Math.max(1,Math.sqrt(d2));
          e.chaseX=dx*scale;e.chaseY=dy*scale;
        }
        }
      }
      const steer=1-Math.exp(-dt*(e.arena?7:patrol?1.8:3));
      e.vx+=(e.chaseX-e.vx)*steer;e.vy+=(e.chaseY-e.vy)*steer;
      // During the opening race turn aside before touching the player.
      // The player can still initiate either a capture or a risky contact.
      if((w.time<e.arena?.grace||w.time<e.breakUntil||w.time<w.clearUntil)&&e.mass>=w.player.mass){
        const dx=e.x-w.player.x,dy=e.y-w.player.y,d=Math.hypot(dx,dy);
        const closing=-(e.vx*dx+e.vy*dy)/Math.max(d,EPSILON);
        const speed=e.huntSpeed||e.aiSpeed||24;
        const excess=closing-Math.max(-speed,(d-e.r-w.player.r-16)*6);
        if(d>EPSILON&&excess>0){e.vx+=dx*excess/d;e.vy+=dy*excess/d;}
        const v=Math.hypot(e.vx,e.vy);
        if(v>speed){e.vx*=speed/v;e.vy*=speed/v;}
      }
    }
    if(e.turnRate&&!e.arena){
      // Rotate the velocity, never the position. Jets and leaf rebounds
      // therefore bend an orbit instead of snapping it back onto a track.
      const angle=e.turnRate*dt,cos=Math.cos(angle),sin=Math.sin(angle);
      const vx=e.vx*cos-e.vy*sin;
      e.vy=e.vx*sin+e.vy*cos;e.vx=vx;
    }
    e.x+=(e.vx+e.kickX)*dt; e.y+=(e.vy+e.kickY)*dt;
    if(e.homeRadius&&!(w.time<e.breakUntil)){
      // The large foragers patrol their own banks. Reflect their natural drift
      // at its rim; bubbles and paid jets can still push them out of the bank.
      const dx=e.x-e.homeX,dy=e.y-e.homeY,d=Math.hypot(dx,dy);
      const outward=dx*e.vx+dy*e.vy;
      if(d>=e.homeRadius && outward>0){
        e.vx-=2*outward*dx/(d*d);e.vy-=2*outward*dy/(d*d);
        if(e.patrol)e.nextHunt=0;
      }
    }
    const drag=Math.exp(-dt*1.45);
    e.kickX*=drag;e.kickY*=drag;
    magnet(w,e,dt,e.type);
    obstacle(w,e);
  }
  for(const d of w.drops) {
    d.x+=d.vx*dt;d.y+=d.vy*dt;
    const drag=Math.exp(-dt*1.7);
    d.vx*=drag;d.vy*=drag;
    d.ready=w.time>=d.readyAt;
    if(d.ready) magnet(w,d,dt,'drop');
    bounded(w,d);
  }
}
// Enemy contacts still belong to the circular rim. A flake has to overlap
// painted flesh, not the empty water between a curved swimmer and its rim.
function collectsInk(p,d,dist2){
  const shape=p.formBody;
  if(!shape)return dist2<=(p.r+d.r)**2;
  if(dist2>(shape.reach+d.r)**2)return false;
  // Require part of the flake to enter the body, including the narrow tail.
  for(const part of shape.parts){
    const r=part.r+Math.min(d.r*.45,part.r*.5);
    if((part.x-d.x)**2+(part.y-d.y)**2<=r*r)return true;
  }
  return false;
}
function foods(w) {
  const p=w.player;
  // The current carries a dense, edible field. Query only neighbouring squares
  // for each body. A magnet promotes individual flecks to drifting particles
  // without leaving a second copy in the field.
  const field=w.foodField;
  if(field){
    field.time=w.time;
    const nibble=(b,player)=>{
      const attracts=player&&(p.form==='shrimp'||p.form==='dragon');
      const pull=attracts?p.r+magnetReach(p):0;
      const footprint=player&&p.formBody?p.formBody.reach:b.r;
      const reach=Math.max(footprint+MAX_FIELD_RADIUS,pull);
      for(const d of visibleFood(field,b.x-reach,b.y-reach,b.x+reach,b.y+reach)){
        const dist2=(d.x-b.x)**2+(d.y-b.y)**2;
        if(player?d.mass<b.mass&&collectsInk(p,d,dist2):dist2<=(b.r+d.r)**2){
          removeFood(field,d);b.mass+=d.mass;
          if(player){syncPlayer(p);event(w,'eat',{target:'drop',id:d.id,mass:d.mass,x:d.x,y:d.y,r:d.r});}
          else b.r=radius(b.mass);
        }else if(attracts && d.mass<p.mass && dist2<pull*pull){
          removeFood(field,d);spawnDrop(w,{x:d.x,y:d.y,mass:d.mass,shape:d.shape,r:d.r,angle:d.rot});
        }
      }
    };
    nibble(p,true);
    for(const e of w.enemies)if(e.mass>EPSILON)nibble(e,false);
    regrowFood(field,w,p.form==='shrimp'||p.form==='dragon'?magnetReach(p):0);
  }
  for(const d of w.drops) {
    if(!d.ready) continue;
    if(d.mass<p.mass && collectsInk(p,d,(p.x-d.x)**2+(p.y-d.y)**2)) {
      p.mass+=d.mass;syncPlayer(p);d.done=true;
      event(w,'eat',{target:'drop',id:d.id,mass:d.mass,x:d.x,y:d.y,r:d.r});
      continue;
    }
    for(const e of w.enemies){
      if(e.mass>EPSILON&&touching(e,d)){e.mass+=d.mass;e.r=radius(e.mass);d.done=true;break;}
    }
  }
  w.drops=w.drops.filter(d=>!d.done);
  function keepFlower(f,leafId){
    if(!touching(p,f))return true;
    p.mass+=f.mass;syncPlayer(p);
    event(w,'flower',{id:leafId,flowerId:f.id,mass:f.mass,x:f.x,y:f.y,r:f.r});
    return false;
  }
  for(const leaf of w.leaves)leaf.flowers=leaf.flowers.filter(f=>keepFlower(f,leaf.id));
  w.detachedFlowers=w.detachedFlowers.filter(f=>keepFlower(f,f.leafId));
}
function contact(w,a,b,next) {
  const key=a.id<b.id?a.id+'/'+b.id:b.id+'/'+a.id;
  let info=w.contacts.get(key);
  if(!info) info={base:Math.min(a.mass,b.mass)};
  next.set(key,info);
  return info;
}
// Edible rivals and enemy pairs can overlap. Sample the nearest point on their
// relative motion so a very fast crossing still counts as one contact tick.
function rimContact(a,b){
  if(touching(a,b,EPSILON))return true;
  const dx=a.beforeX-b.beforeX,dy=a.beforeY-b.beforeY;
  const vx=a.x-b.x-dx,vy=a.y-b.y-dy;
  const v2=vx*vx+vy*vy,reach=a.r+b.r;
  if(v2<=reach*reach*.25)return false;
  const t=clamp(-(dx*vx+dy*vy)/v2,0,1);
  return (dx+t*vx)**2+(dy+t*vy)**2<=reach*reach;
}
function enemyContacts(w,dt,next) {
  // Scan only pairs whose horizontal extents overlap. Keep the canonical
  // gameplay list in its authored order for pickups, rendering and replays.
  const es=w.enemySweep;
  es.length=0;
  for(const e of w.enemies){
    e.sweepLeft=Math.min(e.beforeX,e.x)-e.r;es.push(e);
  }
  es.sort((a,b)=>a.sweepLeft-b.sweepLeft);
  for(let i=0;i<es.length;i++) {
    const a=es[i];
    for(let j=i+1;j<es.length;j++){
      const b=es[j];
      if(a.mass<=EPSILON || b.sweepLeft>Math.max(a.beforeX,a.x)+a.r+EPSILON)break;
      if(b.mass<=EPSILON)continue;
      // Compare swept vertical intervals too. A giant and a distant school
      // often share columns, even though their paths cannot touch this tick.
      const extent=a.r+b.r+EPSILON;
      if(Math.max(a.beforeY,a.y)+extent<Math.min(b.beforeY,b.y)||
         Math.max(b.beforeY,b.y)+extent<Math.min(a.beforeY,a.y))continue;
      if(!rimContact(a,b))continue;
      // A passing hunter cannot consume either of the player's two opening
      // catches. Once the grace period ends, normal contact rules resume.
      if(w.time<(a.nurseryUntil??0)||w.time<(b.nurseryUntil??0))continue;
      // Saturation caps feeding, never the motion of a passing school.
      if(a.feedingLimit&&Math.max(a.mass,b.mass)>=a.feedingLimit)continue;
      const c=contact(w,a,b,next);
      if(!c.noted){c.noted=true;event(w,'enemyContact',{a:a.type,b:b.type,aId:a.id,bId:b.id});}
      c.wildA=a;c.wildB=b;c.transferred=0;
      // A chase can cross schools. Incidental contacts keep the ordinary
      // spike/spike and whirl/whirl cancellation rule.
      const predator=a.mass>b.mass?a:b;
      const prey=predator===a?b:a;
      const hunting=predator.arena?predator.intent==='hunt'&&predator.targetId===prey.id:
        (predator.huntSpeed||(predator.aiSpeed&&predator.personality!=='drift')) &&
        (a.school===b.school||['competitor','expert','aggressive'].includes(predator.personality));
      if(a.type===b.type&&!hunting){
        let loss=Math.min(a.mass,b.mass,c.base*.10*dt);
        // If both equal bodies would annihilate, keep one drawable remnant
        // of each until the player can collect the last marked opponent.
        if((isMajorEnemy(a)||isMajorEnemy(b)) && Math.abs(a.mass-b.mass)<=EPSILON){
          loss=Math.min(loss,Math.max(0,Math.min(a.mass,b.mass)-1));
        }
        a.mass-=loss;b.mass-=loss;c.transferred=loss;
      }else if(a.mass!==b.mass){
        const rate=hunting?(predator.arena?.66:.32):.19;
        const transfer=Math.min(a.mass,b.mass,c.base*rate*dt);
        const sign=a.mass>b.mass?1:-1;
        a.mass+=sign*transfer;b.mass-=sign*transfer;c.transferred=transfer;
      }
      // If wildlife consumes a marked rival, its surviving opponent inherits
      // the ink. Finishing that living successor fulfils the same objective.
      const donor=a.mass<=EPSILON?a:b.mass<=EPSILON?b:null;
      if(donor && isMajorEnemy(donor)){
        const survivor=donor===a?b:a;
        survivor.major=true;
        if(donor.cornerBoss && !survivor.cornerBoss){
          survivor.cornerBoss=true;survivor.cornerSlot=donor.cornerSlot;
        }
      }
      a.r=radius(a.mass);b.r=radius(b.mass);
    }
  }
  for(const e of es) if(e.mass>EPSILON) obstacle(w,e);
}
// Only a non-edible contact needs an impact normal. Use the entry side for
// fast approaches, even when the swimmer has crossed the rival in one tick.
function blockingContact(a,b){
  const reach=a.r+b.r;
  const dx=a.x-b.x,dy=a.y-b.y;
  const oldX=a.beforeX-b.beforeX,oldY=a.beforeY-b.beforeY;
  const vx=dx-oldX,vy=dy-oldY,v2=vx*vx+vy*vy;
  if(v2>reach*reach*.25){
    const toward=oldX*vx+oldY*vy;
    const old2=oldX*oldX+oldY*oldY;
    if(old2>EPSILON && old2<reach*reach && toward < -old2){
      const oldDistance=Math.sqrt(old2);
      return {x:oldX/oldDistance,y:oldY/oldDistance};
    }
    if(old2>=reach*reach && toward<0){
      const disc=toward*toward-v2*(old2-reach*reach);
      if(disc>=0){
        const time=(-toward-Math.sqrt(disc))/v2;
        if(time>=0 && time<=1)return {x:(oldX+time*vx)/reach,y:(oldY+time*vy)/reach};
      }
    }
  }
  return touching(a,b,EPSILON);
}
function separateCores(w,a,b,normal,share){
  if(a.mass<=EPSILON || b.mass<=EPSILON)return;
  const dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy);
  const nx=normal.x??(d>EPSILON?dx/d:1),ny=normal.y??(d>EPSILON?dy/d:0);
  const minDistance=a.r+b.r-.25*Math.min(a.r,b.r);
  const correction=minDistance-(dx*nx+dy*ny);
  if(correction<=0)return;
  const ax=a.x,ay=a.y;
  a.x+=nx*correction*share;a.y+=ny*correction*share;
  bounded(w,a);
  // A shore can stop the more mobile participant. Allocate the unused
  // displacement to the other body so the two opaque cores still fit.
  const left=correction-((a.x-ax)*nx+(a.y-ay)*ny);
  b.x-=left*nx;b.y-=left*ny;bounded(w,b);
  const residual=minDistance-((a.x-b.x)*nx+(a.y-b.y)*ny);
  if(residual>EPSILON){a.x+=nx*residual;a.y+=ny*residual;bounded(w,a);}
}
// Swimming into a solid rival opens a little space in the water. Larger
// rivals yield less, and absorbed prey keep their existing feeding behaviour.
function nudgeRival(w,p,e,normal){
  const dx=p.x-e.x,dy=p.y-e.y,d=Math.hypot(dx,dy);
  const nx=normal.x??(d>EPSILON?dx/d:1),ny=normal.y??(d>EPSILON?dy/d:0);
  const approach=-(p.vx*nx+p.vy*ny);
  const yieldShare=approach>1?Math.min(.42,.42*Math.sqrt(p.mass/e.mass)):0;
  const oldX=e.x,oldY=e.y;
  separateCores(w,p,e,normal,1-yieldShare);
  if(!yieldShare)return;
  obstacle(w,e);
  // Transfer only the actual displacement into a small, damped current.
  const pushed=Math.max(0,-((e.x-oldX)*nx+(e.y-oldY)*ny));
  const outward=-(e.kickX*nx+e.kickY*ny);
  const kick=Math.min(pushed*4,Math.max(0,Math.min(55,approach*yieldShare*.6)-outward));
  e.kickX-=nx*kick;e.kickY-=ny*kick;
  separateCores(w,p,e,normal,1);
}
function playerContacts(w,dt,next) {
  const p=w.player;
  const onLeaf=w.leaves.some(leaf=>distance(leaf,p)<=leaf.r);
  for(const e of w.enemies){
    if(e.mass<=EPSILON || p.mass<=EPSILON)continue;
    const edible=canEat(p,e);
    const normal=edible?rimContact(p,e):blockingContact(p,e);
    if(!normal)continue;
    const c=contact(w,p,e,next);
    if(edible){
      // A little mote takes a few strokes to dissolve. A near-peer or large
      // rival takes longer. Each transfer is paid exactly once by the donor.
      if(!c.sipRate){
        const seconds=.72+.36*Math.min(1,e.mass/p.mass)+.85*Math.log10(1+e.mass/40)+.61*Math.sqrt(e.mass/1600);
        // Measure the advantage at contact, so a nearly matched duel still
        // gets its full feeding animation as the prey shrinks. A giant can
        // brush through small enemies without waiting behind each one.
        const ratio=p.mass/e.mass;
        const advantage=1+Math.max(0,ratio-1.5)**1.32*.48;
        const duration=Math.max(dt,seconds*Math.max(.01,w.sipDurationScale)/advantage);
        c.sipRate=e.mass/duration;
      }
      const amount=Math.min(e.mass,c.sipRate*dt),previousR=e.r;
      p.mass+=amount;e.mass-=amount;e.r=radius(e.mass);syncPlayer(p);
      e.absorbedByPlayer=(e.absorbedByPlayer??0)+amount;e.sipLastAt=w.time;
      if(e.mass<=EPSILON){
        const mass=e.absorbedByPlayer;
        event(w,'eat',{target:e.type,id:e.id,mass,x:e.x,y:e.y,r:radius(mass),
          major:isMajorEnemy(e),cornerBoss:!!e.cornerBoss,cornerSlot:e.cornerSlot});
      }else{
        // Only close the gap created by the lost radius this tick. Pulling the
        // centre toward the player during ordinary overlap makes prey shadow a
        // swimmer even without an active magnet.
        const dx=p.x-e.x,dy=p.y-e.y,d=Math.hypot(dx,dy);
        if(d>EPSILON){
          const shift=clamp(d-p.r-e.r,0,previousR-e.r);
          e.x+=dx/d*shift;e.y+=dy/d*shift;
        }
      }
      continue;
    }
    if(shielded(p)) {
      cue(w,'shield',{id:e.id,target:e.type,form:p.form},'shield:'+e.id,.6);
    } else if(!onLeaf && (e.type==='spike' || e.mass>p.mass)) {
      const amount=Math.min(p.mass,e.mass,c.base*(e.type==='spike'?.10:.19)*dt);
      p.mass-=amount;e.mass+=amount*(e.type==='spike'?-1:1);
      syncPlayer(p);e.r=radius(e.mass);
      if(!c.absorption || w.time-c.absorption.lastAt>dt*1.5){
        c.absorption={amount:0,startedAt:w.time,lastAt:w.time};
      }
      c.absorption.amount+=amount;c.absorption.lastAt=w.time;
      e.absorption=c.absorption;e.damageLastAt=p.lastDamageAt=w.time;
      if((e.arena||e.patrol)&&w.time-c.absorption.startedAt>=.42&&!(w.time<e.breakUntil)){
        e.breakUntil=w.time+2.8;e.nextHunt=0;
        w.clearUntil=w.time+1.25;
      }
      cue(w,'damage',{id:e.id,target:e.type,mass:amount,x:e.x,y:e.y,r:e.r},'damage:'+e.id,.5);
    }
    nudgeRival(w,p,e,normal);
  }
  bounded(w,p);
  w.enemies=w.enemies.filter(e=>e.mass>EPSILON);
}
// A player pressed into a corner can extend .32 radii past the bank.
function bankOffset(w,r){
  return Math.max(r*1.35,r+w.player.r*.32+90);
}
function enterItem(w){
  const roll=random(w);
  const type=roll<.35?'fish':roll<.67?'shrimp':'turtle';
  // The whole rig starts beyond the painting, even at overview zoom. A
  // turtle bounds both smaller species, including their current growth.
  const r=animalRadius(w,'turtle',turtleBaseRadius(w,17)),outside=bankOffset(w,r);
  const p=w.player,vertical=type!=='shrimp'&&Math.min(p.y,w.height-p.y)<Math.min(p.x,w.width-p.x);
  // Cross a little to one side of the original sighting, never home in on
  // the player. At a corner, favour the side with space to swim through.
  const centre=vertical?p.x:p.y,span=vertical?w.width:w.height;
  const gap=p.r+r+55+random(w)*70;
  const sign=centre-gap<r?1:centre+gap>span-r?-1:random(w)<.5?-1:1;
  const lane=clamp(centre+sign*gap,r,span-r);
  const tx=vertical?lane:p.x,ty=vertical?p.y:lane;
  const depth=vertical?Math.min(ty,w.height-ty):Math.min(tx,w.width-tx);
  const offset=(random(w)-.5)*Math.min(200,(depth+outside)*.28);
  const x=vertical?clamp(tx+offset,25,w.width-25):(tx<w.width/2?-outside:w.width+outside);
  const y=vertical?(ty<w.height/2?-outside:w.height+outside):clamp(ty+offset,25,w.height-25);
  const angle=Math.atan2(ty-y,tx-x),ux=Math.cos(angle),uy=Math.sin(angle);
  // A long crossing gets a modest current, NOT a deadline. Even in the
  // largest open pond all three species swim well below player speed.
  const speed=(type==='fish'?29:type==='shrimp'?24:19)+Math.min(18,depth*.006);
  spawnItem(w,{x,y,vx:ux*speed,vy:uy*speed,angle,type,arriving:true,
    crossing:{x:tx,y:ty,ux,uy,angle,speed,entering:true}});
}
// The nose enters from the nearest shore. Initial travel starts entirely
// beyond the painting, including the horns in front of the rig's head.
export function sendDragonFromBank(w,target,options={}){
  if(dragonPresent(w))return null;
  const px=clamp(target.x,25,w.width-25),py=clamp(target.y,25,w.height-25);
  const margins=[px,w.width-px,py,w.height-py];
  const side=margins.indexOf(Math.min(...margins));
  const r=wildDragonRadius(w),outside=options.rescue?bankOffset(w,r):r*1.35;
  const x=side===0?-outside:side===1?w.width+outside:px;
  const y=side===2?-outside:side===3?w.height+outside:py;
  const angle=Math.atan2(py-y,px-x),speed=options.rescue?56:52;
  return spawnItem(w,{type:'dragon',id:options.id,rigId:options.rigId,
    x,y,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,angle,arriving:true,rescue:!!options.rescue,
    route:{x:px,y:py,speed,entering:true,approach:options.rescue?Math.min(26,Math.hypot(px-x,py-y)*.007):0}});
}
// Keep a heading through pauses. In particular a shrimp changes direction
// near zero speed, where atan2 of a tiny displacement used to flip by pi.
function turnSwimmer(item,heading,limit,dt){
  const previous=item.yawRate||0;
  let turn=Math.atan2(Math.sin(heading-item.angle),Math.cos(heading-item.angle));
  if(Math.abs(turn)>Math.PI-.22&&Math.abs(previous)>.12&&turn*previous<0)
    turn+=Math.sign(previous)*TAU;
  const rate=clamp(turn*6,-limit,limit);
  item.yawRate=previous+(rate-previous)*(-Math.expm1(-dt*18));
  item.angle+=item.yawRate*dt;
}
function swimDragon(w,item,dt){
  const route=item.route;
  if(route.entering && item.x>=0 && item.x<=w.width && item.y>=0 && item.y<=w.height)route.entering=false;
  if(!route.entering&&distance(route,item)<35){
    // Choose a distant interior waypoint so it swims back through the pond
    // instead of despawning at a bank or turning in tiny circles.
    const u=item.x/w.width<.5?.63+.22*random(w):.15+.22*random(w);
    const v=item.y/w.height<.5?.60+.25*random(w):.15+.25*random(w);
    route.x=w.width*u;route.y=w.height*v;route.approach=0;
  }
  const heading=Math.atan2(route.y-item.y,route.x-item.x);
  turnSwimmer(item,heading,1.85,dt);
  const speed=route.speed+Math.min(route.approach??0,distance(route,item)*.02);
  item.vx=Math.cos(item.angle)*speed;item.vy=Math.sin(item.angle)*speed;
  item.x+=item.vx*dt;item.y+=item.vy*dt;
}
// Fish and turtles follow small loops at a variable cadence. A shrimp rests
// between shallow strokes. The scripted lesson keeps its original timing.
function swimItem(w,item,dt){
  if(item.route){swimDragon(w,item,dt);return;}
  const lane=item.crossing,m=item.swim;
  if(!m){item.x+=item.vx*dt;item.y+=item.vy*dt;return;}
  m.age+=dt;
  if(lane){
    const shrimp=item.type==='shrimp';
    const wave=Math.sin(m.phase+m.age*.62);
    const speed=lane.speed*(1-(shrimp ? .30 : .16)*(1-wave));
    const {ux,uy}=lane,dx=lane.x-item.x,dy=lane.y-item.y;
    const along=dx*ux+dy*uy,across=dy*ux-dx*uy;
    const theta=lane.angle+(shrimp ? .045 : .15)*Math.sin(m.phase+m.age*.46)
      +clamp(Math.atan2(across,Math.max(130,along)),-.45,.45);
    const wanted=wildlifeHeading(w,item,speed*Math.cos(theta),speed*Math.sin(theta));
    // Steer around silhouettes without turning back out of the inlet.
    const turn=clamp(Math.atan2(wanted.y*ux-wanted.x*uy,wanted.x*ux+wanted.y*uy),-1.05,1.05);
    const forward=speed*Math.cos(turn),side=speed*Math.sin(turn);
    const ease=1-Math.exp(-dt*3);
    item.vx+=(ux*forward-uy*side-item.vx)*ease;item.vy+=(uy*forward+ux*side-item.vy)*ease;
    item.x+=item.vx*dt;item.y+=item.vy*dt;
    if(lane.entering){
      // Stop protecting an entrant if it has passed its target, even when
      // avoidance took it round the outside of a densely occupied corner.
      const inside=item.x>=0&&item.x<=w.width&&item.y>=0&&item.y<=w.height;
      if(inside||(lane.x-item.x)*lane.ux+(lane.y-item.y)*lane.uy<=0)lane.entering=false;
    }
    return;
  }
  const fish=item.type==='fish',turtle=item.type==='turtle';
  const stroke=Math.sin(m.age*.63+m.start);
  const cadence=fish ? (w.tutorial ? .39 : .32+.10*stroke) :
    turtle ? .18+.14*stroke : .81*Math.max(0,Math.sin(m.age*.81+m.start)-.08)**2;
  m.phase+=dt*cadence;
  const swing=m.range*(Math.sin(m.phase)-Math.sin(m.start));
  const x=m.originX+swing;
  const y=m.originY+((fish||turtle) ? m.range*.42*(Math.cos(m.phase)-Math.cos(m.start)) : .18*swing);
  const nx=clamp(x,12,w.width-12),ny=clamp(y,12,w.height-12);
  if(w.tutorial){item.vx=(nx-item.x)/dt;item.vy=(ny-item.y)/dt;item.x=nx;item.y=ny;return;}
  // Follow the tangent even after a detour; never try to recover the
  // entire missed distance in a single tick. A resting shrimp can wait
  // for its next stroke before drifting back to its patch.
  const tangent=m.range*cadence,dx=tangent*Math.cos(m.phase);
  const dy=(fish||turtle)?-.42*tangent*Math.sin(m.phase):.18*dx;
  const follow=(fish||turtle) ? .95 : Math.min(.95,cadence*4);
  const vx=(x===nx?dx:0)+(nx-item.x)*follow,vy=(y===ny?dy:0)+(ny-item.y)*follow;
  const limit=Math.min(turtle?16:fish?29:26,1.32*tangent+1),k=limit/Math.max(limit,Math.hypot(vx,vy));
  const wanted=wildlifeHeading(w,item,vx*k,vy*k);
  const ease=m.age===dt?1:-Math.expm1(-dt*6);
  const speed=Math.hypot(wanted.x,wanted.y);
  if(fish||turtle){
    turnSwimmer(item,speed>.45?Math.atan2(wanted.y,wanted.x):item.angle,turtle?1.3:2.1,dt);
    const ux=Math.cos(item.angle),uy=Math.sin(item.angle);
    // Coast into a reversal instead of sliding backwards while the head
    // is still turning. This changes only a wild animal's own patrol.
    const aimed=Math.max(.31*speed,ux*wanted.x+uy*wanted.y);
    const glide=aimed*ease+Math.hypot(item.vx,item.vy)*(1-ease);
    item.vx=ux*glide;item.vy=uy*glide;
  }else{
    item.vx+=(wanted.x-item.vx)*ease;item.vy+=(wanted.y-item.vy)*ease;
  }
  item.x=clamp(item.x+item.vx*dt,12,w.width-12);item.y=clamp(item.y+item.vy*dt,12,w.height-12);
}
function itemStep(w,dt) {
  if(w.spawnItems && w.time>=w.nextItem) {
    if(w.items.length<7||w.items.length===7&&w.items.some(a=>a.rescue)) enterItem(w);
    w.nextItem=w.time+w.itemInterval*(.8+.4*random(w));
  }
  // A collected swimmer is immediately removed from gameplay while the
  // original rig finishes its last stroke at the point of collection.
  for(const item of w.departingItems){
    const t=clamp((w.time-item.pickedAt)/.56,0,1);
    item.opacity=1-t*t*(3-2*t);
    item.x+=item.vx*dt*(1-t);item.y+=item.vy*dt*(1-t);
  }
  w.departingItems=w.departingItems.filter(item=>item.opacity>0);
  for(const item of w.items) {
    swimItem(w,item,dt);
    if(!item.route&&(w.tutorial||item.crossing||item.type==='shrimp'||!item.swim)){
      const moving=Math.hypot(item.vx,item.vy)>.45;
      if(item.swim)turnSwimmer(item,moving?Math.atan2(item.vy,item.vx):item.angle,
        item.type==='turtle'?1.3:item.type==='shrimp'?3:2.1,dt);
      else if(moving)item.angle=Math.atan2(item.vy,item.vx);
    }
    if(!item.route?.entering && !item.crossing?.entering && touching(w.player,item)){
      if(w.player.inventory.length>=3)cue(w,'inventoryFull',{id:item.id,form:item.type},'inventoryFull',2.5);
      else{
        w.player.inventory.push(item);item.picked=true;item.pickedAt=w.time;
        w.departingItems.push(item);
        event(w,'pickup',{id:item.id,form:item.type,slot:w.player.inventory.length,x:item.x,y:item.y,r:item.r});
      }
    }
  }
  w.items=w.items.filter(i=>{
    const pad=i.crossing?i.r*1.35+32:32;
    return !i.picked && (i.type==='dragon'||i.crossing?.entering||
      (i.x>=-pad && i.y>=-pad && i.x<=w.width+pad && i.y<=w.height+pad));
  });
}
// Small drips of floating ink should not postpone help indefinitely. Measure
// real growth from the previous high-water mark, never from a damage dip.
function offerStalemateDragon(w){
  const state=w.stalemate;
  if(!state || w.time<state.checkAt)return;
  state.checkAt=w.time+1;
  const p=w.player;
  if(p.mass>=state.milestone*1.12){
    state.milestone=p.mass;state.lastGain=w.time;
  }
  const painted=w.painting.fraction;
  if(painted>=state.paintMilestone+.03){
    state.paintMilestone=painted;state.lastGain=w.time;
  }
  if(w.time<DRAGON_RESCUE_START)return;
  const retreated=p.mass<state.milestone*.68 && w.time-state.lastGain>=12;
  if((w.time-state.lastGain<38&&!retreated) || w.time<state.retryAt || w.travel<60)return;
  const item=sendDragonFromBank(w,p,{rescue:true});
  if(!item)return;
  state.retryAt=w.time+65;
  event(w,'dragonArrived',{id:item.id});
}
function tick(w,input,dt) {
  w.player.beforeX=w.player.x;w.player.beforeY=w.player.y;
  for(const e of w.enemies){e.beforeX=e.x;e.beforeY=e.y;}
  w.time+=dt;
  playerStep(w,input,dt);
  const p=w.player,px=p.x,py=p.y,pr=p.r;
  if(p.form!=='ink'||p.formBody)updateFormBody(p,dt);
  adaptLeaves(w,dt);
  for(const l of w.leaves) bank(w,l,l.capacity*dt/30);
  projectileStep(w,dt);drift(w,dt);foods(w);itemStep(w,dt);
  const contacts=new Map();
  enemyContacts(w,dt,contacts);playerContacts(w,dt,contacts);w.contacts=contacts;
  w.largest=0;w.majorRemaining=0;
  for(const e of w.enemies){
    if(e.arena)checkPursuit(w,e);
    w.largest=Math.max(w.largest,e.mass);
    if(isMajorEnemy(e))w.majorRemaining++;
  }
  // Food or a collision can resize or displace the player. Re-project
  // this pose without advancing its animation clock a second time.
  if(p.formBody&&(p.x!==px||p.y!==py||p.r!==pr))updateFormBody(p);
  updatePaintingProgress(w,dt);
  if(p.mass<=EPSILON) {w.status='lost';event(w,'lose');}
  else if(!w.tutorial && p.mass>w.largest && !w.majorRemaining && w.painting.nearlyComplete) {
    w.status='won';event(w,'win');
  }else if(!w.tutorial)offerStalemateDragon(w);
}
export function stepWorld(w,input={},dt=TICK) {
  if(w.status!=='playing' || !Number.isFinite(dt) || dt<=0) return w;
  w.remainder+=Math.min(dt,1);
  while(w.remainder+1e-10>=TICK && w.status==='playing'){
    tick(w,input,TICK);w.remainder=Math.max(0,w.remainder-TICK);
  }
  return w;
}
