// Nine V6 pond personalities adapted from the archived seven AI profiles,
// competitor and passive drifter. They keep the V6 feeding rules and budget.
export const RIVAL_PROFILES=Object.freeze({
  aggressive:{reaction:.32,hunt:1.8,risk:.90,lead:.25},
  conservative:{reaction:.48,hunt:.85,risk:.26,lead:.1},
  flee:{reaction:.30,hunt:.65,risk:.09,lead:.1},
  opportunist:{reaction:.37,hunt:1.4,risk:.55,lead:.45},
  expert:{reaction:.20,hunt:1.65,risk:.65,lead:.85},
  balanced:{reaction:.52,hunt:1.1,risk:.5,lead:.3},
  novice:{reaction:.95,hunt:.8,risk:.68,lead:0},
  competitor:{reaction:.22,hunt:1.9,risk:.4,lead:.7},
  drift:{reaction:.9,hunt:0,risk:0,lead:0}
});
const hypot=Math.hypot;
const protectedRival=e=>e.bankMajor||e.major||e.cornerBoss||e.id==='first-blue'||e.id==='second-blue';
export function rivalIntent(w,e,speed=e.huntSpeed||e.aiSpeed){
  const p=RIVAL_PROFILES[e.personality]||RIVAL_PROFILES.balanced;
  const nearby=w.enemies.filter(o=>o!==e&&o.mass>0&&hypot(o.x-e.x,o.y-e.y)<Math.max(360,e.r*4.5));
  const hero=w.player;
  let threatX=0,threatY=0,danger=0;
  for(const o of [...nearby,hero]){
    if(o.mass<=e.mass*1.06)continue;
    const dx=e.x-o.x,dy=e.y-o.y,d=hypot(dx,dy)||.01,reach=e.r+o.r+110;
    const risk=Math.max(0,1-d/reach);
    if(risk>0){threatX+=dx/d*risk;threatY+=dy/d*risk;danger=Math.max(danger,risk);}
  }
  if(p.hunt===0)return {x:e.vx*.94,y:e.vy*.94,delay:p.reaction,intent:'drift'};
  if((e.personality==='flee'&&danger>.05)||(danger>p.risk+0.09)){
    const k=speed/Math.max(.001,hypot(threatX,threatY));
    return {x:threatX*k,y:threatY*k,delay:p.reaction,intent:'flee'};
  }
  let target=null,score=Infinity;
  const pool=w.enemies.filter(o=>o!==e&&o.mass>0&&o.mass<e.mass*.995&&!protectedRival(o)&&(o.school===e.school||((e.personality==='competitor'||e.personality==='expert'||e.personality==='aggressive')&&hypot(o.x-e.x,o.y-e.y)<320)));
  // The opening catch is always available. Strong late rivals may also
  // pursue the player, but only after the first seconds of exploration.
  if(w.time>12&&hero.mass<e.mass*.96&&hypot(hero.x-e.x,hero.y-e.y)<Math.max(190,e.r+hero.r+115)&&['aggressive','expert','competitor'].includes(e.personality))pool.push(hero);
  for(const o of pool){
    const d=hypot(o.x-e.x,o.y-e.y);
    const s=(d+20)/Math.pow(Math.max(1,o.mass/e.mass*10),p.hunt*.35);
    if(s<score){score=s;target=o;}
  }
  if(!target)return {x:e.vx*.90,y:e.vy*.90,delay:p.reaction,intent:'search'};
  const lead=Math.min(1,hypot(target.x-e.x,target.y-e.y)/Math.max(1,speed))*p.lead;
  let dx=target.x-e.x+(target.vx||0)*lead,dy=target.y-e.y+(target.vy||0)*lead;
  if(e.personality==='novice'){dx+=Math.sin(w.time*1.7+e.x*.02)*25;dy+=Math.cos(w.time*1.3+e.y*.02)*25;}
  const k=speed/Math.max(1,hypot(dx,dy));
  return {x:dx*k,y:dy*k,delay:p.reaction,intent:'hunt'};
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
