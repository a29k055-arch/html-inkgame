// Fixed seeds and a stationary player isolate autonomous decisions from input.
import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {RIVAL_PROFILES,rivalIntent} from '../src-v6/rival-ai.mjs';
import {createWorld,stepWorld} from '../src-v6/sim.mjs';
import {createCamera} from '../src-v6/view.mjs';

const arenas=LEVELS.filter(level=>level.arena);
assert.deepEqual(arenas.map(level=>level.index+1),[2,4,9,10,12,14,16,17,18]);
for(const level of LEVELS.filter(level=>!level.arena)){
  assert.ok(!makeLevel(level).enemies.some(e=>e.personality||e.aiSpeed||e.huntSpeed));
}
const rows=[];
for(const level of arenas){
  assert.ok(level.subtitle.zh.startsWith('强对抗')&&level.subtitle.ja.startsWith('激戦')&&level.subtitle.en.startsWith('Arena'));
  let speed=0,samples=0,participants=0,pursuit=0,escape=0,feeding=0;
  for(let seed=0;seed<4;seed++){
    const cfg=makeLevel(level,seed),w=createWorld(cfg);
    const cam=createCamera({clientWidth:1440,clientHeight:900}).reset(cfg);
    const players=w.enemies.filter(e=>e.personality);
    participants+=players.length;
    assert.deepEqual(new Set(players.map(e=>e.personality)),new Set(Object.keys(RIVAL_PROFILES)));
    assert.ok(players.filter(e=>Math.abs(e.x-cam.x)*cam.scale<720&&Math.abs(e.y-cam.y)*cam.scale<450).length>=2);
    const initial=players.map(e=>e.mass);
    const seen=new Set();
    let chased=false;
    for(let i=0;i<100;i++){
      stepWorld(w,{},.1);
      for(const e of w.enemies){
        if(!e.personality)continue;
        seen.add(e.intent);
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
  assert.ok(meanSpeed>65&&pursuit>=3&&feeding>=3,level.id+' lacks active pressure');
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
