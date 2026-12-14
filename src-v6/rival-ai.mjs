import {visibleFood} from './food-field.mjs';

// The seven V4/V5 temperaments, competitive swimmer and passive drifter,
// scored against V6's continuous feeding, actual rim distances and islands.
export const RIVAL_PROFILES=Object.freeze({
  aggressive:{reaction:.32,hunt:1.7,food:.7,risk:.90,lead:.25},
  conservative:{reaction:.48,hunt:.25,food:1.4,risk:.25,lead:.1},
  flee:{reaction:.30,hunt:.08,food:1.1,risk:.12,lead:.1},
  opportunist:{reaction:.37,hunt:1.1,food:.9,risk:.55,lead:.45},
  expert:{reaction:.20,hunt:1.45,food:1.2,risk:.70,lead:.96},
  balanced:{reaction:.52,hunt:.85,food:1.1,risk:.5,lead:.3},
  novice:{reaction:.95,hunt:.55,food:.85,risk:.65,lead:0},
  competitor:{reaction:.22,hunt:1.9,food:2.6,risk:.35,lead:.7},
  drift:{reaction:.9,hunt:0,food:0,risk:0,lead:0}
});
const hypot=Math.hypot;
const protectedRival=e=>(e.bankMajor&&(e.patrol||!e.personality))||e.major||e.cornerBoss||e.id==='first-blue'||e.id==='second-blue';
const canHunt=(e,o)=>o.mass>0&&o.mass<e.mass*.98&&!(e.mass>=e.feedingLimit)&&
  o.form!=='turtle'&&o.form!=='dragon';

// Invalidate a stale decision at simulation speed, not at the next personality
// update: a near-peer can overtake its hunter by collecting a single flake.
export function checkPursuit(w,e){
  if(e.intent!=='hunt')return;
  const target=e.targetId===w.player.id?w.player:w.enemies.find(o=>o.id===e.targetId);
  if(target&&canHunt(e,target))return;
  e.targetId=undefined;e.intent='search';e.nextHunt=0;
}

// Do not make a beeline for food behind a larger body or inside a leaf.
// Test a short fan against the path, not just the destination. Retain a
// preferred passing side while rounding a moving obstacle.
function passAround(w,e,motion,threats){
  const speed=hypot(motion.x,motion.y);
  if(!speed)return motion;
  const reach=Math.max(20,speed*(motion.delay+.65));
  const blocks=[...threats,...(w.leaves??[])].filter(o=>
    (o.x-e.x)**2+(o.y-e.y)**2<(o.r+e.r+reach+8)**2);
  if(!blocks.length)return motion;
  const angle=Math.atan2(motion.y,motion.x),side=e.turnSide||1;
  let min=Infinity,best=0;
  for(const offset of [0,.52,-.52,1,-1,1.5,-1.5,1.95,-1.95,2.6,-2.6,Math.PI]){
    const a=angle+offset*side,ux=Math.cos(a),uy=Math.sin(a);
    let cost=Math.abs(offset)+(offset<0?.23:0);
    if(e.x+ux*reach<e.r||e.y+uy*reach<e.r||e.x+ux*reach>w.width-e.r||e.y+uy*reach>w.height-e.r)cost+=3;
    for(const b of blocks){
      const dx=b.x-e.x,dy=b.y-e.y,along=dx*ux+dy*uy;
      if(along<=0)continue;
      const t=Math.min(reach,along),gap=hypot(dx-ux*t,dy-uy*t)-e.r-b.r;
      if(gap<7)cost+=5+(7-gap)/reach;
    }
    if(!cost)return motion;
    if(cost<min){min=cost;best=offset*side;}
  }
  if(best){
    motion.turnSide=Math.sign(best);
    motion.x=Math.cos(angle+best)*speed;motion.y=Math.sin(angle+best)*speed;
  }
  return motion;
}

// A sentry stays by its gate, a timid mote makes short excursions and a
// drifter rides the authored current. None of them pursue the player.
export function patrolIntent(w,e){
  const phase=e.phase+w.time*(.23+.06*Math.cos(e.phase));
  const delay=.91+.17*Math.sin(e.phase),speed=e.patrolSpeed;
  let x,y;
  if(e.patrol==='current'){
    const a=Math.atan2(e.vy,e.vx);
    x=Math.cos(a)*speed;y=Math.sin(a)*speed;
  }else{
    x=e.homeX+e.homeRadius*.82*Math.cos(phase)-e.x;
    y=e.homeY+e.homeRadius*.72*Math.sin(phase*1.36)-e.y;
    const k=speed/Math.max(1,speed,hypot(x,y));
    x*=k;y*=k;
  }
  const threats=[];
  for(const o of w.enemies){
    if(o===e||o.mass<e.mass||Math.abs(o.x-e.x)>o.r+e.r+65)continue;
    if((o.x-e.x)**2+(o.y-e.y)**2<(o.r+e.r+65)**2)threats.push(o);
  }
  const p=w.player;
  if(p.mass<=e.mass)threats.push(p);
  if(p.mass>e.mass&&e.personality==='flee'&&hypot(p.x-e.x,p.y-e.y)<p.r+e.r+38)
    return {...evade(w,e,p,threats,speed),delay,intent:'flee'};
  return passAround(w,e,{x,y,delay,intent:e.patrol},threats);
}

// Flee along a clear arc, not straight into the next predator or the bank.
function evade(w,e,danger,threats,speed){
  const angle=Math.atan2(e.y-danger.y,e.x-danger.x);
  let best=-Infinity,heading=angle;
  for(const turn of [0,.55,-.55,1.1,-1.1,1.65,-1.65,2.2,-2.2]){
    const a=angle+turn,x=e.x+Math.cos(a)*speed,y=e.y+Math.sin(a)*speed;
    const bank=Math.min(x,y,w.width-x,w.height-y)-e.r;
    let score=-Math.abs(turn)*12+Math.min(0,bank)*4;
    for(const t of threats)score-=Math.max(0,e.r+t.r+speed*2-hypot(x-t.x,y-t.y));
    for(const l of w.leaves??[])score-=Math.max(0,e.r+l.r-hypot(x-l.x,y-l.y))*2;
    if(score>best){best=score;heading=a;}
  }
  return {x:Math.cos(heading)*speed,y:Math.sin(heading)*speed};
}

export function rivalIntent(w,e,speed=e.huntSpeed||e.aiSpeed){
  const role=e.personality,p=RIVAL_PROFILES[role]||RIVAL_PROFILES.balanced;
  const delay=p.reaction,hero=w.player,arena=e.arena;
  if(role==='drift'){
    const obstacles=w.enemies.filter(o=>o!==e&&o.mass>=e.mass);
    if(hero.mass>=e.mass)obstacles.push(hero);
    return passAround(w,e,{x:e.vx,y:e.vy,delay,intent:'drift'},obstacles);
  }
  const sight=arena?.sight??360,grace=arena?.grace??12;
  const recovering=w.time<e.breakUntil||w.time<w.clearUntil;
  const threats=[];
  let danger=null,nearest=12+speed*(1.3-p.risk*1.17+(e.intent==='flee'?.48:0));
  let target=null,score=0,intent='search';
  for(let i=0;i<=w.enemies.length;i++){
    const o=i===w.enemies.length?hero:w.enemies[i];
    if(o===e||(e.id&&o.id===e.id)||o.mass<=0)continue;
    const gap=hypot(e.x-o.x,e.y-o.y)-e.r-o.r;
    if(gap>sight)continue;
    if(o.mass>=e.mass*.98 || (o===hero&&recovering)){
      threats.push(o);
      const clearance=o===hero&&recovering?speed*1.25+25:nearest;
      if(gap<clearance&&(!danger||gap<nearest)){danger=o;nearest=gap;}
      continue;
    }
    if(p.hunt<.15||!canHunt(e,o))continue;
    if(o===hero){
      if(w.time<grace||p.hunt<.8||o.mass<e.mass*.12)continue;
    }else if(protectedRival(o)||((o.patrol||!o.personality)&&o.school===undefined))continue;
    // Opportunists steal a target already being chased. A competitive
    // swimmer prefers a sustained chase; an aggressive one seeks the player.
    const stolen=role==='opportunist'&&w.enemies.some(h=>h!==e&&h.intent==='hunt'&&h.targetId===o.id);
    const focus=o===hero?(role==='aggressive'?3.4:2.4):stolen?2.3:1;
    const locked=e.targetId&&e.targetId===o.id;
    const lock=locked?(gap<=0?3:w.time-e.chaseSince>2.4?.45:1.35):1;
    const value=p.hunt*focus*lock*(1+o.mass/e.mass)/(1+Math.max(0,gap)/speed*.65);
    if(value>score){target=o;score=value;intent='hunt';}
  }
  // An aggressive swimmer may still chase smaller prey *away* from danger.
  // It never turns back through a larger swimmer to reach a meal.
  if(danger&&!(role==='aggressive'&&target&&danger!==hero&&
      (target.x-e.x)*(danger.x-e.x)+(target.y-e.y)*(danger.y-e.y)<0))
    return {...evade(w,e,danger,threats,speed),delay,intent:'flee'};
  // Use the field's spatial index; never scan every flake on the painting.
  if(score<p.food*.42&&w.foodField){
    const reach=e.r+140;
    for(const f of visibleFood(w.foodField,e.x-reach,e.y-reach,e.x+reach,e.y+reach)){
      const d=hypot(e.x-f.x,e.y-f.y);
      const value=p.food*(.20+.09*f.mass)/(1+Math.max(0,d-e.r)/95);
      if(value>score){target=f;score=value;intent='forage';}
    }
  }
  if(!target){
    const a=Math.atan2(e.vy,e.vx)+.23;
    return passAround(w,e,{x:Math.cos(a)*speed*.72,y:Math.sin(a)*speed*.72,delay,intent},threats);
  }
  const d=hypot(target.x-e.x,target.y-e.y);
  const lead=Math.min(1,Math.max(0,d-e.r-target.r)/speed)*p.lead;
  let dx=target.x-e.x+(target.vx||0)*lead,dy=target.y-e.y+(target.vy||0)*lead;
  if(role==='novice'){dx+=Math.sin(w.time*1.7+e.x*.02)*25;dy+=Math.cos(w.time*1.3+e.y*.02)*25;}
  // Slow down inside the prey rather than repeatedly shooting past its rim.
  const k=speed/Math.max(speed*delay,hypot(dx,dy));
  return passAround(w,e,{x:dx*k,y:dy*k,delay,intent,targetId:target.id},threats);
}

// Evaluate a fan of possible headings over a short look-ahead. There is no
// solid collision or forced repositioning; dense obstacles can be overlapped.
export function wildlifeHeading(w,item,vx,vy){
  const speed=hypot(vx,vy);
  if(speed<.05)return {x:vx,y:vy};
  const angle=Math.atan2(vy,vx),horizon=Math.max(45,Math.min(145,item.r*.65+speed*1.7));
  const obstacles=w.enemies.filter(e=>hypot(e.x-item.x,e.y-item.y)<e.r+item.r+horizon+35);
  if(!obstacles.length){
    if(item.swim)item.swim.detour=undefined;
    return {x:vx,y:vy};
  }
  // Prefer the same gap until it genuinely becomes less safe. A pair
  // of almost-equivalent routes must not alternate every frame.
  const detour=item.swim?.detour;
  let best=Infinity,heading=angle;
  for(const offset of [0,.35,-.35,.7,-.7,1.05,-1.05,1.57,-1.57,2.18,-2.18,Math.PI]){
    const a=angle+offset,ux=Math.cos(a),uy=Math.sin(a);
    let cost=Math.abs(offset)*.55;
    if(detour!==undefined)cost+=.8*(1-Math.cos(a-detour));
    for(const e of obstacles){
      const dx=e.x-item.x,dy=e.y-item.y,along=Math.max(0,Math.min(horizon,dx*ux+dy*uy));
      const min=hypot(dx-ux*along,dy-uy*along),reach=e.r+item.r*.72+12;
      if(min<reach)cost+=5*(1-min/reach)+Math.max(0,(dx*ux+dy*uy)/reach)*.6;
      if(hypot(dx,dy)<reach&&dx*ux+dy*uy>0)cost+=3;
    }
    if(item.x+ux*horizon<12||item.x+ux*horizon>w.width-12||item.y+uy*horizon<12||item.y+uy*horizon>w.height-12)cost+=2;
    if(cost<best){best=cost;heading=a;}
  }
  if(item.swim)item.swim.detour=heading;
  return {x:Math.cos(heading)*speed,y:Math.sin(heading)*speed};
}
