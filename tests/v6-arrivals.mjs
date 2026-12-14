import assert from 'node:assert/strict';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {createWorld,sendDragonFromBank,spawnItem,stepWorld} from '../src-v6/sim.mjs';

const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const outside=(w,a)=>Math.max(-a.x,-a.y,a.x-w.width,a.y-w.height);

for(const level of ['trial',...LEVELS]){
  for(let seed=0;seed<12;seed++){
    const {player,items}=createWorld(makeLevel(level,seed));
    assert.equal(items.length,level==='trial'?3:2);
    assert.equal(new Set(items.map(i=>i.type)).size,items.length);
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

// Residents, including the turtle, keep moving in bouts instead of sitting
// permanently still. The three trial forms leave room for four visitors.
{
  const w=createWorld({width:8000,height:8000,player:{x:250,y:1400},items:
    ['turtle','shrimp','fish'].map((type,i)=>({x:500+500*i,y:450,type}))});
  const patrol=w.items.map(a=>({a,travel:0,slow:Infinity,fast:0}));
  let next=w.nextItem;
  for(let i=0;i<1450;i++){
    stepWorld(w,{},.1);
    if(w.time<17-1e-6)assert.equal(w.items.length,3);
    if(w.nextItem!==next){
      assert.ok(w.nextItem-next>=20&&w.nextItem-next<30.02,'avoid rapid repeat visits');
      next=w.nextItem;
    }
    assert.ok(w.items.length<=7);
    for(const p of patrol){
      const speed=Math.hypot(p.a.vx,p.a.vy);
      p.travel+=speed*.1;p.slow=Math.min(p.slow,speed);p.fast=Math.max(p.fast,speed);
    }
  }
  assert.equal(w.items.length,7);
  assert.ok(sendDragonFromBank(w,w.player,{rescue:true}),'a full pond never blocks the rescue');
  w.nextItem=w.time;stepWorld(w);assert.equal(w.items.length,8);
  for(const {a,travel,slow,fast} of patrol){
    assert.ok(travel>100&&fast-slow>5&&fast<30,a.type+' should alternate gliding and swimming');
  }
}

// A slow/dense pass formerly made the target snap repeatedly across the
// animal. Keep both travel and the direction used by all renderers continuous.
for(const type of ['fish','turtle','shrimp']){
  for(const seed of [0,21,384]){
    const w=createWorld({seed,width:2000,height:1000,spawnItems:false,player:{x:150,y:250},
      enemies:[{x:670,y:570,type:'hole',mass:625},{x:542,y:650,type:'spike',mass:220}]});
    const a=spawnItem(w,{x:600,y:600,r:55,type});
    let lastTurn=0;
    for(let i=0;i<1800;i++){
      w.enemies[0].x=675+38*Math.cos(i/52);w.enemies[0].y=570+70*Math.sin(i/105);
      const {x,y,angle}=a;
      stepWorld(w);
      const turn=a.angle-angle;
      assert.ok(Math.abs(turn)<=.051&&Math.abs(turn-lastTurn)<.028,type+' heading snapped during a detour');
      assert.ok(Math.hypot(a.x-x,a.y-y)<.5,type+' jumped across its patch');
      lastTurn=turn;
    }
  }
}

const seen=new Set();
for(const seed of [0,383,1149,'dragon']){
  for(const [x,y] of [[4400,6700],[30,30]]){
    const w=createWorld({seed,width:8800,height:13574,player:{x,y},
      leaves:[{x:1234,y:2345,r:180}],nextItem:seed==='dragon'?Infinity:0,itemInterval:300});
    w.player.inventory.push({type:'fish'},{type:'shrimp'},{type:'turtle'});
    if(seed==='dragon')sendDragonFromBank(w,w.player,{rescue:true});
    stepWorld(w);
    const a=w.items[0];
    seen.add(a.type);
    assert.ok(outside(w,a)>a.r,'no visible part at spawn');
    assert.ok(dist(a,w.player)>w.player.r+a.r+75);
    const rescue=seed==='dragon',limit=rescue?82:47;
    if(!rescue)assert.ok(dist(w.player,a.crossing)>w.player.r+a.r+50,'visitor should pass to one side');
    // Do not demand an eight-second sprint across 4,400 world units. A
    // swimmer must still enter promptly and pass within a short swim.
    let entered=false;
    while(w.time<210&&(outside(w,a)>0||dist(a,w.player)>a.r+w.player.r+(rescue?0:165))){
      const before={x:a.x,y:a.y,angle:a.angle};
      stepWorld(w,{},.1);
      assert.ok(Math.abs(a.angle-before.angle)<=.301,'a bank crossing must not snap the heading');
      assert.ok(w.items.includes(a),'entering swimmer culled at the bank');
      assert.ok(dist(before,a)<=limit*.1+1e-6,'swimmer jumped');
      assert.ok(Math.hypot(a.vx,a.vy)<=limit+1e-6,'swimmer rushed the player');
      entered ||= outside(w,a)<=0;
      if(w.time>20)assert.ok(entered,'swimmer did not enter at the bank');
    }
    assert.ok(w.time<(rescue?75:210),a.type+' failed to swim into reach');
    if(x===4400)assert.ok(w.time>45,'a distant swimmer rushed the opening');
  }
}
assert.deepEqual([...seen].sort(),['dragon','fish','shrimp','turtle']);
console.log('V6: sparse openings, idle patrols, exact lessons and four bounded off-canvas arrivals passed.');
