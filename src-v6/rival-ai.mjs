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
const protectedRival=e=>(e.bankMajor&&!e.personality)||e.major||e.cornerBoss||e.id==='first-blue'||e.id==='second-blue';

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
  if(role==='drift')return {x:e.vx,y:e.vy,delay,intent:'drift'};
  const sight=arena?.sight??360,grace=arena?.grace??12;
  const threats=[];
  let danger=null,nearest=18+speed*(1.5-p.risk*1.45);
  let target=null,score=0,intent='search';
  for(let i=0;i<=w.enemies.length;i++){
    const o=i===w.enemies.length?hero:w.enemies[i];
    if(o===e||o.mass<=0)continue;
    const gap=hypot(e.x-o.x,e.y-o.y)-e.r-o.r;
    if(gap>sight)continue;
    if(o.mass>e.mass*1.04){
      // Reckless hunters ignore ordinary hazards but yield to a larger
      // swimmer. Skittish and cautious rivals turn much earlier.
      if(role==='aggressive'&&o!==hero&&!o.personality&&!o.major&&!o.cornerBoss)continue;
      threats.push(o);
      if(gap<nearest){danger=o;nearest=gap;}
      continue;
    }
    if(p.hunt<.15||o.mass>=e.mass*.995||e.mass>=e.feedingLimit)continue;
    if(o===hero){
      if(w.time<grace||p.hunt<.8||o.mass<e.mass*.12||w.time<e.breakUntil)continue;
    }else if(protectedRival(o)||(!o.personality&&o.school===undefined))continue;
    // Opportunists steal a target already being chased. A competitive
    // swimmer prefers a sustained chase; an aggressive one seeks the player.
    const stolen=role==='opportunist'&&w.enemies.some(h=>h!==e&&h.intent==='hunt'&&h.targetId===o.id);
    const focus=o===hero?(role==='aggressive'?3.4:2.4):stolen?2.3:1;
    const locked=e.targetId&&e.targetId===o.id;
    const lock=locked?(gap<=0?3:w.time-e.chaseSince>2.4?.45:1.35):1;
    const value=p.hunt*focus*lock*(1+o.mass/e.mass)/(1+Math.max(0,gap)/speed*.65);
    if(value>score){target=o;score=value;intent='hunt';}
  }
  if(danger)return {...evade(w,e,danger,threats,speed),delay,intent:'flee'};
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
    return {x:Math.cos(a)*speed*.72,y:Math.sin(a)*speed*.72,delay,intent};
  }
  const d=hypot(target.x-e.x,target.y-e.y);
  const lead=Math.min(1,Math.max(0,d-e.r-target.r)/speed)*p.lead;
  let dx=target.x-e.x+(target.vx||0)*lead,dy=target.y-e.y+(target.vy||0)*lead;
  if(role==='novice'){dx+=Math.sin(w.time*1.7+e.x*.02)*25;dy+=Math.cos(w.time*1.3+e.y*.02)*25;}
  // Slow down inside the prey rather than repeatedly shooting past its rim.
  const k=speed/Math.max(speed*delay,hypot(dx,dy));
  return {x:dx*k,y:dy*k,delay,intent,targetId:target.id};
}

// Evaluate a fan of possible headings over a short look-ahead. There is no
// solid collision or forced repositioning; dense obstacles can be overlapped.
export function wildlifeHeading(w,item,vx,vy){
  const speed=hypot(vx,vy);
  if(speed<.05)return {x:vx,y:vy};
  const angle=Math.atan2(vy,vx),horizon=Math.max(45,Math.min(145,item.r*.65+speed*1.7));
  const obstacles=w.enemies.filter(e=>hypot(e.x-item.x,e.y-item.y)<e.r+item.r+horizon+35);
  if(!obstacles.length)return {x:vx,y:vy};
  let best=Infinity,heading=angle;
  for(const offset of [0,.35,-.35,.7,-.7,1.05,-1.05,1.57,-1.57,2.18,-2.18,Math.PI]){
    const a=angle+offset,ux=Math.cos(a),uy=Math.sin(a);
    let cost=Math.abs(offset)*.55;
    for(const e of obstacles){
      const dx=e.x-item.x,dy=e.y-item.y,along=Math.max(0,Math.min(horizon,dx*ux+dy*uy));
      const min=hypot(dx-ux*along,dy-uy*along),reach=e.r+item.r*.72+12;
      if(min<reach)cost+=5*(1-min/reach)+Math.max(0,(dx*ux+dy*uy)/reach)*.6;
      if(hypot(dx,dy)<reach&&dx*ux+dy*uy>0)cost+=3;
    }
    if(item.x+ux*horizon<12||item.x+ux*horizon>w.width-12||item.y+uy*horizon<12||item.y+uy*horizon>w.height-12)cost+=2;
    if(cost<best){best=cost;heading=a;}
  }
  return {x:Math.cos(heading)*speed,y:Math.sin(heading)*speed};
}
