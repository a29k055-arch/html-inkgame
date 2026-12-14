import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {createWorld,sendDragonFromBank,spawnItem,stepWorld} from '../src-v6/sim.mjs';

const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const outside=(w,a)=>Math.max(-a.x,-a.y,a.x-w.width,a.y-w.height);

for(const level of ['trial',...LEVELS]){
  for(let seed=0;seed<12;seed++){
    const {player,items}=createWorld(makeLevel(level,seed));
    const gaps=items.map(a=>dist(a,player)-player.r-a.r);
    assert.ok(Math.min(...gaps)>100,'leave the starting ink and first meal clear');
    assert.ok(Math.min(...gaps)<200,'keep a form within a short swim');
  }
}

// Keep scripted placements exact, including the pickup in the item lesson.
const lesson=makeLevel('tutorial-3');
const tutorial=createWorld(lesson);
assert.equal(dist(tutorial.items[0],lesson.items[0]),0);
assert.equal(dist(spawnItem(tutorial,{type:'fish',x:20,y:40}),{x:20,y:40}),0);

const seen=new Set();
for(const seed of [0,383,1149,'dragon']){
  for(const [x,y] of [[4400,6700],[30,30]]){
    const w=createWorld({seed,width:8800,height:13574,player:{x,y},
      leaves:[{x:1234,y:2345,r:180}],nextItem:seed==='dragon'?Infinity:0,itemInterval:100});
    w.player.inventory.push({type:'fish'},{type:'shrimp'},{type:'turtle'});
    if(seed==='dragon')sendDragonFromBank(w,w.player,{rescue:true});
    stepWorld(w);
    const a=w.items[0];
    seen.add(a.type);
    assert.ok(outside(w,a)>a.r,'no visible part at spawn');
    assert.ok(dist(a,w.player)>w.player.r+a.r+75);
    while(w.time<15&&(outside(w,a)>0||dist(a,w.player)>a.r+120)){
      const before={x:a.x,y:a.y};
      stepWorld(w);
      assert.ok(w.items.includes(a),'entering swimmer culled at the bank');
      assert.ok(dist(before,a)<12,'swimmer jumped');
    }
    assert.ok(w.time<15,a.type+' failed to swim into reach');
  }
}
assert.deepEqual([...seen].sort(),['dragon','fish','shrimp','turtle']);
console.log('V6: clear openings, exact lesson placements and four off-canvas arrivals passed.');
