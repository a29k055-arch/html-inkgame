// Repeatable route probes. These are computer pilots, not human play-time estimates.
// node tests/v6-route.mjs [seeds=3] [seconds=750] [levels=all formal stages] [policies=local,direct,idle]
import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {createWorld, stepWorld, useItem, constrainPlayerPoint} from '../src-v6/sim.mjs';

const totalSeeds = Number(process.argv[2] || 3);
const timeLimit = Number(process.argv[3] || 750);
const levels = (process.argv[4] || LEVELS.map(e=>e.index+1).join(',')).split(',').map(id=>id==='trial'?id:Number(id));
const policies=(process.argv[5]||'local,direct,idle').split(',');
const dt = 1 / 30;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function nearestCandidate(world, reach, avoid) {
  const p = world.player;
  let best = null;
  let score = Infinity;
  function consider(target, reward) {
    const distance = Math.max(1, dist(p, target) - p.r - target.r);
    if (distance > reach) return;
    let risk = 0;
    for (const e of avoid) {
      if (dist(e, target) < e.r + p.r * 1.6) risk += 4;
    }
    // Estimate travel versus reward. Fine particles never eclipse a whole edible ball.
    const cost = distance * (1 + risk) / Math.sqrt(Math.max(1, reward));
    if (cost >= score) return;
    score = cost;
    best = target;
  }
  for (const e of world.enemies) if (e.mass < p.mass) consider(e, e.mass);
  for (const d of world.drops) consider(d, d.mass);
  for (const leaf of world.leaves) for (const flower of leaf.flowers) consider(flower, flower.mass);
  return best;
}

function steer(world, target, hazards, speed, hand) {
  const p = world.player;
  let dx = target.x - p.x, dy = target.y - p.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 0.01) return {x:0,y:0,action:false};
  dx /= distance;
  dy /= distance;
  // Choose the nearest forward obstacle, then pass it on a stable side.
  let closest = null, approach = Infinity;
  for (const e of hazards) {
    const ex = e.x - p.x, ey = e.y - p.y;
    const forward = ex * dx + ey * dy;
    if (forward <= 0 || forward > Math.min(distance, e.r + p.r + 115)) continue;
    const clearance = Math.abs(ex * dy - ey * dx);
    if (clearance < e.r + p.r + 10 && forward < approach) {
      approach = forward;
      closest = e;
    }
  }
  if (closest) {
    const sideways = dx * (closest.y - p.y) - dy * (closest.x - p.x);
    const sign = Math.abs(sideways) < 1 ? hand : Math.sign(sideways);
    const turn = 1.8;
    const nx = dx + dy * sign * turn;
    const ny = dy - dx * sign * turn;
    const n = Math.hypot(nx, ny);
    dx = nx/n;
    dy = ny/n;
  }
  return {x:dx * speed, y:dy * speed, action:false};
}

function nextInkPatch(world) {
  const p=world.player,mask=world.painting;
  // Sample at least one point in each of the painting's 16 × 12 regions.
  // A full-grown player can cover several regions in one stroke.
  const step=Math.max(80,p.r*.95),nx=Math.max(16,Math.ceil(world.width/step)),ny=Math.max(12,Math.ceil(world.height/step));
  let best=null,cost=Infinity;
  // Inspect the same painting visible on the minimap; then swim to the chosen
  // mark. A near-complete painting should not strand the pilot at a lotus.
  for(let iy=0;iy<ny;iy++)for(let ix=0;ix<nx;ix++){
    const tile={x:(ix+.5)*world.width/nx,y:(iy+.5)*world.height/ny};
    const alpha=mask.at(tile.x,tile.y);
    if(alpha>.78)continue;
    // The player can swim farther into a corner than along a straight bank.
    const {x,y}=constrainPlayerPoint(world,tile.x,tile.y);
    const distance=Math.hypot(x-p.x,y-p.y);
    if(distance<p.r*.35)continue;
    const score=(distance+p.r)/(1-alpha);
    if(score<cost){cost=score;best={x,y};}
  }
  return best;
}

function run(level, seed, policy) {
  const config = makeLevel(level==='trial'?'trial':'level-' + level, seed);
  const world = createWorld(config);
  assert.ok(world.enemies.length && world.player.mass > 0);
  const p = world.player;
  const radius = level==='trial' && policy==='local' ? 440 : (policy === 'local' ? 0.27 : 2) * Math.min(world.width, world.height);
  const throttle = policy === 'local' ? 0.7 : 1;
  const corners = [[.78,.22],[.78,.78],[.22,.78],[.22,.22],[.5,.5]];
  let corner = seed % corners.length, first = null, eaten = 0, nextScan = 0, nextEvent = 0;
  let input = {x:0,y:0,action:false}, target = null;
  let maxMass = p.mass;
  const milestones={};
  const formsUsed=[],majorWashes=[];
  let paintTarget=null,firstLargest=null,majorCleared=null,coverageAtLastMajor=null,coverageAfterBloom=null;
  while (world.status === 'playing' && world.time < timeLimit) {
    if (policy !== 'idle' && world.time >= nextScan) {
      const hazards = world.enemies.filter(e => e.mass >= p.mass);
      if (!target || !world.enemies.includes(target) || target.mass >= p.mass) target = null;
      const alternative = nearestCandidate(world, radius, hazards);
      if (!target || (alternative && dist(p, alternative) < dist(p, target) * .65)) target = alternative;
      let destination = target;
      if(level==='trial' && p.form==='ink'){
        if(p.inventory.length){const form=p.inventory[0].type;if(useItem(world,0))formsUsed.push(form);}
        else{
          const near=world.items.filter(i=>dist(p,i)<(world.time<15?185:105)).sort((a,b)=>dist(p,a)-dist(p,b))[0];
          if(near)destination=near;
        }
      }
      if(p.mass>world.largest){
        // Once dominant the four remaining large silhouettes can be read on
        // the full map. Finish absorbing one before choosing the next bank.
        const bosses=world.enemies.filter(e=>e.mass>0&&(e.cornerBoss||e.major));
        if(bosses.length){
          if(!bosses.includes(target))target=bosses.reduce((a,b)=>dist(p,a)<dist(p,b)?a:b);
          destination=target;
        }
      }
      if(p.mass>world.largest && !world.enemies.some(e=>e.cornerBoss||e.major||e.mass>p.mass*.035)){
        if(!paintTarget||dist(p,paintTarget)<Math.max(18,p.r*.35))paintTarget=nextInkPatch(world);
        if(paintTarget)destination=paintTarget;
      }
      if (!destination) {
        const [x,y] = corners[corner % corners.length];
        destination = {x:x * world.width, y:y * world.height};
        if (dist(p,destination) < 75) corner++;
      }
      input = steer(world, destination, hazards, throttle, corner % 2 ? -1 : 1);
      nextScan = world.time + .2;
    }
        const previousPaint=world.painting.fraction;
    stepWorld(world,input,dt);
    const events = world.events || [];
    // Some engines keep the whole event log, others emit per-tick. Accept either.
    if (events.length < nextEvent) nextEvent = 0;
    for (let i=nextEvent; i<events.length; i++) {
      if (events[i].type === 'eat' && ['spike','hole'].includes(events[i].target)) {
        eaten++;
        first ??= world.time;
        const e=events[i];
        if(e.major)majorWashes.push({id:e.id,time:+world.time.toFixed(2),before:+previousPaint.toFixed(3)});
      }
    }
    nextEvent = events.length;
    for(const wash of majorWashes){
      if(wash.after===undefined&&(world.time-wash.time>=world.painting.config.bloomDuration||world.status==='won')){
        wash.after=+world.painting.fraction.toFixed(3);
      }
    }
    maxMass = Math.max(maxMass,p.mass);
    for(const mass of [10000,35000,80000,250000])if(maxMass>=mass&&milestones[mass]===undefined)milestones[mass]=+world.time.toFixed(1);
    if(firstLargest===null&&p.mass>world.largest)firstLargest=+world.time.toFixed(1);
    if(majorCleared===null&&world.majorRemaining===0){
      majorCleared=world.time;coverageAtLastMajor=+world.painting.fraction.toFixed(4);
    }
    if(majorCleared!==null&&coverageAfterBloom===null&&
      (world.time-majorCleared>=world.painting.config.bloomDuration||world.status==='won')){
      coverageAfterBloom=+world.painting.fraction.toFixed(4);
    }
    assert.ok(Number.isFinite(world.time) && Number.isFinite(p.mass) && p.mass >= 0);
  }
  const coverageOnWin=+world.painting.fraction.toFixed(4);
  if(world.status==='won'){
    assert.ok(world.player.mass>world.largest);
    assert.ok(world.painting.nearlyComplete);
    assert.ok(!world.enemies.some(e=>e.cornerBoss||e.major));
    // The released game keeps the last ink blossom spreading during its
    // 1.88-second victory shot. Keep that pigment separate from win timing.
    while(world.painting.blooms.length||world.painting.seeps.length)world.painting.update(1/15);
  }
  return {level,seed,policy,status:world.status,elapsed:+world.time.toFixed(1),
    majorWashes,coverage:coverageOnWin,settledCoverage:+world.painting.fraction.toFixed(4),coverageAtLastMajor,coverageAfterBloom,
    secondsAfterLastMajor:majorCleared===null?null:+(world.time-majorCleared).toFixed(1),remainingMajor:world.enemies.filter(e=>e.cornerBoss||e.major).length,firstLargest,firstEnemy:first === null ? null : +first.toFixed(1),eaten,milestones,peak:Math.round(maxMass),
    ...(level==='trial'?{formsUsed,lastThreat:world.events.findLast(e=>e.type==='damage')?.id}:{}),remaining:world.enemies.length,largest:Math.round(world.largest || 0)};
}

for (const level of levels) {
  for (let seed=1; seed<=totalSeeds; seed++) {
    for (const policy of policies) console.log(JSON.stringify(run(level,seed,policy)));
  }
}
