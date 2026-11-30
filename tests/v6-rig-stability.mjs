import assert from 'node:assert/strict';
import {orientedEnvelope,HeadFirstPainter} from '../src-v6/creature-painter.mjs';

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
