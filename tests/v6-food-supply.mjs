import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {CAMPAIGN} from '../src-v6/campaign.mjs';
import {createWorld,stepWorld} from '../src-v6/sim.mjs';
import {visibleFood,removeFood} from '../src-v6/food-field.mjs';

function checkGrid(f){
  assert.equal(f.count+f.vacant.length,f.slots.length);
  assert.equal(new Set(f.vacant).size,f.vacant.length);
  f.vacant.forEach((slot,i)=>{
    assert.equal(f.slots[slot],null);
    assert.equal(f.vacancyIndex[slot],i);
  });
  assert.equal([...visibleFood(f,0,0,f.cw*f.columns,f.ch*f.rows)].length,f.count);
}

// Start each arena with a depleted pond. The player needs food in the
// current view even if thousands of distant squares are also vacant.
let arenas=0;
for(const level of LEVELS){
  const cfg=makeLevel(level,4);
  const spacing=Math.min(79,Math.floor(Math.sqrt(CAMPAIGN[level.index].area/2300)));
  if(!level.arena){
    assert.equal(cfg.foodSpacing,spacing);
    assert.equal(createWorld(cfg).foodField.vacancyIndex,undefined);
    continue;
  }
  arenas++;
  const w=createWorld(cfg),f=w.foodField,p=w.player;
  const oldCount=Math.floor(cfg.width/spacing)*Math.floor(cfg.height/spacing);
  assert.ok(f.count>oldCount*1.65&&f.count<oldCount*2);
  for(const d of f.slots)removeFood(f,d);
  const near=()=>[...visibleFood(f,p.x-300,p.y-300,p.x+300,p.y+300)];
  stepWorld(w,{},1);
  assert.ok(f.count>=75&&f.count<=280,level.id+' replenishes in limited batches');
  assert.ok(near().length>=8,level.id+' has nearby food again');
  checkGrid(f);
}
assert.equal(arenas,9);
assert.equal(createWorld(makeLevel('trial')).foodField.vacancyIndex,undefined);
assert.equal(createWorld(makeLevel('tutorial-1')).foodField,null);

// Isolate the two eaters. A still player, magnet or rival must not be fed
// automatically; moving into the refilled lanes should feed both of them.
const w=createWorld({width:1800,height:1400,seed:72,arenaSupply:true,foodSpacing:50,
  spawnItems:false,player:{x:430,y:700,mass:250},
  enemies:[{x:1400,y:700,vx:0,vy:0,mass:300,type:'hole'}]});
const p=w.player,e=w.enemies[0],f=w.foodField;
for(const d of f.slots)removeFood(f,d);
p.form='shrimp';p.formTime=7;
for(let i=0;i<6;i++)stepWorld(w,{},1);
assert.equal(p.mass,250);assert.equal(e.mass,300);assert.equal(w.drops.length,0);
assert.ok(f.count>150);
for(const d of f.slots)if(d)assert.ok(Math.hypot(p.x-d.x,p.y-d.y)>p.r+316);
for(let i=0;i<6;i++)stepWorld(w,{},1);
assert.equal(p.mass,250);assert.equal(e.mass,300);
const playerMeal=f.slots.find(d=>d&&d.x<500);
const rivalMeal=f.slots.find(d=>d&&d.x>1300);
for(const [b,d] of [[p,playerMeal],[e,rivalMeal]]){b.x=d.x;b.y=d.y;}
stepWorld(w);
assert.ok(p.mass>=250+playerMeal.mass&&e.mass>=300+rivalMeal.mass);
assert.equal(f.slots[playerMeal.slot],null);
assert.equal(f.slots[rivalMeal.slot],null);
checkGrid(f);
console.log('V6: rapid local and global refill in nine arenas, bounded supply, shared feeding and idle magnet safety passed.');
