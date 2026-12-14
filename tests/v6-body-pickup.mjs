import assert from 'node:assert/strict';
import {createWorld,spawnDrop,spawnEnemy,stepWorld,useItem} from '../src-v6/sim.mjs';
import {removeFood} from '../src-v6/food-field.mjs';
import {LIVING_VARIANTS} from '../src-v5/game/living-rigs.js';

function pond(type,rigId,grid=false){
  const w=createWorld({tutorial:true,width:3000,height:2400,spawnItems:false,
    foodSpacing:grid?100:0,player:{x:1500,y:1200,mass:2500,angle:0}});
  w.player.inventory.push({type,rigId});
  assert.ok(useItem(w,0));
  return w;
}
for(const [type,skins] of Object.entries(LIVING_VARIANTS))for(const skin of skins){
  const w=pond(type,skin),p=w.player,magnet=type==='shrimp'||type==='dragon';
  const side={x:p.x,y:p.y+p.r*.8,r:3,mass:1};
  const missed=spawnDrop(w,side);
  stepWorld(w);
  assert.ok(w.drops.includes(missed),skin+' must not swallow empty space inside the rim');
  assert.equal(p.mass,2500);
  if(magnet){
    assert.ok(missed.y<side.y,'magnet moves the flake instead of immediately eating it');
    stepWorld(w,{},.6);assert.equal(p.mass,2501);
  }
  const core=p.formBody.parts[Math.floor(p.formBody.parts.length*.45)];
  const ink=spawnDrop(w,{x:core.x,y:core.y,r:2,mass:1});
  stepWorld(w);assert.ok(!w.drops.includes(ink),skin+' collects at the body');

  // The same empty space inside the rim must still interact with a rival.
  const q=pond(type,skin);
  const rival=spawnEnemy(q,{...side,mass:12,type:'spike'});
  stepWorld(q);
  assert.ok(rival.mass<12,skin+' enemy contact uses the original rim');

  // Natural grid flecks can become loose on magnet activation. They must
  // remain present in exactly one collection until the body reaches them.
  const g=pond(type,skin,true),f=g.foodField,player=g.player;
  const flake=f.slots[12*f.columns+15];
  for(const d of f.slots)if(d!==flake)removeFood(f,d);
  f.regrowAt=Infinity;
  player.x=flake.x;player.y=flake.y-player.r*.8;
  stepWorld(g);assert.equal(player.mass,2500);
  assert.equal(f.count+g.drops.length,1);
  if(!magnet){player.y=flake.y;player.x=flake.x;}
  stepWorld(g,{},.65);
  assert.equal(f.count+g.drops.length,0);
  assert.ok(Math.abs(player.mass-2500-flake.mass)<1e-8,'credit transferred exactly once');
}
// The far half of the dragon extends past the conventional gameplay circle.
{
  const w=pond('dragon','dragon_04'),p=w.player;
  const tail=p.formBody.parts.at(-4);
  assert.ok(Math.hypot(tail.x-p.x,tail.y-p.y)>1.3*p.r);
  spawnDrop(w,{x:tail.x,y:tail.y,mass:2,r:3});
  stepWorld(w);assert.equal(p.mass,2502);
  p.formTime=1/60;stepWorld(w);
  assert.equal(p.formBody,null);
  spawnDrop(w,{x:p.x,y:p.y+p.r*.8,mass:2,r:3});
  stepWorld(w);assert.equal(p.mass,2504);
}
// More expensive spray cannot earn the new natural drop reward on return.
{
  const w=createWorld({spawnItems:false,player:{mass:216}});
  stepWorld(w,{action:true});assert.equal(w.shots[0].mass,.95);
  stepWorld(w,{},1);assert.equal(w.drops.length,1);
  assert.equal(w.drops[0].mass,.95);
  Object.assign(w.player,{x:w.drops[0].x,y:w.drops[0].y});
  stepWorld(w);assert.equal(w.player.mass,216);
}
console.log('V6: ten animal skins, physical ink contact, magnetic transfer, enemy rim and spray ledger passed.');
