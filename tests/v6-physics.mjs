import assert from 'node:assert/strict';
import './v6-arrivals.mjs';
import './v6-food-supply.mjs';
import './v6-body-pickup.mjs';
import './v6-form-body.mjs';
import './v6-arena.mjs';
import {readFileSync} from 'node:fs';
import {InkCreature,projectPoint} from '../previews/creature-rig/runtime/ink-creature.mjs';
import {HeadFirstPainter,steerCreature} from '../src-v6/creature-painter.mjs';
import {LIVING_VARIANTS} from '../src-v5/game/living-rigs.js';
import {makeLevel} from '../src-v6/levels.mjs';
import {visibleFood} from '../src-v6/food-field.mjs';
import {RIVAL_PROFILES,rivalIntent,wildlifeHeading} from '../src-v6/rival-ai.mjs';
import {createWorld,stepWorld,useItem,spawnItem,spawnEnemy,spawnDrop,radius,playerRadius,DRAGON_RADIUS,canEat,magnetReach,sendDragonFromBank} from '../src-v6/sim.mjs';
const tick=(w,input={},seconds=1)=>{for(let i=0;i<Math.round(seconds*60);i++)stepWorld(w,input,1/60);};
const base=(extra={})=>createWorld({width:1600,height:900,player:{x:500,y:400,mass:100},tutorial:true,spawnItems:false,...extra});
const near=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} differs from ${b}`);
const activate=(w,type)=>{const item=spawnItem(w,{type,x:w.player.x,y:w.player.y});tick(w,{},1/60);assert.ok(useItem(w,0));assert.equal(w.player.activeItem,item);return item;};
const counts={};
function test(name,f){f();counts[name]='pass';}
test('one stalemate dragon swims in from a bank, stays in the pond and is held or used just once',()=>{
  const w=base({tutorial:false,spawnItems:true,nextItem:.2,itemInterval:1.5,items:[{type:'dragon',x:100,y:80}],enemies:[{id:'leader',type:'hole',mass:600,x:1300,y:680}]});
  assert.ok(!w.items.some(i=>i.type==='dragon'));
  tick(w,{x:1,y:0},1);
  tick(w,{},238);
  assert.ok(!w.items.some(i=>i.type==='dragon')&&!w.events.some(e=>e.type==='dragonArrived'));
  w.player.mass*=1.2; // Progress near four minutes postpones the rescue.
  tick(w,{},35);
  assert.ok(!w.items.some(i=>i.type==='dragon'));
  while(!w.events.some(e=>e.type==='dragonArrived')&&w.time<282)tick(w,{},1/60);
  const rescue=w.items.find(i=>i.rescue);assert.ok(rescue);
  assert.ok(rescue.x<0||rescue.y<0||rescue.x>w.width||rescue.y>w.height);
  assert.equal(w.player.form,'ink');w.player.inventory.length=0;
  // Keep it out of the pack while it completes a whole crossing, including
  // a later rescue check and several regular item rolls.
  w.player.inventory.push(...['fish','shrimp','turtle'].map(type=>({type})));
  w.nextItem=w.time+.2;w.itemInterval=1.5;
  let entered=false;
  for(let i=0;i<100*60;i++){
    const x=rescue.x,y=rescue.y;tick(w,{},1/60);
    assert.ok(Math.hypot(rescue.x-x,rescue.y-y)<1.5);
    entered ||= !rescue.route.entering;
    assert.equal(w.items.filter(i=>i.type==='dragon').length,1);
    assert.ok(w.items.includes(rescue));
  }
  assert.ok(entered);w.player.inventory.length=0;w.player.x=rescue.x;w.player.y=rescue.y;
  tick(w,{},1/60);assert.ok(w.player.inventory.includes(rescue));
  assert.equal(spawnItem(w,{type:'dragon',x:20,y:30}),null);
  assert.ok(useItem(w,w.player.inventory.indexOf(rescue)));
  assert.equal(spawnItem(w,{type:'dragon',x:20,y:30}),null);
  assert.equal(w.player.form,'dragon');near(w.player.r,DRAGON_RADIUS);assert.ok(rescue.r>DRAGON_RADIUS);
  near(playerRadius(25000,'dragon'),DRAGON_RADIUS);assert.equal(w.events.filter(e=>e.type==='dragonArrived').length,1);
});
test('all ten rigs turn the head before the body while the turtle shell holds its joints',()=>{
  for(const ids of Object.values(LIVING_VARIANTS)){
    for(const id of ids){
      const url=new URL('../previews/creature-rig/'+id+'/rig.json',import.meta.url);
      const rig=JSON.parse(readFileSync(url,'utf8'));
      const c=new InkCreature(rig,{length:100,speed:0});
      c.layers=rig.layers.map(layer=>({...layer,anchor:projectPoint(c.sourceCurve,...layer.pivot)}));
      const actor={aim:{x:1,y:0}};
      steerCreature(c,actor);
      const legs=c.layers.filter(l=>l.kind==='leg');
      const jointSpan=()=>{
        const a=c.layerTransform(legs[0]),b=c.layerTransform(legs[1]);
        return Math.hypot(a.x-b.x,a.y-b.y);
      };
      const turtle=c.species==='turtle',before=turtle?jointSpan():0;
      actor.aim.x=-1;
      for(let i=0;i<6;i++)c.update(1/60);
      if(c.species==='shrimp'){
        assert.ok(c.shrimpTurnProgress>0&&c.presentationWidth<1,id+' should begin its side-on flip');
        for(let i=0;i<45;i++)c.update(1/60);
        assert.equal(c.facing,-1,id+' must mirror when moving left');
        const underside=c.mapPoint(.35,-.08),back=c.mapPoint(.35,.08);
        assert.ok(underside.y>back.y,id+' underside must remain below its back');
        actor.aim.x=0;actor.aim.y=-1;
        for(let i=0;i<60;i++)c.update(1/60);
        assert.ok(Math.abs(c.inclination)<=.56,id+' should retain its upright side profile');
        continue;
      }
      const minimum=turtle?.14:c.species==='fish'?.45:.17;
      assert.ok(Math.abs(c.heading)>minimum,id+' head should already be turning');
      if(c.species==='dragon')assert.ok(Math.abs(c.heading)<.46,id+' head should ease into a reversal');
      assert.ok(Math.abs(c.angleAt(c.time-.20))<.1,id+' rear should still follow the earlier course');
      if(turtle){
        near(jointSpan(),before,.001);
        assert.ok(Math.abs(c.neckTurn)>.1&&Math.abs(c.neckTurn)<=.48);
      }
      actor.aim.x=0;actor.aim.y=-1;
      for(let i=0;i<(turtle?180:90);i++)c.update(1/60);
      assert.ok(Math.sin(c.heading)<-.99,id+' must face vertically');
    }
  }
});
test('dragon straightens at speed and lets the tail follow a corner for both player detail and world rigs',()=>{
  const rig=JSON.parse(readFileSync(new URL('../previews/creature-rig/dragon_04/rig.json',import.meta.url),'utf8'));
  for(const detail of [false,true]){
    const c=new InkCreature(rig,{length:100,speed:0}),actor={aim:{x:1,y:0}};
    c.v5PlayerDetail=detail;steerCreature(c,actor);
    function bounds(){
      const xs=c.pose.map(v=>v[0]),ys=c.pose.map(v=>v[1]);
      return {width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
    }
    for(let i=0;i<145;i++){c.setInput(1,0);c.update(1/60);}
    const straight=bounds();
    assert.ok(straight.width>98&&straight.height<7,JSON.stringify(straight));
    actor.aim={x:0,y:1};
    let previousRate=0;
    for(let i=0;i<19;i++){
      const old=c.heading;c.setInput(0,1);c.update(1/60);
      assert.ok(Math.abs(c.heading-old)<=4.6/60+1e-6);
      assert.ok(Math.abs(previousRate-c.angularVelocity)<1.1);previousRate=c.angularVelocity;
    }
    const bend=bounds(),nose=c.pose[1],tip=c.pose.at(-1),tail=c.pose.at(-2);
    assert.ok(Math.abs(nose[1]-c.y)>Math.abs(nose[0]-c.x));
    assert.ok(Math.abs(tip[0]-tail[0])>Math.abs(tip[1]-tail[1]));
    assert.ok(bend.width>40&&bend.height>18,JSON.stringify(bend));
    for(let i=0;i<140;i++){c.setInput(0,1);c.update(1/60);}
    const settled=bounds();assert.ok(settled.height>98&&settled.width<7,JSON.stringify(settled));
    for(let frame=0;frame<90;frame++){
      actor.aim={x:(frame%2?1:-1)*.015,y:-1};
      const oldRate=c.angularVelocity;c.update(1/60);
      assert.ok(Math.abs(c.angularVelocity-oldRate)<=40/60+1e-7);
      let previous;
      for(let j=1;j<c.pose.length;j++){
        const [x,y]=c.pose[j],last=c.pose[j-1],tangent=Math.atan2(y-last[1],x-last[0]);
        if(j>1)assert.ok(Math.abs(Math.atan2(Math.sin(tangent-previous),Math.cos(tangent-previous)))<=5.4/(c.pose.length-1)+1e-7);
        previous=tangent;
      }
    }
  }
});
test('fish and dragon respond to rapid reversals without yaw chatter, body folds or local translation',()=>{
  for(const [species,id,limit,acceleration] of [['fish','fish_04',5.6,75],['dragon','dragon_04',4.25,52]]){
    const rig=JSON.parse(readFileSync(new URL('../previews/creature-rig/'+id+'/rig.json',import.meta.url),'utf8'));
    const w=base({width:10000,height:10000});activate(w,species);
    const c=new InkCreature(rig,{length:100,speed:100}),actor={id:'human',aim:{x:1,y:0}};
    c.v5PlayerDetail=species==='dragon';steerCreature(c,actor);
    let previousRate=0;
    for(let i=0;i<300;i++){
      const target=i<25?0:i<100?Math.PI+(i%2?.015:-.015):i<160?Math.PI/2:i<220?-Math.PI/2:0;
      const p=w.player,old=p.angle;
      tick(w,{x:Math.cos(target),y:Math.sin(target)},1/60);
      const rate=(p.angle-old)*60;
      assert.ok(Math.abs(rate)<=limit+1e-7);assert.ok(Math.abs(rate-previousRate)<=acceleration/60+1e-7);
      previousRate=rate;
      actor.aim={x:Math.cos(p.angle),y:Math.sin(p.angle)};
      c.setInput(actor.aim.x,actor.aim.y);c.update(1/60);
      near(c.x,0);near(c.y,0);
      let prior;
      for(let j=1;j<c.pose.length;j++){
        const [x,y]=c.pose[j],a=c.pose[j-1],theta=Math.atan2(y-a[1],x-a[0]);
        if(prior!==undefined)assert.ok(Math.abs(Math.atan2(Math.sin(theta-prior),Math.cos(theta-prior)))<=6.4/(c.pose.length-1)+1e-6);
        prior=theta;
      }
      if(i===99)assert.ok(Math.cos(p.angle)<-.98,'Responsive completion of a 180-degree turn');
    }
    assert.ok(Math.cos(c.heading)>.97,'Rendered head catches up with the last turn');
  }
});
test('distant straight swimmers use animated frames, turns use the articulated rig',()=>{
  const painter=Object.create(HeadFirstPainter.prototype);
  painter.clock=.54;painter.camera={scale:.28};
  const canvas={width:180,height:70},frames=Array.from({length:48},()=>({canvas}));
  const q={species:'fish',scale:.64,visible:true,asset:{npcAtlas:{bounds:{w:320,h:90},seconds:2,frames}},
    creature:{time:1,bentUntil:.9}};
  const e={id:'distant-fish'};
  const a=painter.atlasFrame(q,e);assert.ok(a&&a.fraction>0);
  painter.clock+=1/60;
  const b=painter.atlasFrame(q,e);assert.ok(b.index+b.fraction>a.index+a.fraction);
  q.creature.bentUntil=1.5;assert.equal(painter.atlasFrame(q,e),null);
  q.creature.bentUntil=.9;
  painter.camera.scale=2;
  assert.equal(painter.atlasFrame(q,e),null);
});
test('overlapping visible body circles collects once and the same rig fades in the water',()=>{
  const w=base(),p=w.player;
  const item=spawnItem(w,{type:'fish',x:p.x+p.r+14,y:p.y,r:13});
  tick(w,{},1/60);
  assert.equal(p.inventory.length,0,'Separated body circles cannot collect the animal');
  item.x=p.x+p.r+item.r-.1;
  tick(w,{},1/60);
  assert.equal(p.inventory[0],item);
  assert.equal(w.items.length,0);
  assert.equal(w.departingItems[0],item);
  tick(w,{},.26);
  assert.ok(item.opacity>.3 && item.opacity<.8);
  assert.equal(p.inventory.length,1);
  tick(w,{},.34);
  assert.equal(w.departingItems.length,0);
});
test('fish patrol their pool while shrimp pause and keep a shallow swimming angle',()=>{
  const w=base({tutorial:false,enemies:[{type:'hole',x:1240,y:760,mass:950}]});
  const fish=spawnItem(w,{type:'fish',x:260,y:620}),shrimp=spawnItem(w,{type:'shrimp',x:920,y:270});
  let swimming=0,resting=0,fishDistance=0,shrimpDistance=0;
  for(let i=0;i<1200;i++){
    tick(w,{},1/60);
    const speed=Math.hypot(fish.vx,fish.vy),slow=Math.hypot(shrimp.vx,shrimp.vy);
    if(speed>4)swimming++;if(slow<1)resting++;
    assert.ok(speed<30&&slow<27);
    assert.ok(Math.abs(shrimp.vy)<=Math.abs(shrimp.vx)*.20+.001);
    fishDistance+=speed/60;shrimpDistance+=slow/60;
  }
  assert.equal(swimming,1200);assert.ok(resting>600);
  assert.ok(fishDistance>shrimpDistance*2);
});
test('all ten V5 appearances persist from the swimming pickup into the active player',()=>{
 const w=base({seed:42,tutorial:false,spawnItems:false,enemies:[{type:'hole',x:1200,y:800,mass:900}]});
 const originalRng=w.rng,seen=new Set();
 for(const [type,rigs] of Object.entries(LIVING_VARIANTS)){
  for(let i=0;i<rigs.length;i++){
   const item=spawnItem(w,{type,x:w.player.x,y:w.player.y});
   assert.equal(item.rigId,rigs[(42+i)%rigs.length]);seen.add(item.rigId);
   const rigAtArrival=item.rigId;
   tick(w,{},1/60);assert.equal(w.player.inventory[0],item);
   assert.ok(useItem(w,0));assert.equal(w.player.activeItem.rigId,rigAtArrival);
   tick(w,{},type==='dragon'?10:7);assert.equal(w.player.form,'ink');
  }
  const tutorial=base({seed:93});
  assert.equal(spawnItem(tutorial,{type}).rigId,rigs[0]);
  assert.equal(spawnItem(base(),{type,rigId:rigs.at(-1)}).rigId,rigs.at(-1));
 }
 assert.equal(seen.size,10);assert.equal(w.rng,originalRng);
});
test('red spike equal losses, black hole transfer, equality rules',()=>{
 for(const type of ['spike','hole']) {
  const w=base({enemies:[{type,x:550,y:400,mass:225}]});
  tick(w,{x:1},1);
  const spent=100-w.player.mass;assert.ok(spent>5);
  near(w.enemies[0].mass,225+(type==='hole'?spent:-spent));
 }
 const w=base({enemies:[{type:'hole',x:538,y:400,mass:100}]});
 assert.equal(canEat(w.player,w.enemies[0]),false);tick(w,{x:1});near(w.player.mass,100);
});
test('a shrinking player loses contact with a stationary black hole and can steer back into it',()=>{
 for(const hz of [30,60,120]){
  const w=base({enemies:[{id:'drain',type:'hole',x:550,y:400,mass:225}]});
  const p=w.player,hole=w.enemies[0],startX=p.x;
  for(let i=0;i<2*hz;i++){
   const oldPlayer=p.mass,oldHole=hole.mass;
   stepWorld(w,{},1/hz);
   near(oldPlayer-p.mass,hole.mass-oldHole);near(p.mass+hole.mass,325);
   near(p.r,radius(p.mass));near(hole.r,radius(hole.mass));
  }
  near(p.x,startX);assert.ok(p.mass<100 && p.mass>99);
  assert.ok(Math.hypot(p.x-hole.x,p.y-hole.y)>p.r+hole.r);
  const resting=hole.mass;tick(w,{},.8);near(hole.mass,resting);
  tick(w,{x:1},.4);assert.ok(hole.mass>resting+5);
  near(100-p.mass,hole.mass-225);
  tick(w,{x:-1},.75);
  const afterRetreat=hole.mass,lastContact=hole.absorption.lastAt;
  tick(w,{},.75);near(hole.mass,afterRetreat);near(lastContact,hole.absorption.lastAt);
  assert.ok(w.time-lastContact>.7);
 }
 const outside=base({enemies:[{type:'hole',x:550.2,y:400,mass:225}]});
 tick(outside,{},2);near(outside.player.mass,100);assert.equal(outside.enemies[0].absorption,undefined);
});
test('unmagnetized rivals drift independently of player input and stay on their course during overlap',()=>{
 const go=input=>{
   const w=base({enemies:[{id:'prey',type:'spike',mass:40,x:507,y:400,vx:2,vy:1},{id:'threat',type:'hole',mass:240,x:690,y:400,vx:-1,vy:2}]});
   tick(w,input,.2);return w;
 };
 const still=go({}),swim=go({y:1});
 assert.ok(swim.player.y-still.player.y>5);
 for(let i=0;i<2;i++){near(still.enemies[i].x,swim.enemies[i].x);near(still.enemies[i].y,swim.enemies[i].y);}
 near(swim.enemies[0].x,507.4);near(swim.enemies[0].y,400.2);
});
test('a blue rival transfers gradually, keeps partial losses and blooms only upon completion',()=>{
 for(const type of ['spike','hole']){
   const w=base({enemies:[{id:'food',type,x:510,y:400,mass:40}]});
   const p=w.player,e=w.enemies[0];
   tick(w,{},.10);
   assert.ok(e.mass>0 && e.mass<40);near(p.mass+e.mass,140);
   assert.ok(!w.events.some(x=>x.type==='eat'));
   p.x=350;const partial=e.mass;
   tick(w,{},1);near(e.mass,partial);near(p.mass+e.mass,140);
   p.x=e.x;tick(w,{},2);
   near(p.mass,140);assert.equal(w.enemies.length,0);
   const meals=w.events.filter(x=>x.type==='eat');
   assert.equal(meals.length,1);near(meals[0].mass,40);near(meals[0].r,radius(40));
 }
});
test('winning requires live mass leadership, the major rivals and a broadly revealed painting',()=>{
 const cfg={tutorial:false,player:{x:500,y:400,mass:100},enemies:[{id:'lead',type:'hole',x:900,y:400,mass:135}]};
 const w=base(cfg);tick(w,{},.2);
 assert.equal(w.status,'playing');
 spawnDrop(w,{mass:50,x:500,y:400});tick(w,{},.2);
 near(w.player.mass,150);assert.equal(w.status,'playing');assert.ok(w.painting.fraction<.85);
 w.painting.fill(.78);tick(w,{},1/60);assert.equal(w.status,'playing');
 w.painting.fill(.82);tick(w,{},1/60);assert.equal(w.status,'won');
 assert.equal(w.events.filter(e=>e.type==='win').length,1);
 const second=base(cfg);second.painting.fill(.9);tick(second,{},.2);
 assert.equal(second.status,'playing');
 spawnDrop(second,{mass:50,x:500,y:400});tick(second,{},.2);
 assert.equal(second.status,'won');
 const gated=base({tutorial:false,enemies:[{id:'last',type:'spike',mass:40,x:650,y:400,cornerBoss:true,cornerSlot:'ne'},
   {id:'small',type:'hole',mass:9,x:1200,y:400}]});
 gated.painting.fill(.92);tick(gated,{},.2);
 assert.equal(gated.majorRemaining,1);assert.equal(gated.status,'playing');
 gated.player.x=650;tick(gated,{},.1);
 assert.equal(gated.status,'playing');assert.ok(gated.enemies[0].absorbedByPlayer>0);
 tick(gated,{},2);assert.equal(gated.majorRemaining,0);assert.equal(gated.status,'won');
 assert.equal(gated.enemies[0].id,'small');
 const finalMeal=gated.events.find(e=>e.type==='eat' && e.major);
 assert.equal(finalMeal.cornerSlot,'ne');near(finalMeal.mass,40);
 const t=base({tutorial:false,enemies:[{type:'spike',x:900,y:400,mass:125},{type:'hole',x:1200,y:400,mass:120}]});
 spawnDrop(t,{mass:20,x:1200,y:400});tick(t,{},1/60);near(t.largest,140);
});
test('an enemy consuming the last marked rival inherits it until the player finishes the successor',()=>{
 for(const type of ['spike','hole']){
   const w=base({tutorial:false,enemies:[
     {id:'corner',type:'spike',x:900,y:400,mass:10,cornerBoss:true,cornerSlot:'nw'},
     {id:'successor',type,x:899,y:400,mass:60}]});
   w.painting.fill(.92);
   const [initial,successor]=w.enemies;
   for(let i=0;i<900&&w.enemies.length>1;i++){
     successor.vx=8*Math.sign(initial.x-successor.x);tick(w,{},1/60);
   }
   assert.deepEqual(w.enemies.map(e=>e.id),['successor']);
   assert.equal(w.status,'playing');assert.equal(w.majorRemaining,1);
   assert.equal(successor.cornerSlot,'nw');assert.ok(successor.major);
   successor.vx=0;w.player.x=successor.x;w.player.y=successor.y;tick(w,{},2);
   assert.equal(w.status,'won');assert.equal(w.majorRemaining,0);
 }
});
test('same-type enemy loss, opposite-type transfer',()=>{
 for(const type of ['spike','hole']) {
 const w=base({enemies:[{type,x:900,y:400,mass:175},{type,x:920,y:400,mass:100}]});tick(w);
 near(w.enemies[0].mass,165);near(w.enemies[1].mass,90);
 }
 const w=base({enemies:[{type:'hole',x:900,y:400,mass:200},{type:'spike',x:920,y:400,mass:100}]});tick(w);
 near(w.enemies[0].mass,219);near(w.enemies[1].mass,81);
});
test('normal motion free; jet meters small droplets, transfers impulse and conserves all ink',()=>{
 const w=base({enemies:[{type:'spike',x:436,y:400,mass:160}]});
 tick(w,{x:1},.3);near(w.player.mass,100);w.player.x=500;w.player.y=400;w.player.vx=0;
 tick(w,{action:true});assert.ok(w.player.mass>=93 && w.player.mass<=96);
 assert.ok(w.events.some(e=>e.type==='push'&&e.source==='spray'));
 tick(w,{},1);near(w.player.mass+w.enemies[0].mass+w.drops.reduce((n,d)=>n+d.mass,0),260);
});
test('larger bodies launch the same edible flakes at a gently higher rate',()=>{
 function sample(mass){
   const w=base({seed:19,width:12000,height:4000,player:{x:2500,y:2000,mass}});
   const shots=new Map();
   for(let i=0;i<180;i++){
     tick(w,{x:1,action:true},1/60);
     for(const shot of w.shots)shots.set(shot.id,{mass:shot.mass,r:shot.r,speed:Math.hypot(shot.vx,shot.vy),range:Math.hypot(shot.vx,shot.vy)*shot.lifetime,thrust:shot.thrust});
   }
   const first=shots.values().next().value;
   assert.ok(first && first.mass>0 && first.r>0);
   for(const shot of shots.values()){near(shot.mass,first.mass);near(shot.r,first.r);}
   return {first,count:shots.size};
 }
 const small=sample(100),large=sample(9000);
 near(small.first.mass,large.first.mass);near(small.first.r,large.first.r);
 assert.ok(large.first.speed>small.first.speed*1.4 && large.first.range>small.first.range*1.4);
 assert.ok(large.first.thrust>small.first.thrust*2);
 assert.ok(large.count>small.count && large.count<1.55*small.count);
});
test('bubbles have zero mass and recoil; transformations release-gated',()=>{
 const w=base({enemies:[{type:'hole',x:590,y:400,mass:225}]});
 activate(w,'fish');near(w.player.r,17);const x=w.player.x;
 tick(w,{action:true},1);near(w.player.x,x);near(w.player.mass,100);assert.equal(w.drops.length,0);assert.ok(w.enemies[0].x>590);
 tick(w,{action:true},11.2);assert.equal(w.player.form,'ink');near(w.player.mass,100);
 tick(w,{},.1);tick(w,{action:true},.5);assert.ok(w.player.mass<100);
});
test('shrimp pulls edible rivals harder; motes stay faster and red enemies are untouched',()=>{
 for(const form of ['shrimp','dragon']){
 const w=base();activate(w,form);const reach=w.player.r+80;
 const b=spawnEnemy(w,{type:'hole',mass:20,x:500,y:400-reach});
 const red=spawnEnemy(w,{type:'hole',mass:110,x:500,y:400+reach});
 const d=spawnDrop(w,{mass:2,x:500+reach,y:400});
 tick(w,{},.1);assert.ok(500+reach-d.x>(b.y-(400-reach))*5,'In open water ink moves much faster than rivals');
 tick(w,{},.2);assert.ok(b.y>400-reach);near(red.y,400+reach);
 const pull=b.y-(400-reach);
 assert.ok(form==='shrimp'?pull>13:pull<7,'Only shrimp gains stronger rival pull');
 assert.ok(!w.drops.includes(d),'Loose ink reaches the player before the rival');
 if(form==='dragon'){tick(w,{},9.5);assert.equal(w.player.form,'dragon');tick(w,{},.4);assert.equal(w.player.form,'ink');}
 }
 for(const type of ['spike','hole']){
   const pull=mass=>{
     const w=base();activate(w,'shrimp');const e=spawnEnemy(w,{type,mass,x:635,y:400});
     tick(w,{},.5);return 635-e.x;
   };
   assert.ok(pull(12)>pull(75)*1.8);near(pull(100),0);near(pull(130),0);
 }
});
test('turtle and larger dragon protect both sides; turtle voluntary ink spends',()=>{
 for(const form of ['turtle','dragon'])for(const type of ['spike','hole']) {
 const w=base();activate(w,form);near(w.player.r,playerRadius(100,form));const e=spawnEnemy(w,{type,x:545,y:400,mass:225});
 tick(w,{x:1});near(w.player.mass,100);near(e.mass,225);
 if(form==='turtle'){tick(w,{action:true},.3);assert.ok(w.player.mass<100);}
 }
});
test('one ink ledger on leaf, delayed droplets on water, natural bloom limit and harvesting',()=>{
 const w=base({leaves:[{id:'l',x:500,y:400,r:125,stored:26}]});
 tick(w,{action:true},1);tick(w,{},.1);
 assert.ok(w.events.some(e=>e.type==='store'));assert.ok(w.events.some(e=>e.type==='bloom'));
 assert.equal(w.drops.length,0);assert.equal(w.leaves[0].flowers.length,1);
 const f=w.leaves[0].flowers[0],old=w.player.mass;w.player.x=f.x;w.player.y=f.y;
 tick(w,{},1/60);near(w.player.mass,old+30,.001);assert.equal(w.leaves[0].flowers.length,0);
 w.player.x=100; w.player.y=100;tick(w,{},100);assert.equal(w.leaves[0].flowers.length,3);near(w.leaves[0].stored,0);
 const t=base({leaves:[{x:500,y:400,r:125,flowers:3}]});tick(t,{action:true},.5);tick(t,{},.6);
 assert.equal(t.leaves[0].flowers.length,3);assert.ok(t.drops.length>0);
});
test('all three blossoms grow outside the painted pad and can be reached even by a bank',()=>{
 for(const [x,y] of [[500,400],[85,85],[1515,815]]){
   const w=base({leaves:[{x,y,r:80,flowers:3}]}),leaf=w.leaves[0];
   assert.equal(leaf.flowers.length,3);
   for(const [i,f] of leaf.flowers.entries()){
     const petalRadius=f.r*1.225,distance=Math.hypot(f.x-x,f.y-y);
     assert.ok(distance>=leaf.r && distance<leaf.r+petalRadius*1.9);
     assert.ok(f.x>=petalRadius && w.width-f.x>=petalRadius);
     assert.ok(f.y>=petalRadius && w.height-f.y>=petalRadius);
     for(const other of leaf.flowers.slice(i+1))assert.ok(Math.hypot(f.x-other.x,f.y-other.y)>=f.r);
   }
   while(leaf.flowers.length){
     const f=leaf.flowers[0],old=w.player.mass,count=leaf.flowers.length;
     w.player.x=f.x;w.player.y=f.y;
     tick(w,{},1/60);
     assert.ok(!leaf.flowers.includes(f));
     near(w.player.mass-old,(count-leaf.flowers.length)*f.mass);
   }
 }
});
test('inventory bounded, edible ink cannot credit player and enemy twice',()=>{
 const w=base();for(const type of ['shrimp','fish','turtle','dragon'])spawnItem(w,{type,x:500,y:400});
 tick(w,{},1/60);assert.equal(w.player.inventory.length,3);assert.equal(w.items.length,1);
 const q=base();spawnEnemy(q,{type:'spike',mass:25,x:511,y:400});spawnDrop(q,{x:506,y:400,mass:3});
 tick(q,{},1/60);assert.ok(q.player.mass>103 && q.player.mass<128);assert.equal(q.drops.length,0);
 near(q.player.mass+q.enemies[0].mass,128);tick(q,{},2);near(q.player.mass,128);
});
test('30, 60 and 120 Hz replays agree',()=>{
 function run(hz){const w=base();for(let i=0;i<3*hz;i++)stepWorld(w,{x:.1,y:.8,action:i<hz},1/hz);
  return [w.player.mass,w.player.x,w.player.y,w.drops.length,w.time];}
 const expected=run(60);for(const hz of [30,120])run(hz).forEach((v,i)=>near(v,expected[i]));
});
test('fish reverts in place between rivals and contact damage resumes',()=>{
 const w=base();activate(w,'fish');
 spawnEnemy(w,{type:'spike',mass:225,x:600,y:352.5});
 spawnEnemy(w,{type:'hole',mass:225,x:600,y:447.5});
 // Feather the stick to brake inside the opening before the fish form expires.
 for(let i=0;i<180;i++)tick(w,{x:Math.max(-1,Math.min(1,(600-w.player.x)*.025-w.player.vx*.003))},1/60);
 tick(w,{},.6);
 assert.ok(Math.abs(w.player.x-600)<2.5);near(w.player.r,17);
 const x=w.player.x;
  tick(w,{},3.6);
 assert.equal(w.player.form,'ink');near(w.player.x,x,.1);
 assert.ok(w.player.mass<100);near(w.player.r,radius(w.player.mass));
 for(const e of w.enemies)assert.ok(Math.hypot(e.x-w.player.x,e.y-w.player.y)<e.r+w.player.r);
});
test('leaf edge protects the player, outside jet deposits only once, full leaf spills',()=>{
 const w=base({leaves:[{x:427,y:400,r:75}],enemies:[{x:532,y:400,type:'hole',mass:225}]});
 tick(w,{},1);near(w.player.mass,100);near(w.enemies[0].mass,225);
 const q=base({player:{x:610,y:400,mass:100},leaves:[{x:500,y:400,r:80}]});
 tick(q,{action:true},.4);tick(q,{},.6);assert.ok(q.events.some(e=>e.type==='store'));
 near(q.player.mass+q.leaves[0].stored-q.time+q.drops.reduce((s,d)=>s+d.mass,0),100);
});
test('paid ink fans out as individual polygons and retains the same mass when it settles',()=>{
 const w=base({seed:73}),seen=new Map(),times=[];
 for(let i=0;i<240;i++){
  tick(w,{action:true},1/60);
  for(const s of w.shots)if(!seen.has(s.id)){seen.set(s.id,{...s});times.push(w.time);}
 }
 const shots=[...seen.values()],angles=shots.map(s=>Math.atan2(s.dy,-s.dx)*180/Math.PI);
 assert.ok(Math.min(...angles)<-10 && Math.max(...angles)>10);
 assert.ok(angles.every(a=>Math.abs(a)<=17.01));
 const flight=shots.map(s=>Math.hypot(s.vx,s.vy)*s.lifetime);
 assert.ok(Math.min(...flight)<60 && Math.max(...flight)>85 && Math.max(...flight)<114);
 assert.equal(new Set(shots.map(s=>s.shape)).size,4);
 assert.ok(Math.max(...shots.map(s=>Math.hypot(s.vx,s.vy)))-Math.min(...shots.map(s=>Math.hypot(s.vx,s.vy)))>70);
 assert.ok(new Set(times.slice(1).map((t,i)=>Math.round((t-times[i])*60))).size>=4);
 tick(w,{},1.5);
 near(w.player.mass+w.drops.reduce((n,d)=>n+d.mass,0),100);
 assert.equal(new Set(w.drops.map(d=>d.shape)).size,4);
 const f=base({seed:73});activate(f,'fish');const directions=[];
 for(let i=0;i<240;i++){
  tick(f,{action:true},1/60);
  for(const s of f.shots)directions.push(Math.atan2(s.dy,s.dx)*180/Math.PI);
 }
 assert.ok(Math.min(...directions)<-4 && Math.max(...directions)>4);
 assert.ok(directions.every(a=>Math.abs(a)<=9.01));
 near(f.player.mass,100);near(f.player.x,500);
});
test('dense pond ink is edible, local, shared by both sides and safe to harvest once',()=>{
 const w=createWorld(makeLevel('level-1',37)),field=w.foodField;
 assert.ok(field.count>2200);
 const nearby=[...visibleFood(field,w.player.x-245,w.player.y-245,w.player.x+245,w.player.y+245)];
 assert.ok(nearby.length>=26);
 assert.equal(new Set(nearby.map(d=>d.shape)).size,4);
 const far=field.slots[0],atRest={x:far.x,y:far.y,rot:far.rot};
 field.time=4;
 const [drifting]=visibleFood(field,0,0,field.cw,field.ch);
 assert.equal(drifting,far);
 assert.ok(Math.hypot(far.x-atRest.x,far.y-atRest.y)>.25);
 assert.notEqual(far.rot,atRest.rot);
 field.time=w.time;
 assert.ok(nearby.every(d=>d.r>=4.4&&d.r<=8.7));
 const d=nearby.find(d=>d.r>6.5&&Math.hypot(d.x-w.player.x,d.y-w.player.y)>100),before=w.player.mass;
 // Touch just inside the enlarged rim, beyond the old 5-unit field query.
 w.player.x=d.x-w.player.r-d.r+.25;w.player.y=d.y;tick(w,{},1/60);
 assert.equal(field.slots[d.slot],null);
 assert.ok(w.player.mass>=before+d.mass);
 assert.equal(w.events.filter(e=>e.id===d.id && e.type==='eat').length,1);
 assert.equal(base().foodField,null);
});
test('keyboard turns are rounded and both controls coast along their actual release tangent',()=>{
 const w=base();
 tick(w,{x:1,keyboard:true},1);tick(w,{y:1,keyboard:true},.1);
 assert.ok(w.player.vx>35 && w.player.vy>35);
 const bearing=Math.atan2(w.player.vy,w.player.vx);
 near(w.player.angle,bearing);
 for(const keyboard of [true,false]){
   const t=base();
   tick(t,{x:1,keyboard},1);tick(t,{y:1,keyboard},.05);
   const {x,y,vx,vy}=t.player,entry=Math.hypot(vx,vy);
   tick(t,{keyboard},1);
   const dx=t.player.x-x,dy=t.player.y-y;
   near(dx*vy-dy*vx,0,1e-6);
   assert.ok(Math.hypot(dx,dy)>entry*.18 && Math.hypot(dx,dy)<entry*.22);
   assert.ok(Math.hypot(t.player.vx,t.player.vy)<entry*.02);
 }
});
test('four successive cardinal key turns can draw a full circle at swimming speed',()=>{
 const w=base(),points=[];
 tick(w,{x:1,keyboard:true},1);
 const start={x:w.player.x,y:w.player.y},cruise=Math.hypot(w.player.vx,w.player.vy);
 for(const key of [{y:1},{x:-1},{y:-1},{x:1}]){
   for(let i=0;i<20;i++){
     tick(w,{...key,keyboard:true},1/60);
     points.push({x:w.player.x,y:w.player.y});
     assert.ok(Math.hypot(w.player.vx,w.player.vy)>.98*cruise);
   }
 }
 const cx=points.reduce((s,p)=>s+p.x,0)/points.length;
 const cy=points.reduce((s,p)=>s+p.y,0)/points.length;
 const radii=points.map(p=>Math.hypot(p.x-cx,p.y-cy));
 assert.ok(Math.max(...radii)/Math.min(...radii)<1.05);
 assert.ok(Math.hypot(w.player.x-start.x,w.player.y-start.y)<1);
});
test('rescue dragon follows its own waypoint after entering and never chases player motion',()=>{
 const w=base({tutorial:false}),p=w.player;
 const d=sendDragonFromBank(w,p,{rescue:true}),target={x:d.route.x,y:d.route.y};
 p.x=1200;p.y=760;
 tick(w,{},1);
 near(d.route.x,target.x);near(d.route.y,target.y);
 for(let i=0;i<800&&d.route.entering;i++)tick(w,{},1/60);
 assert.equal(d.route.entering,false);
 const course={x:d.route.x,y:d.route.y};
 p.x=900;p.y=300;
 tick(w,{},.15);
 near(d.route.x,course.x);near(d.route.y,course.y);
});
test('transformed inertia preserves gradual turns and turtle coasts longest',()=>{
 const sample=form=>{
  const w=base({width:3000,height:2000});
  if(form!=='ink')activate(w,form);
  tick(w,{x:1},1);const prior=w.player.vx,x=w.player.x;
  tick(w,{},1);return {coast:(w.player.x-x)/prior,entry:prior};
 };
 const ink=sample('ink'),fish=sample('fish'),turtle=sample('turtle');
 assert.ok(fish.coast>ink.coast && fish.coast<ink.coast*1.4);
 assert.ok(turtle.coast>fish.coast&&turtle.entry<ink.entry);
 const t=base();activate(t,'turtle');near(t.player.formTime,7);
 const w=base();activate(w,'fish');tick(w,{x:1},1);
 tick(w,{x:-1},1/60);
 assert.ok(w.player.vx>0&&Math.abs(w.player.angle)<.1,'Animal cannot instantaneously reverse');
 const sprint=base();activate(sprint,'fish');tick(sprint,{x:1,fishSprint:1},.2);
 tick(sprint,{},1/60);near(Math.hypot(sprint.player.vx,sprint.player.vy),0);
 assert.equal(magnetReach({form:'shrimp'}),316);
 assert.equal(magnetReach({form:'dragon'}),520);
});
test('small pads scale, overlapping pads merge and detached flowers freeze and remain harvestable',()=>{
 const w=base({tutorial:false,width:10000,height:6000,player:{x:5000,y:3000,mass:216},
   leaves:[{id:'a',x:700,y:600,r:80,flowers:1,stored:12},{id:'b',x:1000,y:600,r:75,flowers:1},{id:'large',x:2000,y:1000,r:250}]});
 const a=w.leaves[0],b=w.leaves[1],large=w.leaves[2];
 const initial=a.flowers[0].r;
 w.player.mass=50000;w.player.r=radius(w.player.mass);tick(w,{},1/60);
 assert.ok(a.r>a.baseRadius&&a.flowers[0].r>initial);
 assert.ok(a.r<a.baseRadius*1.05&&w.leaves.length===3,'A large meal queues growth without jumping or merging on frame one');
 const firstRadius=a.r,firstFlower=a.flowers[0].r,firstMass=a.flowers[0].mass;
 w.player.mass=216;w.player.r=radius(216);tick(w,{},3);
 assert.ok(a.r>firstRadius&&a.flowers[0].r>firstFlower,'Stored growth continues after the player loses mass');
 near(a.flowers[0].mass,firstMass);
 assert.equal(large.r,250);
 assert.equal(w.leaves.length,2);assert.ok(!w.leaves.includes(b));
 const f=w.detachedFlowers[0];assert.ok(f&&f.leafId==='b');
 const old={x:f.x,y:f.y,r:f.r,mass:f.mass};
 w.player.mass=90000;w.player.r=radius(w.player.mass);tick(w,{},1);
 for(const key of Object.keys(old))near(f[key],old[key]);
 w.player.mass=216;w.player.r=radius(w.player.mass);w.player.x=f.x;w.player.y=f.y;
 tick(w,{},1/60);
 assert.equal(w.detachedFlowers.length,0);near(w.player.mass,216+f.mass);
});
test('animal sizes follow pad scale in both directions without changing flower income',()=>{
 const w=base({tutorial:false,width:10000,height:6000,player:{x:5300,y:3300,mass:216},
   leaves:[{x:1000,y:2000,r:95,flowers:3}]});
 const leaf=w.leaves[0],flower=leaf.flowers[0],ink=flower.mass;
 const animals=['fish','shrimp','turtle','dragon'].map((type,i)=>spawnItem(w,{type,x:1000+i*1200,y:750}));
 const ratios=animals.map(item=>item.r/leaf.r);
 for(const mass of [16000,216]){
   w.player.mass=mass;w.player.r=radius(mass);tick(w,{},10);
   for(const [i,item] of animals.entries())near(item.r/leaf.r,ratios[i],.001);
   near(flower.mass,ink);
   if(mass>216)assert.ok(leaf.r>180);
   else assert.ok(leaf.r<100);
 }
});
test('damage maintains fresh timestamps and item capacity reports a throttled cue',()=>{
 const w=base({enemies:[{id:'red',type:'spike',x:549,y:400,mass:225}]});
 tick(w,{},1/60);
 near(w.player.lastDamageAt,w.time);near(w.enemies[0].damageLastAt,w.time);
 const q=base();for(const type of ['fish','shrimp','turtle','dragon'])spawnItem(q,{type,x:500,y:400});
 tick(q,{},1);assert.equal(q.events.filter(e=>e.type==='inventoryFull').length,1);
 assert.deepEqual(q.events.filter(e=>e.type==='pickup').map(e=>e.slot),[1,2,3]);
});
test('dragon lasts ten seconds, other forms seven; a stationary turtle never snaps its heading',()=>{
 for(const type of ['fish','shrimp','turtle','dragon']){
  const seconds=type==='dragon'?10:7;
  const w=base();activate(w,type);near(w.player.formTime,seconds);
  tick(w,{},seconds-1/60);assert.equal(w.player.form,type);tick(w,{},1/60);assert.equal(w.player.form,'ink');
 }
 const w=base();activate(w,'turtle');tick(w,{y:1},1/60);
 assert.ok(w.player.angle>0&&w.player.angle<.03);
 tick(w,{y:1},.45);assert.ok(w.player.angle>.3&&w.player.angle<.85);
});
test('item lock spans all three slots for two play seconds; same form stacks, switching replaces',()=>{
 for(const type of ['fish','shrimp','turtle','dragon']){
  const w=base(),p=w.player,other=type==='dragon'?'turtle':'dragon',seconds=type==='dragon'?10:7;
  p.inventory=[{type:other},{type,id:'first'},{type,id:'again'}];
  assert.ok(useItem(w,1));near(p.itemLock,2);near(p.formTime,seconds);
  p.inventory.push({type:'shrimp'});
  const items=p.inventory.slice(),first=p.activeItem;
  for(let i=0;i<120;i++){
    for(const k of [0,1,2])assert.equal(useItem(w,k),false);
    tick(w,{},1/60);
  }
  assert.deepEqual(p.inventory,items);near(p.itemLock,0);near(p.formTime,seconds-2);
  assert.ok(useItem(w,1));near(p.formTime,seconds*2-2);assert.equal(p.activeItem,first);
  assert.equal(useItem(w,0),false);tick(w,{},2);
  assert.ok(useItem(w,0));assert.equal(p.form,other);near(p.formTime,other==='dragon'?10:7);
  assert.equal(p.inventory.length,1);near(p.itemLock,2);
 }
});
test('carp preserves sprint speed while easing small stick deflections',()=>{
 const sample=x=>{const w=base({width:4000,height:2000});activate(w,'fish');tick(w,{x},2);return w.player.vx;};
 const full=sample(1),half=sample(.5);
 assert.ok(half>full*.39&&half<full*.44);
});
test('level-specific absorption duration scale preserves the ink ledger',()=>{
 const sample=sipDurationScale=>{const w=base({sipDurationScale,enemies:[{id:'prey',x:509,y:400,mass:40}]});
  tick(w,{},.3);near(w.player.mass+w.enemies[0].mass,140);return w.player.mass-100;};
 near(sample(1),2*sample(2));
});
test('edible rivals overlap, equal and larger rivals block even during a rapid crossing',()=>{
 const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)-(a.r+b.r-.25*Math.min(a.r,b.r));
 for(const mass of [64,100,225]){
  const w=base({enemies:[{type:'hole',x:508,y:400,mass}]});
  const e=w.enemies[0];const before=w.player.mass;
  tick(w,{x:1},.3);
  if(mass<before){assert.ok(w.player.x>e.x);near(e.x,508);}
  else assert.ok(w.player.x<e.x&&gap(w.player,e)>-1e-6);
  assert.equal(w.player.mass>before,mass<before);
  near(w.player.mass+e.mass,before+mass);
 }
 const shore=base({player:{x:20,y:400,mass:100},enemies:[{x:34,y:400,mass:225}]});
 tick(shore,{x:-1},1/60);
 assert.ok(shore.player.x>=shore.player.r*.9-1e-6&&gap(shore.player,shore.enemies[0])>-1e-6);
 for(const x of [390,475]){
  const w=base({enemies:[{type:'hole',x,y:400,mass:225,vx:9000}]});
  tick(w,{},1/60);const e=w.enemies[0];
  assert.ok(w.player.x>e.x && gap(w.player,e)>-1e-6);near(w.player.mass,100-19/60);
 }
});
test('forms respect the ink threshold and keep their own contact protection',()=>{
 for(const form of ['fish','shrimp','turtle','dragon']){
  for(const mass of [64,225]){
   const w=base();activate(w,form);
   const e=spawnEnemy(w,{type:'spike',x:508,y:400,mass});
   tick(w,{x:1},.3);
   if(mass<100){
    assert.ok(w.player.x>e.x&&w.player.mass>100);
    near(w.player.mass+e.mass,164);
   }else{
    assert.ok(w.player.x<e.x);
    if(['turtle','dragon'].includes(form)){near(w.player.mass,100);near(e.mass,mass);}
    else assert.ok(w.player.mass<100);
   }
  }
 }
 const w=base({enemies:[{x:535,y:400,type:'hole',mass:100}]});
 tick(w,{x:1},.2);assert.ok(w.player.x<w.enemies[0].x);
 spawnDrop(w,{mass:5,x:w.player.x,y:w.player.y});
 tick(w,{x:1},.6);
 assert.ok(w.player.x>w.enemies[0].x&&w.player.mass>105,'A newly blue rival stops blocking immediately');
 near(w.player.mass+w.enemies[0].mass,205);
});
test('wild rivals cross at speed without gaining a player-only solid core',()=>{
 for(const feedingLimit of [undefined,120]){
  const w=base({enemies:[{id:'swift',x:650,y:350,mass:64,vx:13200,feedingLimit},
    {id:'still',type:'hole',x:750,y:350,mass:144,feedingLimit}]});
  tick(w,{},1/60);
  const [a,b]=w.enemies;
  near(a.x,870);near(a.vx,13200);near(b.x,750);near(b.vx,0);
  const transfer=feedingLimit?0:64*.19/60;
  near(a.mass,64-transfer);near(b.mass,144+transfer);
 }
});
test('swimming through a narrow gap gently pushes both rivals apart without cancelling damage',()=>{
 const cross=mass=>{
  const r=radius(mass),gap=22;
  const w=base({player:{x:480,y:400,mass:100},enemies:[
   {type:'hole',x:560,y:400-r-gap/2,mass},
   {type:'hole',x:560,y:400+r+gap/2,mass}
  ]});
  const [a,b]=w.enemies,initialGap=b.y-a.y;
  tick(w,{x:1},2);
  assert.ok(w.player.x>620,'Player can swim through the narrow passage');
  assert.ok(a.y<400-r-gap/2&&b.y>400+r+gap/2,'Both rivals yield outwards');
  assert.ok(w.player.mass<100,'Contact still drains the player');
  near(w.player.mass+a.mass+b.mass,100+2*mass);
  const separation=b.y-a.y-initialGap;
  tick(w,{},2);
  assert.ok(Math.hypot(a.kickX,a.kickY)<1&&Math.hypot(b.kickX,b.kickY)<1);
  return separation;
 };
 assert.ok(cross(225)>cross(1600),'Heavier rivals are harder to move');
});
test('both abilities push at every scale and lose only 30% against enormous rivals',()=>{
 function launch(mass,form,ratio){
  const w=base({width:50000,height:50000,player:{x:25000,y:25000,mass}});
  if(form)activate(w,form);
  tick(w,{action:true},1/60);
  const shot=w.shots[0],targetMass=shot.launchMass*ratio;
  const d=radius(targetMass)+1;
  const e=spawnEnemy(w,{x:shot.x+shot.dx*d,y:shot.y+shot.dy*d,type:'hole',mass:targetMass});
  tick(w,{},1/60);
  assert.ok(w.events.some(ev=>ev.type==='push'&&ev.source===shot.type));
  const along=e.kickX*shot.dx+e.kickY*shot.dy;
  const impulse=along*Math.exp(1.45/60);
  assert.ok(impulse>=Math.min(240,1.5*(form?2900:shot.thrust)/Math.max(10,targetMass))-1e-6);
  return impulse;
 }
 for(const form of [null,'fish','dragon']){
  for(const mass of [216,300000]){
   const peer=launch(mass,form,1);
   near(launch(mass,form,2),peer);
   near(launch(mass,form,4),peer*.9);
   near(launch(mass,form,16),peer*.7);
   near(launch(mass,form,64),peer*.7);
  }
 }
});
test('size advantage rapidly clears small rivals without changing their ink or restoring it twice',()=>{
 const duration=ratio=>{
   const mass=400*ratio,r=radius(mass);
   const w=base({width:9000,height:9000,player:{x:4500,y:4500,mass},
     enemies:[{type:'hole',x:4500+r+39,y:4500,mass:400}]});
   for(let i=0;i<600&&w.enemies.length;i++)stepWorld(w);
   assert.equal(w.enemies.length,0);
   near(w.player.mass,mass+400);
   assert.equal(w.events.filter(e=>e.type==='eat'&&e.target==='hole').length,1);
   return w.time;
 };
 const matched=duration(1.1),medium=duration(4),large=duration(16),giant=duration(128);
 assert.ok(matched>1&&medium<matched*.6&&large<medium*.25&&giant<=2/60);
});
test('a large swimmer can collect a rival at each corner while straight banks still stop its rim',()=>{
 const size=5000,mass=90000,r=radius(mass),prey=100,pr=radius(prey);
 for(const dx of [-1,1])for(const dy of [-1,1]){
   const at=(inset,sign)=>sign<0?inset:size-inset;
   const w=base({width:size,height:size,player:{x:at(r*1.2,dx),y:at(r*1.2,dy),mass},
     enemies:[{type:'spike',mass:prey,x:at(pr,dx),y:at(pr,dy)}]});
   tick(w,{x:dx,y:dy},3);
   assert.equal(w.enemies.length,0);near(w.player.mass,mass+prey);
   assert.ok(Math.hypot(w.player.x-at(0,dx),w.player.y-at(0,dy))<w.player.r);
 }
 const w=base({width:size,height:size,player:{x:r,y:size/2,mass}});
 tick(w,{x:-1},1);near(w.player.x,r*.9);
 near(w.player.vx,0);
 tick(w,{x:1},1/60);assert.ok(w.player.x>r*.9&&w.player.vx>0,'The bank releases immediately on outward input');
});
test('walls do not attract stationary swimmers and preserve outward or tangential steering',()=>{
 for(const [x,y] of [[105,700],[895,700],[500,105],[500,1295],[105,105],[895,1295]]){
  const w=base({width:1000,height:1400,player:{x,y,mass:2500}});
  tick(w,{},2);near(w.player.x,x);near(w.player.y,y);
  near(w.player.vx,0);near(w.player.vy,0);
 }
});
test('wildlife steer toward a free gap without solid collision or position teleport',()=>{
  const item={x:300,y:400,r:30};
  const w={width:1000,height:800,enemies:[{x:380,y:400,r:45}]};
  const wanted=wildlifeHeading(w,item,30,0);
  assert.ok(Math.abs(wanted.y)>10,'An animal steers around the opponent in front');
  near(Math.hypot(wanted.x,wanted.y),30);
  assert.deepEqual(wildlifeHeading({...w,enemies:[]},item,30,0),{x:30,y:0});
});
test('nine rival personalities include pursuit, risk avoidance and passive drift',()=>{
  assert.equal(Object.keys(RIVAL_PROFILES).length,9);
  const e={id:'hunter',x:300,y:400,r:30,mass:100,huntSpeed:50,school:1,vx:20,vy:0};
  const w={time:20,player:{x:950,y:700,r:10,mass:20},enemies:[e,{x:380,y:400,r:15,mass:30,school:1},{x:260,y:400,r:70,mass:500,school:1}]};
  e.personality='flee';assert.equal(rivalIntent(w,e).intent,'flee');
  e.personality='drift';assert.equal(rivalIntent(w,e).intent,'drift');
  e.personality='aggressive';assert.equal(rivalIntent(w,e).intent,'hunt');
});
console.log(JSON.stringify(counts,null,2));
