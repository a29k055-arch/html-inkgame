// Fixed seeds and a stationary player isolate autonomous decisions from input.
import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {RIVAL_PROFILES,rivalIntent} from '../src-v6/rival-ai.mjs';
import {createWorld,stepWorld,useItem} from '../src-v6/sim.mjs';
import {createCamera} from '../src-v6/view.mjs';

const arenas=LEVELS.filter(level=>level.arena);
assert.deepEqual(arenas.map(level=>level.index+1),[2,4,9,10,12,14,16,17,18]);
for(const level of LEVELS.filter(level=>!level.arena)){
  assert.ok(makeLevel(level).enemies.every(e=>e.personality&&e.patrol&&!e.aiSpeed&&!e.huntSpeed));
}
const rows=[];
for(const level of arenas){
  assert.ok(level.subtitle.zh.startsWith('强对抗')&&level.subtitle.ja.startsWith('激戦')&&level.subtitle.en.startsWith('Arena'));
  let speed=0,samples=0,participants=0,pursuit=0,escape=0,feeding=0;
  for(let seed=0;seed<4;seed++){
    const cfg=makeLevel(level,seed),w=createWorld(cfg);
    const cam=createCamera({clientWidth:1440,clientHeight:900}).reset(cfg);
    assert.ok(w.enemies.every(e=>e.personality&&(e.patrol||e.arena)));
    const players=w.enemies.filter(e=>e.arena);
    participants+=players.length;
    assert.deepEqual(new Set(players.map(e=>e.personality)),new Set(Object.keys(RIVAL_PROFILES)));
    assert.ok(players.filter(e=>Math.abs(e.x-cam.x)*cam.scale<720&&Math.abs(e.y-cam.y)*cam.scale<450).length>=2);
    const initial=players.map(e=>e.mass);
    const seen=new Set();
    let chased=false;
    for(let i=0;i<100;i++){
      stepWorld(w,{},.1);
      for(const e of w.enemies){
        if(!e.arena)continue;
        seen.add(e.intent);
        if(e.intent==='hunt'){
          const target=e.targetId===w.player.id?w.player:w.enemies.find(t=>t.id===e.targetId);
          assert.ok(target&&target.mass<e.mass,'Only hunt a living, smaller target');
        }
        if(e.intent==='hunt'&&e.targetId===w.player.id){
          assert.ok(w.time>=e.arena.grace);
          chased=true;
        }
        speed+=Math.hypot(e.vx,e.vy);
        samples++;
      }
      if(i===29){
        assert.ok(!w.events.some(e=>e.type==='damage'),level.id+' forced opening damage');
        assert.equal(w.enemies.filter(e=>e.id.endsWith('-blue')&&e.mass<w.player.mass).length,2);
        // A second predator can force the opening hunter to break off.
        // Verify actual competitive growth without prescribing a winner.
        if(players.some((e,i)=>e.mass>initial[i]*1.35))feeding++;
      }
    }
    if(chased)pursuit++;
    if(seen.has('flee'))escape++;
    for(const intent of ['hunt','flee','drift','forage'])assert.ok(seen.has(intent),level.id+' missing '+intent);
  }
  const meanSpeed=+(speed/samples).toFixed(1);
  assert.ok(meanSpeed>42&&meanSpeed<95&&pursuit>=3&&feeding>=3,
    level.id+' pressure: '+JSON.stringify({meanSpeed,pursuit,feeding}));
  rows.push({level:level.index+1,participants:participants/4,meanSpeed,feeding,escape,pursuit});
}
console.table(rows);

// Against the same targets, the opportunist steals, the expert leads,
// the cautious swimmer retreats early, and the passive one stays its course.
const e={id:'self',x:400,y:400,mass:100,r:20,vx:10,vy:0,aiSpeed:100};
const nearest={id:'near',x:475,y:400,mass:60,r:15,school:1,vy:35};
const contested={id:'other',x:400,y:535,mass:60,r:15,school:2};
const peer={id:'peer',x:425,y:690,mass:100,r:20,intent:'hunt',targetId:'other'};
const w={width:1200,height:1200,time:1,enemies:[e,nearest,contested,peer],player:{id:'player',x:250,y:400,mass:200,r:28}};
const decide=personality=>rivalIntent(w,{...e,personality});
assert.equal(decide('opportunist').targetId,'other');
assert.equal(decide('expert').targetId,'near');
assert.ok(decide('expert').y>decide('aggressive').y);
assert.equal(decide('conservative').intent,'flee');
assert.equal(decide('drift').x,10);

// Every hunter has to steer around a larger rival between it and a meal.
const wall={id:'giant',x:475,y:400,r:40,mass:400,school:3};
const meal={...nearest,x:610,vy:0};
const blocked={...w,enemies:[e,wall,meal],player:{...w.player,x:20,y:20}};
for(const personality of Object.keys(RIVAL_PROFILES)){
  const motion=rivalIntent(blocked,{...e,personality});
  assert.notEqual(motion.targetId,wall.id);
  assert.ok(motion.x<=0||Math.abs(motion.y)>.6*motion.x,personality+' must avoid the larger body');
}

// One contested flake can reverse a chase. The previous command must be
// discarded now, not at the end of a novice's long reaction timer.
const opponent={id:'chaser',x:400,y:400,mass:128,type:'hole',personality:'aggressive',
  arena:{sight:360,grace:0},huntSpeed:80};
const fixture=()=>createWorld({tutorial:true,spawnItems:false,player:{x:505,y:400,mass:100},
  enemies:[opponent]});
for(const form of ['turtle','dragon','growth']){
  const pond=fixture();
  const chaser=pond.enemies[0];
  stepWorld(pond);
  assert.equal(chaser.targetId,pond.player.id);
  if(form==='growth')pond.player.mass=129;
  else{pond.player.inventory.push({type:form});assert.ok(useItem(pond,0));}
  stepWorld(pond);
  assert.notEqual(chaser.targetId,pond.player.id);
}

// A hunter that catches the idle player gives up contact and leaves enough
// space for a normal swim out. No immunity or lower damage rate is needed.
{
  const pond=fixture(),chaser=pond.enemies[0];
  for(let i=0;i<180;i++)stepWorld(pond);
  assert.ok(chaser.absorption.amount>0);
  assert.ok(chaser.absorption.lastAt-chaser.absorption.startedAt<.75);
  assert.ok(Math.hypot(pond.player.x-chaser.x,pond.player.y-chaser.y)>pond.player.r+chaser.r+15);
}
