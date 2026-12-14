import {resolveLivingRig} from '../src-v5/game/living-rigs.js';
import {stepShrimpTurn} from '../previews/creature-rig/runtime/ink-creature.mjs';
import {swimPivotS} from './dragon-turn.mjs';

const tau=Math.PI*2, clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const smooth=x=>{const t=clamp(x,0,1);return t*t*(3-2*t);};
const delta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
// Straightened arc length per unit of gameplay radius and transverse radii
// at ten-percent intervals (thousandths of arc length). Measured from the
// alpha-bearing torso sections of each rig; do not include sparse whiskers,
// horns or the empty spaces between a pair of flapping fins.
const koi=[1.355,[46,88,96,89,83,74,48,25,23,57,20]];
const shapes={
  fish_04:koi,fish_04_special:koi,
  fish_01:[1.438,[34,57,81,82,67,46,29,44,69,57,18]],
  fish_02:[1.534,[34,58,70,70,64,55,38,22,23,46,23]],
  shrimp_07:[.924,[39,68,75,76,71,67,56,46,33,30,52]],
  shrimp_04:[.956,[41,64,82,65,65,55,46,42,33,40,28]],
  shrimp_05:[.937,[30,46,55,63,49,45,42,35,31,24,31]],
  turtle_02:[1.349],turtle_08:[1.433],
  dragon_04:[3.412,[19,43,36,41,43,39,40,32,21,19,10]]
};

function makeBody(p,id){
  const species=p.form,shrimp=species==='shrimp',angle=p.angle||0;
  const count=species==='dragon'?45:species==='turtle'?9:29;
  const segments=species==='dragon'?96:48;
  const facing=Math.cos(angle)<0?-1:1;
  return {species,id,segments,heading:angle,clock:0,drive:0,bend:0,
    phase:species==='dragon'?Math.PI*.4:0,
    facing,side:facing,pitch:clamp(Math.asin(Math.sin(angle)),-.55,.55),
    flip:facing===1?0:1,flipSpeed:0,width:1,
    pivot:shrimp?.30:species==='turtle'?.525:swimPivotS(species),
    spine:Array.from({length:segments+1},()=>({x:0,y:0})),
    parts:Array.from({length:count},()=>({x:0,y:0,r:0})),
    history:new Float64Array(128).fill(angle),cursor:0};
}

// Fixed-size history with sub-tick interpolation. It follows simulation
// time; rendering fewer frames must not change the path of the tail.
function past(b,t){
  const steps=Math.min(126,t*60),i=Math.floor(steps),j=(b.cursor-i)&127;
  return b.history[j]+(b.history[(j-1)&127]-b.history[j])*(steps-i);
}

function animate(b,p,dt){
  const a=p.angle||0,dragon=b.species==='dragon';
  if(dt>0){
    const turn=Math.abs(delta(b.heading,a))/dt;
    const bend=Math.min(1,turn/2.8);
    b.bend+=(bend-b.bend)*(-Math.expm1(-dt*(bend>b.bend?8:3.8)));
    b.drive+=(Math.min(1,Math.hypot(p.vx||0,p.vy||0)/125)-b.drive)*(-Math.expm1(-3.8*dt));
    b.phase+=tau*dt*(dragon?.16+.26*b.drive:.38+1.17*b.drive);
    b.clock+=dt;b.cursor=(b.cursor+1)&127;
  }
  b.heading+=delta(b.heading,a);b.history[b.cursor]=b.heading;
  if(b.species==='shrimp')advanceShrimp(b,a,dt);
}

export function advanceShrimp(b,a,dt){
  const x=Math.cos(a),pitch=clamp(Math.asin(Math.sin(a)),-.55,.55);
  if(b.side===undefined||Math.abs(x)>.20)b.side=x<0?-1:1;
  b.pitch??=pitch;
  b.pitch+=(pitch-b.pitch)*(-Math.expm1(-6*dt));
  const target=b.side===1?0:1;
  const f=stepShrimpTurn(b.flip??target,b.flipSpeed??0,target,dt);
  b.flip=f.progress;b.flipSpeed=f.velocity;b.facing=b.flip<=.5?1:-1;
  b.width=Math.abs(Math.cos(Math.PI*smooth(b.flip)));
  return b;
}

function curve(b){
  const dragon=b.species==='dragon',n=b.segments,step=1/n;
  let angle=b.heading+Math.PI;
  const amplitude=dragon?.095+.04*b.drive+.24*b.bend:.07+.31*b.drive;
  for(let i=0;i<n;i++){
    const s=(i+.5)/n;
    const delay=dragon?.82*smooth((s-.04)/.85)+.064*smooth((s-.075)/.18)*(1-smooth((s-.255)/.41)):
      .34*smooth((s-.09)/.85)+.042*smooth((s-.12)/.24)*(1-smooth((s-.36)/.42));
    const wave=dragon?smooth((s-.06)/.25)*Math.cos(s*tau*1.9-b.phase):
      smooth((s-.14)/.86)*Math.sin(b.phase-s*tau*1.1);
    const desired=past(b,delay)+Math.PI+amplitude*wave;
    const limit=(dragon?3.4+2*s:4+2.4*s)*step;
    angle+=clamp(delta(angle,desired),-limit,limit);
    const a=b.spine[i],z=b.spine[i+1];
    z.x=a.x+Math.cos(angle)*step;z.y=a.y+Math.sin(angle)*step;
  }
  sampleSpine(b,b.pivot,b); // b.x/y are the local pivot in unit-length space.
}

export function sampleSpine(b,s,out){
  const u=clamp(s,0,1)*b.segments,i=Math.min(b.segments-1,Math.floor(u));
  const a=b.spine[i],z=b.spine[i+1],t=u-i;
  out.x=a.x+(z.x-a.x)*t;out.y=a.y+(z.y-a.y)*t;
  return out;
}

// Keep the head/neck mobile without rotating the rigid shell. The radii
// below describe overlapping *inscribed* disks, not the width of each slice.
const shell=[[.42,.068],[.36,.075],[.29,.066],[.22,.085],[.14,.175],[.065,.241],[-.02,.292],[-.10,.300],[-.17,.245]];
export function updateFormBody(p,dt=0){
  const id=resolveLivingRig(p.form,p.activeItem?.rigId);
  if(!id)return p.formBody=null;
  const b=p.formBody?.id===id?p.formBody:(p.formBody=makeBody(p,id));
  animate(b,p,dt);
  const turtle=p.form==='turtle',shrimp=p.form==='shrimp';
  const [scale,radii]=shapes[id],len=b.length=p.r*scale;
  if(!turtle&&!shrimp&&(dt||b.curveAngle!==b.heading)){curve(b);b.curveAngle=b.heading;}
  const shellHeading=b.heading-clamp(b.heading-past(b,.24),-.48,.48);
  b.shellHeading=shellHeading;
  const cos=Math.cos(turtle?shellHeading:b.pitch),sin=Math.sin(turtle?shellHeading:b.pitch);
  let reach=0;
  for(let i=0;i<b.parts.length;i++){
    const part=b.parts[i];let x,y,r;
    if(turtle){
      const [u,w]=shell[i],tip=Math.max(0,u-.24);
      x=cos*(u-tip)+Math.cos(b.heading)*tip;y=sin*(u-tip)+Math.sin(b.heading)*tip;r=w;
    }else{
      const s=.026+.949*i/(b.parts.length-1),u=s*10,j=Math.floor(u);
      r=(radii[j]+(radii[j+1]-radii[j])*(u-j))*.001;
      if(shrimp){
        x=(b.pivot-s)*cos*b.facing*b.width;y=(b.pivot-s)*sin;
        r*=.32+.68*b.width;
      }else{
        sampleSpine(b,s,part);x=part.x-b.x;y=part.y-b.y;
      }
    }
    part.x=p.x+x*len;part.y=p.y+y*len;part.r=r*len;
    reach=Math.max(reach,Math.sqrt(x*x+y*y)+r);
  }
  b.reach=reach*len;
  return b;
}
