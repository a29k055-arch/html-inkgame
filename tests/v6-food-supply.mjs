import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {CAMPAIGN} from '../src-v6/campaign.mjs';
import {inkBudgetScale} from '../src-v6/levels-scale.mjs';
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

// Empty each arena. There should be quiet water between small, local
// pulses and a more generous fourth wave, even with thousands of gaps.
let arenas=0;
for(const level of LEVELS){
  const cfg=makeLevel(level,4);
  const spacing=Math.min(79,Math.floor(Math.sqrt(CAMPAIGN[level.index].area/2300)));
  assert.equal(cfg.foodSpacing,spacing);
  assert.equal(cfg.foodMassScale,2*inkBudgetScale);
  assert.equal(cfg.drops.find(d=>d.id==='crossing-ink-0').mass,4*inkBudgetScale);
  if(!level.arena){
    assert.equal(createWorld(cfg).foodField.vacancyIndex,undefined);
    continue;
  }
  arenas++;
  const w=createWorld(cfg),f=w.foodField,p=w.player;
  const oldSpacing=Math.max(46,Math.round(spacing*.75));
  const oldCount=Math.floor(cfg.width/oldSpacing)*Math.floor(cfg.height/oldSpacing);
  assert.ok(f.count>oldCount*.5&&f.count<oldCount*.6);
  for(const d of f.slots)removeFood(f,d);
  const near=()=>[...visibleFood(f,p.x-300,p.y-300,p.x+300,p.y+300)];
  for(let pulse=1;pulse<=4;pulse++){
    const priorVersion=f.version;
    stepWorld(w,{},1);stepWorld(w,{},1);stepWorld(w,{},59/60);
    assert.equal(f.pulse,pulse-1);
    if(pulse===1)assert.equal(f.count,0);
    const before=f.count;
    stepWorld(w);
    assert.equal(f.pulse,pulse);
    assert.ok(f.version>priorVersion);
    const added=f.count-before;
    assert.ok(pulse===4?added>12&&added<=30:added>0&&added<=12,level.id+' refill burst: '+added);
    if(pulse===1)assert.ok(near().length>0,level.id+' has a patch in reach');
    checkGrid(f);
  }
}
assert.equal(arenas,9);
assert.equal(createWorld(makeLevel('trial')).foodField.vacancyIndex,undefined);
assert.equal(makeLevel('trial').foodMassScale,.38*2*inkBudgetScale);
assert.equal(makeLevel('tutorial-1').foodMassScale,inkBudgetScale);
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
assert.ok(f.count>0&&f.count<=24);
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
console.log('V6: quieter openings, richer ink, timed regional waves, shared feeding and idle magnet safety passed.');
