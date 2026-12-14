import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {InkCreature,projectPoint,sampleCurve} from '../previews/creature-rig/runtime/ink-creature.mjs';
import {LIVING_VARIANTS} from '../src-v5/game/living-rigs.js';
import {HeadFirstPainter,steerCreature} from '../src-v6/creature-painter.mjs';
import {advanceShrimp,updateFormBody} from '../src-v6/form-body.mjs';

for(const [species,ids] of Object.entries(LIVING_VARIANTS))for(const id of ids){
  const p={form:species,activeItem:{rigId:id},x:341,y:210,r:80,angle:0,vx:100,vy:0};
  const b=updateFormBody(p);
  const rig=JSON.parse(readFileSync(new URL('../previews/creature-rig/'+id+'/rig.json',import.meta.url)));
  const c=new InkCreature(rig,{length:100,speed:0});
  if(species==='turtle')c.layers=rig.layers.map(l=>({...l,anchor:projectPoint(c.sourceCurve,...l.pivot)}));
  const q={species,creature:c},e={id:'human',formBody:b,aim:{x:1,y:0},r:p.r};
  c.v5PlayerDetail=species==='dragon';steerCreature(c,e);
  const touches=(x,y)=>b.parts.some(d=>Math.hypot(x-d.x,y-d.y)<=d.r);
  assert.ok(!touches(p.x,p.y+p.r*.8),id+' must not pick up on the outer ring');
  if(species==='dragon')assert.ok(b.reach>2*p.r);
  for(let n=0;n<120;n++){
    p.angle=n*.065;
    assert.equal(updateFormBody(p,1/60),b);
    assert.ok(touches(p.x,p.y),id+' body lost its pivot');
    assert.ok(b.parts.every(d=>d.r>0&&Math.hypot(d.x-p.x,d.y-p.y)+d.r<=b.reach+1e-8));
    if(n%2)continue; // Drop alternate render frames, never simulation ticks.
    e.aim.x=Math.cos(p.angle);e.aim.y=Math.sin(p.angle);
    c.update(1/30);HeadFirstPainter.prototype.configure(q,e);
    if(species==='shrimp'){assert.equal(c.facing,b.facing);assert.equal(c.inclination,b.pitch);}
    if(species==='turtle')assert.ok(Math.abs(c.shellHeading-b.shellHeading)<1e-8);
    if(species==='fish'||species==='dragon')b.parts.forEach((d,i)=>{
      const v=sampleCurve(c.targetCurve,.026+.949*i/(b.parts.length-1));
      assert.ok(Math.hypot((v.x-q.anchor.x)*q.scale+p.x-d.x,(v.y-q.anchor.y)*q.scale+p.y-d.y)<1e-7,id);
    });
  }
  p.form='ink';assert.equal(updateFormBody(p),null);
}
const shrimp={};
for(let n=0;n<180;n++){
  advanceShrimp(shrimp,Math.PI/2+(n%2?.05:-.05),1/60);
  assert.equal(shrimp.facing,1,'near-vertical travel must not flip a resting shrimp');
}
console.log('V6 form bodies: ten rigs, spine overlays, contact bounds and shrimp direction passed.');
