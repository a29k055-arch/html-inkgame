import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {arch,cpus,platform} from 'node:os';
import {createWorld,stepWorld,spawnDrop,spawnItem,useItem,FORM_SECONDS,ITEM_LOCK_SECONDS,canEat} from '../src-v6/sim.mjs';
import {makeLevel} from '../src-v6/levels.mjs';
import {advanceTutorialBeat,createTutorial,tutorialFocus,updateTutorial,tutorialHint} from '../src-v6/tutorial.mjs';

function steer(p,target){
  if(!target)return {x:0,y:0};
  const dx=target.x-p.x,dy=target.y-p.y,d=Math.hypot(dx,dy);
  return {x:dx/Math.max(12,d),y:dy/Math.max(12,d)};
}

// A held stroke across the middle should not leave a tiny rival off screen.
// A graze is not a catch: steer back and finish the real transfer.
for(const input of [{x:46/60},{x:1},{x:1,keyboard:true},{x:1,tapSprint:true},{x:1,action:true},{x:1,y:.45}]){
  const w=createWorld(makeLevel('tutorial-1',784)),t=createTutorial('tutorial-1',true);
  updateTutorial(t,w);
  const drive=command=>{stepWorld(w,command);updateTutorial(t,w);};
  for(let n=0;n<130&&t.phase==='active';n++)drive(input);
  if(input.y){
    assert.equal(t.phase,'active');
    assert.ok(t.missed);
    assert.equal(tutorialFocus(t,w).id,'first-blue');
    assert.match(tutorialHint(t,'zh',true),/回到/);
    for(let n=0;n<300&&t.phase==='active';n++)drive(steer(w.player,tutorialFocus(t,w)));
  }
  assert.equal(t.phase,'hold',JSON.stringify(input));
  assert.ok(w.events.some(e=>e.type==='eat'&&e.id==='first-blue'));
}

// Wait out a form without trying it: the player can retry the same station
// and gets exactly one new collectible, not an empty room or a full restart.
{
  const w=createWorld(makeLevel('tutorial-3',784)),t=createTutorial('tutorial-3',true);
  for(let n=0;n<1200&&!t.retry;n++){
    const command=t.key==='fishTake'?steer(w.player,tutorialFocus(t,w)):{};
    if(t.phase==='active'&&t.key==='fishUse')assert.ok(useItem(w,0));
    stepWorld(w,command);updateTutorial(t,w);advanceTutorialBeat(t,w,1/60);
  }
  assert.ok(t.retry&&t.key==='fishTake');
  assert.equal(w.items.length,1);
  assert.equal(tutorialFocus(t,w).type,'fish');
  assert.match(tutorialHint(t,'en'),/retry/);
}

// A controller visits precisely the same stations as a human. It sends only
// joystick/action/item commands; no mass, positions or lesson events are edited.
for(let i=1;i<=4;i++){
  const id='tutorial-'+i, w=createWorld(makeLevel(id,784)),t=createTutorial(id);
  const history=[];
  let firstDrain=null,lastDrain=null,transferred=0;
  let resultSeconds=0;
  const holds=[];
  let firstHoldPosition=null;
  let absorbedPracticeInk=false;
  for(const language of ['zh','ja','en'])assert.ok(tutorialHint(t,language).length>8);
  for(let step=0;step<60*240&&!t.done;step++){
    const key=t.key;
    if(key!==history.at(-1)){
      history.push(key);
      if(key==='shrimpTry'||key==='dragonTry')assert.ok(w.drops.length>=24,key+' needs a visible field of loose ink at transformation');
      if(key==='mixedPair'||key==='intercept'){
        const spike=w.enemies.find(e=>e.id==='demo-left');
        assert.equal(canEat(w.player,spike),key==='intercept','the demonstration must actually turn red to blue');
      }
      if(key==='dragonTry'){
        const target=w.enemies.find(e=>e.id==='guard-target');
        assert.ok(Math.hypot(w.player.x-target.x,w.player.y-target.y)>w.player.r+target.r,'shield should not activate before swimming');
      }
      const seconds={fishUse:FORM_SECONDS.fish,shrimpUse:ITEM_LOCK_SECONDS,dragonUse:FORM_SECONDS.dragon}[key];
      for(const language of ['zh','ja','en'])for(const touch of [true,false]){
        const hint=tutorialHint(t,language,touch);
        assert.ok(hint&&!hint.includes('undefined'));
        if(seconds)assert.ok(hint.includes(String(seconds)),language+' '+key+' must match the live timer');
      }
    }
    if(t.phase!=='active'){
      const previous=t.phase;
      if(previous==='hold')resultSeconds+=1/60;
      const movingAfterCatch=i===1&&previous==='hold';
      if(movingAfterCatch)firstHoldPosition??={x:w.player.x,y:w.player.y};
      stepWorld(w,movingAfterCatch?{x:0,y:1}:{},1/60);
      updateTutorial(t,w);
      advanceTutorialBeat(t,w,1/60);
      if(previous==='hold'&&t.phase!==previous){holds.push(resultSeconds);resultSeconds=0;}
      continue;
    }
    const f=tutorialFocus(t,w);
    const command=steer(w.player,f);
    if(key.endsWith('Use') && w.player.inventory.length)useItem(w,0);
    if(key==='jet'){command.x=0;command.y=0; command.action=true;}
    if(key==='fishTry'){const gate=w.enemies.find(e=>e.id==='fish-gate'); if(!t.seen.has('push')&&gate)Object.assign(command,steer(w.player,gate));command.action=true;}
    if(key==='dragonTry')command.action=t.seen.has('shield');
    if(key==='store'||key==='bloom'){command.action=true;}
    if(key.endsWith('Pair')&&f){Object.assign(command,steer(w.player,{x:f.x-84,y:f.y+15}));}
    stepWorld(w,command,1/60);
    if(i===1&&w.events.some(e=>e.type==='eat'&&e.id?.startsWith('first-ink-')))absorbedPracticeInk=true;
    if(key==='hole'){
      const drain=w.enemies.find(e=>e.id==='touch-hole')?.absorption;
      if(drain){firstDrain??=drain.startedAt;lastDrain=drain.lastAt;transferred=drain.amount;}
    }
    updateTutorial(t,w);
    if(key==='shrimpTry'&&t.phase==='hold'){
      assert.ok(t.seen.has('collected'),'magnet cue alone is not a catch');
      assert.ok(w.time-t.entered>=1.7,'leave time to observe the magnet');
    }
    if(w.status==='lost')break;
  }
  console.log(id,{status:t.done?'completed':t.key,seconds:+w.time.toFixed(2),stations:history.length});
  assert.ok(t.done, id+' stopped at '+t.key+' after '+history.join(', '));
  if(i===1)assert.ok(absorbedPracticeInk,'the learner absorbed at least one practice fleck before leaving the first lesson');
  assert.ok(holds.length>0 && holds.every(sec=>sec>=3 && sec<3.03),'each solved lesson or demonstration leaves its result visible for three seconds');
  if(firstHoldPosition)assert.ok(w.player.y-firstHoldPosition.y>70,'steering must still work throughout the result');
  if(i===2){
    assert.ok(lastDrain-firstDrain>=1.4,'the learner must see the red whirl drawing ink before the next demonstration');
    assert.ok(transferred>=7,'the two displayed masses must change perceptibly');
  }
}

const w=createWorld({...makeLevel('level-6',163),tutorial:true});
const p=w.player;
// Crowded test: all the real level-6 enemies, plus extra loose ink distributed
// around the player. This measures the physics workload alone, without canvas.
for(let i=0;i<96;i++)spawnDrop(w,{x:200+i*23,y:210+(i%9)*45,mass:1.3});
spawnItem(w,{type:'dragon',x:p.x,y:p.y});stepWorld(w,{},1/60);useItem(w,0);
const samples=[];
for(let batch=0;batch<360;batch++){
  const start=performance.now();
  for(let i=0;i<60;i++)stepWorld(w,{x:Math.cos(w.time*.3),y:Math.sin(w.time*.3),action:true},1/60);
  if(batch>=30)samples.push((performance.now()-start)/60);
}
samples.sort((a,b)=>a-b);
const at=q=>+(samples[Math.floor((samples.length-1)*q)]).toFixed(4);
console.log({environment:[platform(),arch(),cpus()[0]?.model,process.version].join(' / '),
  samples:samples.length,unit:'ms per 60 Hz physics tick; percentiles of one-second batch means',
  median:at(.5),p95:at(.95),p99:at(.99), worldSeconds:+w.time.toFixed(2),finalEnemies:w.enemies.length});
