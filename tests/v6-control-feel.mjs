import assert from 'node:assert/strict';
import {START_MASS} from '../src-v6/levels-scale.mjs';
import {createWorld,stepWorld,useItem} from '../src-v6/sim.mjs';

function stroke(mass,emitting,form,fishSprint=0){
  const w=createWorld({tutorial:true,spawnItems:false,speed:132,seed:73,width:30000,height:12000,
    player:{x:9000,y:6000,mass}});
  if(form){w.player.inventory.push({type:form});useItem(w,0);}
  const shotMasses=new Set(),shotRadii=new Set();
  for(let frame=0;frame<240;frame++){
    stepWorld(w,{x:1,action:emitting,fishSprint},1/60);
    for(const shot of w.shots){
      shotMasses.add(shot.mass);shotRadii.add(shot.r);
    }
  }
  const paid=mass-w.player.mass;
  const inWater=[...w.shots,...w.drops].reduce((sum,flake)=>sum+flake.mass,0);
  assert.ok(Math.abs(paid-inWater)<1e-8);
  if(emitting && !form){assert.deepEqual([...shotMasses],[.76]);assert.deepEqual([...shotRadii],[5.3]);}
  return {speed:w.player.vx,paid};
}

const small=stroke(START_MASS,false),large=stroke(START_MASS*164,false);
const smallJet=stroke(START_MASS,true),largeJet=stroke(START_MASS*164,true);
const massive=stroke(300000,false),massiveJet=stroke(300000,true);
const fish=stroke(START_MASS,false,'fish'),fishBubble=stroke(START_MASS,true,'fish');
assert.equal(small.paid,0);assert.equal(large.paid,0);
assert.ok(small.speed>109&&small.speed<111);
assert.ok(smallJet.speed/small.speed>1.21&&smallJet.speed/small.speed<1.23);
assert.ok(Math.abs(stroke(2000,false).speed-132*.86*1.10*(.88+.78*Math.log2(2000/START_MASS)/7))<.001);
assert.ok(large.speed>346&&large.speed<350);
assert.ok(Math.abs(massive.speed-2*305.86465)<.01);
assert.ok(Math.abs(massiveJet.speed-2*575.48641)<.02);
assert.ok(largeJet.speed/large.speed>1.67&&largeJet.speed/large.speed<1.69);
assert.ok(Math.abs(fish.speed/small.speed-1.15)<1e-6);
const dash=stroke(START_MASS,false,'fish',1),dashBubble=stroke(START_MASS,true,'fish',1);
assert.ok(Math.abs(dash.speed/small.speed-2.2)<1e-6);
assert.ok(dashBubble.speed>dash.speed*1.21);
assert.equal(fishBubble.paid,0);assert.ok(fishBubble.speed>fish.speed*1.21);
assert.ok(massive.speed>large.speed*1.4&&massiveJet.speed>massive.speed*1.8);
assert.ok(smallJet.paid>=17&&smallJet.paid<=22);
assert.ok(largeJet.paid>=22&&largeJet.paid<=28);
assert.ok(largeJet.paid>smallJet.paid&&largeJet.paid<smallJet.paid*1.5);

function active(form){
  const w=createWorld({tutorial:true,spawnItems:false,width:5000,height:5000,
    player:{x:2500,y:2500,mass:START_MASS}});
  w.player.inventory.push({type:form});
  assert.ok(useItem(w,0));return w;
}
// A 90-degree stroke should settle without a visible counter-steer; steering
// still has finite acceleration and travelling mass cannot reverse instantly.
for(const species of ['fish','dragon']){
  const w=active(species),p=w.player;
  stepWorld(w,{x:1},.5);
  for(let i=0;i<60;i++){
    stepWorld(w,{y:1},1/60);
    if(i===0)assert.ok(p.vx>p.vy&&p.angle>0&&p.angle<.025);
    assert.ok(p.angle<=Math.PI/2+.002,species+' overshot the target by more than 0.12 degrees');
    if(i>=30)assert.ok(Math.abs(Math.PI/2-p.angle)<.018,species+' should settle within half a second');
  }
}
// Noise on a half-deflected stick must not route thrust alternately around
// opposite sides of the same U-turn.
for(const sign of [-1,1]){
  const w=active('fish'),p=w.player;
  for(let i=0;i<10;i++){
    const target=p.angle+sign*(Math.PI+(i%2?.125:-.125));
    stepWorld(w,{x:.5*Math.cos(target),y:.5*Math.sin(target)},1/60);
    assert.ok(sign*(p.vy*Math.cos(p.angle)-p.vx*Math.sin(p.angle))>0);
  }
}
// A turn changes the bearing, not the cruise/sprint magnitude. Full strokes
// still start gradually, while centre jitter should not turn the animal at all.
for(const species of ['fish','dragon']){
  const w=active(species),p=w.player;
  for(let i=0;i<30;i++)stepWorld(w,{y:i%2?.018:-.018},1/60);
  assert.equal(p.angle,0);
  for(const fishSprint of [0,1]){
    stepWorld(w,{x:1,fishSprint},1);
    const cruise=Math.hypot(p.vx,p.vy),initial=p.angle;
    for(let i=0;i<60;i++){
      stepWorld(w,{y:1,fishSprint},1/60);
      assert.ok(Math.abs(Math.hypot(p.vx,p.vy)-cruise)<.02);
      if(i===5)assert.ok(p.angle-initial>.2&&p.angle-initial<.33);
    }
  }
}
// A tap behind the swimmer should not produce a wide loop. At high mass
// the position arrives before the turn: finish facing the tap without drift.
for(const [species,mass,distance] of [['fish',216,30],['dragon',10000,80],['dragon',100000,30]]){
  const w=createWorld({tutorial:true,spawnItems:false,width:5000,height:5000,player:{x:2500,y:2500,mass}}),p=w.player;
  p.inventory.push({type:species});assert.ok(useItem(w,0));
  const target=2500-distance;
  let path=0,stopped=false;
  for(let i=0;i<180;i++){
    const x=p.x,y=p.y,dx=target-x,dy=2500-y,d=Math.hypot(dx,dy);
    const strength=Math.min(1,d/Math.max(48,Math.min(105,p.r*1.2)));
    if(d<=1.5)stopped=true;
    stepWorld(w,stopped?{brake:true}:{x:strength*dx/d,y:strength*dy/d,waypointDistance:d},1/60);
    const moved=Math.hypot(p.x-x,p.y-y);
    if(stopped)assert.equal(moved,0);
    path+=moved;
  }
  assert.ok(stopped&&path<distance*1.1&&Math.cos(p.angle)<-.999);
}
// Sprint cancellation zeros velocity. Its signed zero components do not
// define a new heading.
{
  const w=active('fish'),p=w.player;
  stepWorld(w,{y:-1,fishSprint:1},.2);
  const before=p.angle;
  stepWorld(w,{},1/60);
  assert.equal(Math.hypot(p.vx,p.vy),0);
  assert.equal(p.angle,before);assert.equal(p.turnVelocity,0);
}

const gap=[];
for(const seed of [1,19,263,401])for(const r of [45,80,125])for(const [x,y] of [
  [850,550],[r,r],[1700-r,r],[r,1100-r],[1700-r,1100-r]]){
  const w=createWorld({tutorial:true,seed,width:1700,height:1100,leaves:[{x,y,r,flowers:3}]});
  const flowers=w.leaves[0].flowers;
  assert.equal(flowers.length,3);
  for(const f of flowers){
    const petal=f.r*1.225,reach=Math.hypot(f.x-x,f.y-y);
    assert.ok(reach>r&&reach<=r+petal,'Stem stays immediately outside the leaf');
    assert.ok(f.x>=petal&&w.width-f.x>=petal&&f.y>=petal&&w.height-f.y>=petal);
    const nearest=Math.min(...flowers.filter(b=>b!==f).map(b=>Math.hypot(b.x-f.x,b.y-f.y)));
    assert.ok(nearest>=petal*1.82-1e-6,'Each blossom has its own centre');
    assert.ok(nearest<3.45*petal,'Buds on the same leaf grow near one another');
    gap.push(nearest/petal);
  }
}
console.log({small,smallJet,large,largeJet,massive,massiveJet,fish,flowerLayouts:gap.length/3});
