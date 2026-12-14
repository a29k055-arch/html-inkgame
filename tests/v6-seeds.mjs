import assert from 'node:assert/strict';
import {TRIAL_LADDER} from '../src-v6/trial-level.mjs';
import {POND_ARTWORKS} from '../src-v6/artworks.mjs';
import {createCamera} from '../src-v6/view.mjs';
import {START_MASS} from '../src-v6/levels-scale.mjs';
import {rivalMass} from '../src-v6/levels-scale.mjs';
import {CAMPAIGN} from '../src-v6/campaign.mjs';
import {LEVELS, TUTORIALS, TRIAL, makeLevel} from '../src-v6/levels.mjs';
import {createWorld,stepWorld} from '../src-v6/sim.mjs';

const radius = mass => 2*Math.sqrt(mass);
const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const count = Number(process.argv[2] || 300);
const countRanges=[[16,20],[20,26],[24,30],[24,32],[28,36],[30,40],[40,46],[43,49],[46,53],[51,58]];
const artworkRatios=POND_ARTWORKS.map(art=>art.width/art.height);
function matchesArtwork(pond,index){
  assert.ok(Math.abs(pond.width/pond.height-artworkRatios[index])<1e-10);
  if(pond.kind==='level')assert.ok(pond.player.mass>START_MASS);
  else assert.equal(pond.player.mass,START_MASS);
}
function checkFirstMeals(pond){
  const edible=pond.enemies.filter(e=>e.mass<pond.player.mass);
  assert.ok(edible.length>=1&&edible.length<=2,'one or two opening catches');
  assert.ok(edible.every(e=>e.mass>=.92*pond.player.mass&&dist(e,pond.player)<350),'close-sized opening rivals in reach');
}
for(const level of [...LEVELS,TRIAL]){
  const layouts=[0,1,2,3].map(seed=>makeLevel(level,seed));
  assert.equal(new Set(layouts.map(w=>w.layoutVariant)).size,4);
  assert.equal(new Set(layouts.map(w=>w.player.x+','+w.player.y)).size,4);
}
function fourCorners(pond){
  const bosses=pond.enemies.filter(e=>e.cornerBoss);
  assert.deepEqual(bosses.map(e=>e.cornerSlot).sort(),['ne','nw','se','sw']);
  for(const e of bosses){
    const u=e.x/pond.width,v=e.y/pond.height;
    const m=pond.kind==='trial'?.25:.2;assert.ok((e.cornerSlot.endsWith('w')?u<m:u>1-m)&&(e.cornerSlot.startsWith('n')?v<m:v>1-m));
    assert.ok(e.mass>=pond.player.mass*18);
  }
}
assert.equal(LEVELS.length,POND_ARTWORKS.length);
for(const lang of ['zh','ja','en']){
  assert.equal(new Set(LEVELS.map(m=>m.subtitle[lang])).size,LEVELS.length);
}
assert.ok(makeLevel('level-1').player.mass>2*makeLevel('level-18').player.mass);
// Check the selected current and first interactions at actual camera scale.
for(const level of LEVELS){
  const plan=CAMPAIGN[level.index];
  const ladder=[101,163];
  while(ladder.at(-1)<1000000)ladder.push(ladder.at(-1)+ladder.at(-2));
  const allowed=new Set(ladder.map(m=>rivalMass(Math.round(m*plan.start/START_MASS))));
  const sample=makeLevel(level,0);
  if(!plan.hunters){
    const ordinary=sample.enemies.filter(e=>!['first-blue','second-blue','opening-turn'].includes(e.id));
    assert.ok(ordinary.every(e=>allowed.has(e.mass)),level.id+' uses Fibonacci mass tiers');
  }else{
    const hunters=sample.enemies.filter(e=>e.huntSpeed);
    assert.equal(hunters.length,plan.hunters);
    assert.equal(new Set(sample.enemies.map(e=>e.personality).filter(Boolean)).size,9);
    assert.equal(sample.speed,Math.round(plan.pace*1.12)*.88);
    assert.ok(hunters.every(e=>e.huntSpeed===plan.pace*plan.arena.tempo*.88),
      'Hunters retain pressure but a swimming player can pull clear without firing');
  }
  for(let seed=0;seed<4;seed++){
    const cfg=makeLevel(level,seed),p=cfg.player;
    const pair=cfg.enemies.filter(e=>e.mass<p.mass);
    for(const [width,height] of [[320,568],[568,320],[390,844],[844,390],[1440,900]]){
      const camera=createCamera({clientWidth:width,clientHeight:height}).reset(cfg);
      const lane=cfg.enemies.filter(e=>e.id==='opening-turn'||e.id==='opening-prize');
      if(level.arena)assert.equal(lane.filter(e=>e.personality).length,2);
      for(const e of level.arena?[...pair,...lane]:pair){
        const marginX=width/2-(Math.abs(e.x-camera.x)+radius(e.mass))*camera.scale;
        const marginY=height/2-(Math.abs(e.y-camera.y)+radius(e.mass))*camera.scale;
        assert.ok(marginX>0&&marginY>0,cfg.id+' clipped opening catch: '+e.id+' @ '+width+'×'+height);
      }
    }
  }
}
const firstTide=makeLevel('level-1',0).enemies.slice(0,2);
assert.ok(firstTide[0].vy*firstTide[1].vy<0);
const race=makeLevel('level-2',0);
assert.equal(race.enemies.filter(e=>e.huntSpeed).length,3);
assert.ok(race.enemies.some(e=>e.huntSpeed&&dist(e,race.player)<140));
const third=createWorld(makeLevel('level-3',0));
const twins=third.enemies.filter(e=>e.id.startsWith('twin-gate-'));
const original=twins.map(e=>e.mass);
assert.equal(twins.length,2);
for(let i=0;i<6;i++)stepWorld(third,{},1);
assert.ok(twins.every((e,i)=>e.mass<original[i]),'the two spikes should meet and lose ink');
const fourth=makeLevel('level-4',0);
assert.equal(fourth.enemies.filter(e=>e.huntSpeed).length,4);
assert.ok(fourth.enemies[0].turnRate*fourth.enemies[1].turnRate<0);
// Check the strategies in motion, not just the text on the catalogue.
const quiet=makeLevel('level-3').enemies;
assert.ok(quiet.filter(e=>e.vx||e.vy).length<=quiet.length*.12);
const tide=makeLevel('level-10').enemies.filter(e=>e.school!==undefined);
assert.ok(tide.some(e=>e.vx<0)&&tide.some(e=>e.vx>0));
const eddy=makeLevel('level-8').enemies;
assert.ok(eddy.some(e=>e.turnRate>0)&&eddy.some(e=>e.turnRate<0));
for(const number of [2,4,9,10,12,14,16,17,18]){
  const opening=makeLevel('level-'+number,1);
  const hunters=opening.enemies.filter(e=>e.huntSpeed);
  const w=createWorld(opening);
  let fed=false;
  for(let i=0;i<45&&!fed;i++){
    stepWorld(w,{},1);
    fed=w.enemies.some(e=>e.huntSpeed&&e.mass>hunters.find(h=>h.id===e.id).mass*1.1);
  }
  assert.ok(fed,'no rival fed in '+opening.id);
}
assert.equal(new Set([...LEVELS,...TUTORIALS].map(m=>m.id)).size,LEVELS.length+TUTORIALS.length);
for(const t of TUTORIALS) {
  const initial=makeLevel(t.id,1);
  matchesArtwork(initial,0);
  assert.equal(initial.tutorial,true);
  assert.equal(initial.spawnItems,false);
  assert.ok(initial.player.mass>0);
}
for(const level of LEVELS){
  let leastSurplus=Infinity;
  for(let seed=0;seed<count;seed++){
    const world=makeLevel(level.id,seed);
    assert.deepEqual(world,makeLevel(level.id,seed));
    const enemies=world.enemies;
    const coverage=4*Math.PI*enemies.reduce((total,e)=>total+e.mass,0)/(world.width*world.height);
    assert.ok(coverage>.085,'sparse opening '+level.id+' seed '+seed);
    if(seed===0)matchesArtwork(world,level.index);
    fourCorners(world);
    const [lo,hi]=countRanges[level.index]??[51+Math.min(36,(level.index-9)*4),58+Math.min(36,(level.index-9)*4)];
    assert.ok(enemies.length>=lo && enemies.length<=hi);
    assert.equal(new Set(enemies.map(e=>e.id)).size,enemies.length);
    const p=world.player;
    checkFirstMeals(world);
    const turn=enemies.find(e=>e.id==='opening-turn');
    const pair=enemies.filter(e=>e.mass<p.mass);
    assert.equal(pair.length,2);
    assert.ok(turn.mass>p.mass&&pair.every(e=>p.mass+e.mass>turn.mass),'missing first reversal');
    for(const e of [...pair,turn]){
      assert.ok(Math.max(Math.abs(e.x-p.x),Math.abs(e.y-p.y))<200,'first screen lacks a visible choice');
    }
    // A complete nominal feeding sequence may never deadlock on a mass gap.
    let obtainable=p.mass;
    for(const e of enemies.slice().sort((a,b)=>a.mass-b.mass)){
      assert.ok(obtainable>e.mass,'blocked growth on '+e.id);
      obtainable+=e.mass;
    }
    const largest=Math.max(...enemies.map(e=>e.mass));
    const surplus=p.mass+enemies.reduce((n,e)=>n+e.mass,0)-2*largest;
    assert.ok(surplus>0);
    leastSurplus=Math.min(leastSurplus,surplus);
    for (let i=0;i<enemies.length;i++) {
      const a=enemies[i],r=radius(a.mass);
      assert.ok(Number.isFinite(a.vx)&&Number.isFinite(a.vy)&&a.personality);
      assert.ok(a.x>=r && a.y>=r && a.x<=world.width-r && a.y<=world.height-r);
      assert.ok(dist(a,p)>r+radius(p.mass));
      for(const leaf of world.leaves) assert.ok(dist(a,leaf)>=r+leaf.r);
      for(let j=0;j<i;j++) assert.ok(dist(a,enemies[j])>=r+radius(enemies[j].mass));
    }
  }
  console.log(level.id, count+' reproducible and clear starts', 'minimum starting surplus '+leastSurplus);
}

let trialSurplus=Infinity;
for(let seed=0;seed<count;seed++){
  const pond=makeLevel(TRIAL,seed),p=pond.player,es=pond.enemies;
  assert.deepEqual(pond,makeLevel('trial',seed));
  assert.equal(pond.kind,'trial');
  fourCorners(pond);
  for(const e of es.filter(e=>e.cornerBoss)){
    const corner={x:e.cornerSlot.endsWith('w')?0:pond.width,y:e.cornerSlot.startsWith('n')?0:pond.height};
    assert.ok(dist(e,corner)<radius(e.mass)*1.65,'corner lies within its resident’s ink bloom');
  }
  if(seed===0)matchesArtwork(pond,TRIAL.artworkIndex);
  assert.equal(TRIAL.artworkIndex,0);
  assert.ok(es.length>=50&&es.length<=125,'bounded pond population');
  assert.ok(es.filter(e=>e.mass<p.mass*10).length<=8,'small rivals limited to the growth ladder');
  const totalMass=es.reduce((sum,e)=>sum+e.mass,0);
  const giantMass=es.reduce((sum,e)=>sum+(e.mass>100*p.mass?e.mass:0),0);
  assert.ok(4*Math.PI*totalMass/(pond.width*pond.height)>.45,'silhouettes fill the pond');
  assert.ok(giantMass/totalMass>.84,'large bodies account for most occupied area');
  assert.ok(es.filter(e=>e.mass>=p.mass*40).length>=40,'large silhouettes across the pond');
  assert.ok(es.some(e=>e.major && !e.cornerBoss && e.x>pond.width*.4 && e.x<pond.width*.65));
  assert.ok(es.filter(e=>Math.hypot(e.vx,e.vy)>.2).length>=es.length*.85);
  // Measure silhouettes entering the frame, including the rim of an offscreen giant.
  const inView=e=>Math.max(0,Math.abs(e.x-p.x)-400)**2+Math.max(0,Math.abs(e.y-p.y)-255)**2<=radius(e.mass)**2;
  assert.ok(es.filter(inView).length>=3&&es.filter(inView).length<=8,'readable starting view');
  checkFirstMeals(pond);
  const main=es.filter(e=>!e.id.startsWith('trial-bay-')).sort((a,b)=>a.mass-b.mass);
  const branches=es.filter(e=>e.mass>=p.mass&&e.mass<p.mass+main[0].mass&&dist(e,p)<450);
  assert.ok(branches.some((a,i)=>branches.slice(i+1).some(b=>
    (a.x-p.x)*(b.x-p.x)+(a.y-p.y)*(b.y-p.y)<.5*dist(a,p)*dist(b,p))),'distinct directions after first capture');
  for(let row=0;row<3;row++)for(let col=0;col<3;col++){
    assert.ok(es.some(e=>Math.floor(3*e.x/pond.width)===col&&Math.floor(3*e.y/pond.height)===row&&e.mass>80*p.mass),'large silhouette in each region');
  }
  for(let row=0;row<26;row++)for(let col=0;col<17;col++){
    const centre={x:(col+.5)*pond.width/17,y:(row+.5)*pond.height/26};
    if(pond.leaves.some(leaf=>dist(leaf,centre)<=leaf.r))continue;
    assert.ok(es.some(e=>dist(e,centre)-radius(e.mass)<800),'empty stretch of water');
  }
  const tiers=main.map(e=>e.mass);
  assert.ok(tiers[0]<p.mass&&tiers[1]>p.mass);
  for(let i=2;i<13;i++)assert.equal(tiers[i],tiers[i-1]+tiers[i-2]);
  assert.deepEqual(tiers,TRIAL_LADDER);
  // Each principal meal opens the next rung without needing random drops.
  // Side routes can accumulate the same mass, and every marked adult remains a victory objective.
  let growth=p.mass;
  for(let i=0;i<main.length;i++){
    assert.ok(growth>main[i].mass);
    if(i<11)assert.ok(growth<main[i+1].mass,'next rung already open before the current meal');
    if(i>=13&&i<main.length-1)assert.ok(main[i+1].mass>growth);
    growth+=main[i].mass;
  }
  assert.ok(pond.leaves.every(l=>l.r>=140)&&pond.leaves.some(l=>l.r>=300));
  const first=es.find(e=>e.id==='trial-first-blue');
  assert.ok(first.mass<p.mass&&dist(first,p)<125);
  const ahead=first.x-p.x,across=first.y-p.y;
  for(const danger of es.filter(e=>e.mass>=p.mass)){
    const t=Math.max(0,Math.min(1,((danger.x-p.x)*ahead+(danger.y-p.y)*across)/(ahead**2+across**2)));
    const onRoute={x:p.x+t*ahead,y:p.y+t*across};
    assert.ok(dist(onRoute,danger)>radius(p.mass)+radius(danger.mass)+15,'blocked opening catch');
  }
  assert.ok(Math.floor(pond.width/pond.foodSpacing)*Math.floor(pond.height/pond.foodSpacing)>=3800);

  for(const type of ['fish','shrimp','turtle'])assert.ok(pond.items.some(i=>i.type===type&&dist(i,p)<600));
  for(const [i,e] of es.entries()){
    assert.ok(Number.isFinite(e.vx)&&Number.isFinite(e.vy)&&e.personality);
    const r=radius(e.mass);
    assert.ok(e.x>=r&&e.x<=pond.width-r&&e.y>=r&&e.y<=pond.height-r);
    assert.ok(dist(e,p)>r+radius(p.mass));
    for(const leaf of pond.leaves)assert.ok(dist(leaf,e)>leaf.r+r);
    for(let j=0;j<i;j++)assert.ok(dist(es[j],e)>radius(es[j].mass)+r,'overlapping '+e.id+' / '+es[j].id);
  }
  const masses=es.map(e=>e.mass).sort((a,b)=>b-a);
  assert.ok(masses[1]>=masses[0]/2);
  assert.ok(masses[0]>=400000);
  trialSurplus=Math.min(trialSurplus,p.mass+es.reduce((n,e)=>n+e.mass,0)-2*masses[0]);
}
assert.ok(trialSurplus>0);
console.log('Open pond:',count,'clear starts, opening catches and three accessible forms, minimum surplus',trialSurplus);
