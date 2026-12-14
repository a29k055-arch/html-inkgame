import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {InkCreature} from '../previews/creature-rig/runtime/ink-creature.mjs';
import {orientedEnvelope,HeadFirstPainter,steerCreature} from '../src-v6/creature-painter.mjs';
import {swimPivotS} from '../src-v6/dragon-turn.mjs';
import {updateBankSqueeze,eyeReach} from '../src-v6/spirit-eyes.mjs';
import {createWorld,spawnLeaf,spawnItem,stepWorld,useItem} from '../src-v6/sim.mjs';

const near=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} != ${b}`);
// The asymmetric appendages must not move the entire sprite when the same
// pose is visited in a different mesh order or rotates across the angle seam.
const shape=[{x:-62,y:-4},{x:-20,y:-32},{x:34,y:26},{x:39,y:0},{x:6,y:15}];
const baseline=orientedEnvelope(shape);
for(let i=0;i<=360;i++){
  const a=i*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a);
  const rotated=shape.map(({x,y})=>({x:x*cs-y*sn,y:x*sn+y*cs}));
  const fit=orientedEnvelope(i%2?rotated.reverse():rotated,a);
  near(fit.r,baseline.r);near(fit.x,baseline.x*cs-baseline.y*sn);near(fit.y,baseline.x*sn+baseline.y*cs);
  assert.ok(rotated.every(p=>Math.hypot(p.x-fit.x,p.y-fit.y)<=fit.r+1e-9));
}

// Simulate alternating fin poses (or a shrimp's edge-on turn) at unchanged
// physical mass. A smaller visual extent does not enlarge the material.
const creature={pose:[],time:0},q={creature,fitRadius:72},actor={x:10,y:20,r:100};
for(let i=0;i<120;i++){
  const visualRadius=48+19*Math.sin(i*Math.PI/60);
  creature.time=i/60;creature.v6Geometry={pose:creature.pose,time:creature.time,x:Math.sin(i/60),y:0,r:visualRadius};
  HeadFirstPainter.prototype.configure(q,actor);
  near(q.scale,97/72);
  assert.ok(q.geometry.r*q.scale<actor.r);
}
actor.r=130;
HeadFirstPainter.prototype.configure(q,actor);
near(q.scale,130*.97/72);near(q.coreRadius,130);
// Unexpected appendages may enlarge the conservative reserve once, but a
// subsequent compact pose never shrinks that reserve and zooms back up.
creature.v6Geometry.r=76;
HeadFirstPainter.prototype.configure(q,actor);
const extra=q.fitRadius;assert.ok(extra>76);
creature.v6Geometry.r=40;
HeadFirstPainter.prototype.configure(q,actor);near(q.fitRadius,extra);
// A player dragon steers from the front half. Curling its free tail must
// neither pull the collision centre backwards nor shrink its painted head.
const front={x:30,y:-2,r:34};
const dragon={pose:[],time:0},dragonRecord={creature:dragon,fitRadius:37};
for(const tailLength of [70,60,40,32,70,82]){
  dragon.v6Geometry={pose:dragon.pose,time:0,front,x:-tailLength/2,y:0,r:tailLength};
  HeadFirstPainter.prototype.configure(dragonRecord,actor);
  near(dragonRecord.anchor.x,front.x);near(dragonRecord.anchor.y,front.y);
  near(dragonRecord.scale,actor.r*.97/37);
}
console.log('V6 stable rig envelope: full rotation, mesh-order invariance, 120 compact/extended poses and physical growth passed.');

// Oscillating body envelopes may not move the head reference or pump its
// scale. The anchor is a fixed offset rotated by the leading heading.
for(const species of ['fish','dragon']){
  const c={pose:[],time:0,x:0,y:0,heading:0};
  const r={creature:c,fitRadius:60,stableAnchor:{x:-24,y:3}};
  actor.r=100;
  for(let i=0;i<240;i++){
    c.heading=i*.043;c.time=i/60;
    c.v6Geometry={pose:c.pose,time:c.time,x:25*Math.sin(i),y:18*Math.cos(i),r:35+40*Math.abs(Math.sin(i))};
    if(species==='dragon')c.v6Geometry.front={x:10*Math.sin(i),y:9,r:50};
    HeadFirstPainter.prototype.configure(r,actor);
    const cs=Math.cos(c.heading),sn=Math.sin(c.heading);
    near(r.anchor.x*cs+r.anchor.y*sn,-24);near(-r.anchor.x*sn+r.anchor.y*cs,3);
    near(r.scale,97/60);
  }
}
console.log('Fish and dragon head anchor remains invariant through 480 envelope changes.');

// Reproduce the renderer's clock: a 45 Hz display sees alternating one- and
// two-tick advances; faster displays may see the same simulation time twice.
for(const species of ['fish','dragon'])for(const fps of [30,45,60,120]){
  const rig=JSON.parse(readFileSync(new URL('../previews/creature-rig/'+species+'_04/rig.json',import.meta.url)));
  const w=createWorld({tutorial:true,spawnItems:false,width:5000,height:5000,player:{x:2500,y:2500,mass:216}});
  const p=w.player,c=new InkCreature(rig,{length:100,speed:0}),e={id:'human',aim:{x:1,y:0}};
  p.inventory.push({type:species});assert.ok(useItem(w,0));
  c.v5PlayerDetail=species==='dragon';steerCreature(c,e);
  for(let i=0;i<fps*2;i++){
    const before=w.time,target=i<fps?Math.PI-.01:-Math.PI/2;
    stepWorld(w,{x:Math.cos(target),y:Math.sin(target)},1/fps);
    e.aim={x:Math.cos(p.angle),y:Math.sin(p.angle)};
    if(w.time>before){c.setInput(e.aim.x,e.aim.y);c.update(w.time-before);}
    near(c.heading,p.angle);near(c.x,0);near(c.y,0);
    if(i===Math.floor(.12*fps)){
      assert.ok(c.heading>.25);
      near(c.angleAt(c.time-.2),0);
    }
  }
}
console.log('Fish/dragon rig heading follows the simulation across the angle seam at 30/45/60/120 Hz.');

// Width changes in the tail or collision circle cannot move the anatomical
// pivot. The front of the neck visibly trails the skull during the first bend.
for(const species of ['fish','dragon']){
  const rig=JSON.parse(readFileSync(new URL('../previews/creature-rig/'+species+'_04/rig.json',import.meta.url)));
  const c=new InkCreature(rig,{length:100,speed:0}),e={id:'human',aim:{x:1,y:0},r:60};
  c.v5PlayerDetail=species==='dragon';steerCreature(c,e);
  const s=swimPivotS(species),q={creature:c,fitRadius:60,stableAnchor:{s}};
  const tangent=u=>{
    const i=Math.floor(u*(c.pose.length-1)),a=c.pose[i],b=c.pose[i+1];
    return Math.atan2(a[1]-b[1],a[0]-b[0]);
  };
  let bend=0;
  for(let i=0;i<45;i++){
    const theta=Math.min(Math.PI/2,i*(species==='fish'?5.6:4.25)/60);
    e.aim={x:Math.cos(theta),y:Math.sin(theta)};c.setInput(e.aim.x,e.aim.y);c.update(1/60);
    HeadFirstPainter.prototype.configure(q,e);
    const pivot=q.anchor;
    e.r=80+i;HeadFirstPainter.prototype.configure(q,e);
    near(pivot.x,q.anchor.x);near(pivot.y,q.anchor.y);
    assert.ok(Math.hypot(pivot.x,pivot.y)<=s*c.length+1e-7);
    bend=Math.max(bend,tangent(.065)-tangent(.23));
  }
  assert.ok(bend>(species==='dragon'?.39:.20)&&bend<.7);
}

// Overview frames use the live wave phase, but read no vertices from the
// full-resolution mesh. A bend switches back to live geometry immediately.
{
  const painter=new HeadFirstPainter({assets:{}}),e={id:'fish-1',r:30,x:100,y:100};
  const frames=Array.from({length:48},()=>({canvas:{width:100,height:60},body:[],sections:[]}));
  const atlas={bounds:{x:-50,y:-30,w:100,h:60},frames,seconds:1};
  let skins=0;
  const c={pose:[],layers:[],x:0,y:0,heading:0,wavePhase:Math.PI/3,time:1,
    length:100,sourceCurve:{length:100},mesh:{activeIndices:[0]},
    mapPoint:()=>({x:0,y:0}),mapMesh(){skins++;return [{x:0,y:0}];}};
  const q={species:'fish',asset:{npcAtlas:atlas},stableAnchor:{x:-20,y:0},fitRadius:60,
    creature:c,calibration:{bodySamples:[],bodySections:[]}};
  painter.configure(q,e);painter.syncBody(q,e);
  near(q.bodyPose,8);assert.equal(skins,0);
  c.bentUntil=1.2;painter.configure(q,e);painter.syncBody(q,e);
  assert.equal(q.bodyPose,c.pose);assert.equal(skins,1);
}

const pond={width:1000,height:700};
for(const fps of [30,45,60,120]){
  const hero={x:120,y:350,r:100,facePitch:1.22,faceBearing:Math.PI};
  for(const x of [120,110,101,100,99,95,90,95,99,100,101,500]){
    hero.x=x;
    updateBankSqueeze(hero,pond,1/fps);
    if(x>=100){assert.equal(hero.squeeze,null);continue;}
    const {bulge,shift,clearanceX}=hero.squeeze;
    near(bulge,1+.065*(1-x/100)/.32);
    assert.deepEqual(shift,[0,0]);
    near(hero.x-clearanceX*hero.r*bulge,0);
    assert.ok(clearanceX<1);
    assert.ok(eyeReach(hero)<=.78*Math.sin(1.22));
  }
  near(eyeReach(hero),.78*Math.sin(1.22));
}
// Check the full white ellipses in all gaze directions, including frame 1
// at the tightest allowed corner and all intermediate recovery poses.
for(const x of [68,932])for(const y of [68,632]){
  const hero={x,y,r:100};
  for(let i=0;i<18;i++){
    updateBankSqueeze(hero,pond,1/60);
    const {bulge,shift,clearanceX,clearanceY}=hero.squeeze;
    assert.ok(Math.hypot(clearanceX,clearanceY)<1,'Two straight sides meet in the corner');
    for(const pitch of [0,.5,.96,1.22])for(let k=0;k<72;k++){
      const a=k*Math.PI/36,cs=Math.cos(a),sn=Math.sin(a);
      hero.facePitch=pitch;hero.faceBearing=a;
      const d=eyeReach(hero),h=.182*Math.cos(pitch);
      for(const side of [-1,1]){
        const px=x/100+shift[0]+bulge*(d*cs+side*.21*sn);
        const py=y/100-shift[1]+bulge*(d*sn-side*.21*cs);
        assert.ok(Math.min(px,pond.width/100-px)>bulge*Math.hypot(.105*sn,h*cs));
        assert.ok(Math.min(py,pond.height/100-py)>bulge*Math.hypot(.105*cs,h*sn));
      }
    }
  }
  hero.form={species:'fish'};updateBankSqueeze(hero,pond,1/60);
  assert.equal(hero.squeeze,null);
}
console.log('V6 bank squeeze: 4 cadences, rebound, all corners, full gaze and form reset passed.');

// The actual stem tips in flower_02 and flower_04 must tuck under the pad.
// Exercise every painted leaf, including the trial's two large sanctuaries.
const stems={1:[-119,286,440],3:[-246,-132,290]};
let layouts=0,stalks=0;
for(let seed=0;seed<48;seed++){
  const w=createWorld({tutorial:true,seed,width:3000,height:3000});
  for(const r of [45,80,125,244,330])for(const [x,y] of [
    [1500,1500],[r,r],[3000-r,r],[r,3000-r],[3000-r,3000-r]
  ]){
    const leaf=spawnLeaf(w,{x,y,r,variant:seed%3,angle:seed*Math.PI/24,flowers:3});
    assert.equal(leaf.flowers.length,3);
    for(const f of leaf.flowers){
      assert.ok(f.r*2.45>=r,'A large pad must not dwarf its blossoms');
      assert.equal(f.rotation,undefined,'Plant images never rotate');
      assert.equal(typeof f.flipX,'boolean');
      if(!stems[f.variant])continue;
      const [dx,dy,d]=stems[f.variant],k=f.r*2.45/d;
      const sx=f.flipX?-1:1;
      const tipX=f.x+k*dx*sx,tipY=f.y+k*dy;
      assert.ok(Math.hypot(tipX-x,tipY-y)<r*.8,'Stem points into the pad');
      if(f.variant===1)assert.ok(f.y<y,'Downward stem grows above the leaf');
      if(f.variant===3)assert.ok((f.x-x)*sx>0,'Stem grows toward the leaf from its left or right');
      stalks++;
    }
    layouts++;
  }
}
assert.ok(stalks>1000);
console.log(`V6 lotus: ${layouts} layouts, ${stalks} tucked stems passed.`);

// A swimming turtle is calibrated to the ordinary leaf, not the old tiny
// pickup sphere. Fixed giant trial sanctuaries cannot force a screen-wide rig.
for(const leafRadius of [55,85,95,130,188,330]){
  const w=createWorld({width:3000,height:3000,spawnItems:false,player:{mass:216},
    leaves:[{x:1500,y:1500,r:leafRadius}]});
  const item=spawnItem(w,{type:'turtle',x:500,y:500});
  const cap=Math.max(414,w.startRadius*10.5)/Math.exp(.384)*.49;
  near(item.r,Math.min(leafRadius*1.28,cap));
  assert.ok(item.r<=cap);
  if(leafRadius<=95)assert.ok(item.r>leafRadius);
  for(const [type,lo,hi] of [['fish',.79,.98],['shrimp',.72,.91]]){
    const radii=[];
    for(let i=0;i<12;i++){
      const animal=spawnItem(w,{type,x:500,y:500});
      assert.ok(animal.r>=item.r*lo-1e-8&&animal.r<=item.r*hi+1e-8);
      radii.push(animal.r);
    }
    assert.ok(new Set(radii).size>5,'Animals have a deterministic range of sizes');
  }
}
console.log('V6 animal scale: pad-sized turtle, varied fish and shrimp, opening-screen cap passed.');
