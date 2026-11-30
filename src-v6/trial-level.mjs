import {POND_ARTWORKS} from './artworks.mjs';
import {START_MASS} from './levels-scale.mjs';

export const TRIAL={
  id:'trial',kind:'trial',index:0,artworkIndex:0,
  title:{zh:'体验关卡',ja:'体験ステージ',en:'Trial stage'},
  subtitle:{
    zh:'吸收比自己小的墨团，逐渐成长。成为池中最大、吸尽大敌，将游过的墨迹连成一幅画。',
    ja:'小さな墨玉を吸収して成長しよう。大きな敵を吸収し、泳いだ跡から絵を浮かび上がらせよう。',
    en:'Absorb smaller motes and grow into the largest body in the pond. Absorb the largest silhouettes to reveal the painting.'
  }
};

// A Fibonacci backbone with increasingly near-doubling giant meals.
// Satellites are distributed by their anchor's tier, never as random equal
// rivals; their budget is deliberately too small to skip the next giant.
const units=[Math.round(START_MASS*.94),264];
while(units.length<13)units.push(units.at(-1)+units.at(-2));
export const TRIAL_LADDER=[...units,135000,245000,460000,870000];
const masses=TRIAL_LADDER;
const radius=mass=>2*Math.sqrt(mass);

export function makeTrial(seed,rng,variant=0){
  const art=POND_ARTWORKS[TRIAL.artworkIndex];
  const width=art.width*11,height=art.height*11;
  const point=(u,v)=>({x:u*width,y:v*height});
  const start=point(.24,.46);
  const inlet=(x,y)=>({x:start.x+x,y:start.y+y});
  const cfg={id:TRIAL.id,kind:'trial',index:0,seed,width,height,speed:132,sipDurationScale:.95,foodSpacing:142,foodMassScale:.38,flowerMass:36,
    player:{...start,mass:START_MASS,angle:0},tutorial:false,spawnItems:true,nextItem:8,itemInterval:13,
    enemies:[],leaves:[],items:[],drops:[]};
  function leaf(id,pos,r,stored,flowers){cfg.leaves.push({id,...pos,r,stored,flowers});}
  leaf('home-lotus',inlet(-275,320),146,20,1);
  leaf('north-lotus',point(.37,.26),244,14,1);
  leaf('shelter-lotus',point(.47,.74),330,12,1);
  leaf('east-lotus',point(.78,.60),188,25,1);
  function item(type,pos,swimRange){
    cfg.items.push({id:'trial-'+type+'-'+cfg.items.length,type,...pos,swimRange});
  }
  item('fish',inlet(175,90),34);item('shrimp',inlet(265,-190),40);item('turtle',inlet(340,165),36);
  item('shrimp',point(.33,.26),40);item('fish',point(.62,.40),62);item('turtle',point(.72,.70),42);

  function add(id,type,mass,pos,extra={}){
    const angle=rng()*Math.PI*2,v=(type==='hole'?.8:1.1)+rng()*1.2;
    const e={id,type,...pos,mass,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,homeRadius:16,...extra};
    cfg.enemies.push(e);return e;
  }
  function clear(x,y,r,pad=25){
    if(x<r+20||x>width-r-20||y<r+20||y>height-r-20)return false;
    if(Math.hypot(x-start.x,y-start.y)<r+radius(START_MASS)+35)return false;
    // Keep the line from spawn to its first meal navigable in every seed.
    const dx=x-start.x,dy=y-start.y;
    const along=Math.max(0,Math.min(1,(115*dx+3*dy)/(115**2+9)));
    if((dx!==115||dy!==3)&&Math.hypot(dx-115*along,dy-3*along)<r+radius(START_MASS)+22)return false;
    if(cfg.leaves.some(l=>Math.hypot(x-l.x,y-l.y)<r+l.r+25))return false;
    if(cfg.items.some(i=>Math.hypot(x-i.x,y-i.y)<r+30))return false;
    return cfg.enemies.every(e=>Math.hypot(x-e.x,y-e.y)>r+radius(e.mass)+pad);
  }
  function place(ideal,r,pad=30){
    if(clear(ideal.x,ideal.y,r,pad))return ideal;
    for(let d=25;d<Math.max(width,height);d+=55){
      const offset=rng()*Math.PI*2;
      for(let k=0;k<24;k++){
        const a=offset+k*Math.PI/12,x=ideal.x+Math.cos(a)*d,y=ideal.y+Math.sin(a)*d;
        if(clear(x,y,r,pad))return{x,y};
      }
    }
    throw new Error('No room for trial mass '+r);
  }
  // Compact opening and middle schools, followed by wide shoreline giants.
  // Set the giant cores first to guarantee valid clear starts, then place
  // the smaller bodies into the remaining water without overlapping them.
  const ladder=[
    ['trial-first-blue','spike',inlet(115,3)],
    ['trial-step-1','hole',inlet(310,-40)],
    ['trial-step-2','spike',inlet(450,-250)],
    ['trial-step-3','hole',inlet(635,100)],
    ['trial-step-4','spike',inlet(960,-125)],
    ['trial-step-5','hole',point([.43,.47,.39,.45][variant],.43)],
    ['trial-step-6','spike',point(.35,[.34,.37,.31,.39][variant])],
    ['trial-step-7','hole',point(.26,.27)],
    ['trial-step-8','spike',point([.50,.59,.47,.43][variant],.49)],
    ['trial-step-9','hole',point(.72,.54)],
    ['trial-step-10','spike',point(.60,[.68,.72,.62,.77][variant])],
    ['trial-step-11','hole',point(.47,.83)],
    ['trial-deep-adult','spike',point(.54,.35),{major:true}],
    ['trial-nw-adult','spike',point(.15,.13),{cornerBoss:true,cornerSlot:'nw'}],
    ['trial-se-adult','hole',point(.80,.84),{cornerBoss:true,cornerSlot:'se'}],
    ['trial-sw-adult','spike',point(.21,.84),{cornerBoss:true,cornerSlot:'sw'}],
    ['trial-ne-adult','hole',point(.765,.16),{cornerBoss:true,cornerSlot:'ne'}]
  ];
  const main=[];
  for(let tier=ladder.length-1;tier>=0;tier--){
    const [id,type,ideal,flags]=ladder[tier];
    const pos=place(ideal,radius(masses[tier]),45);
    main[tier]=add(id,type,masses[tier],pos,tier===0?{vx:0,vy:0}:flags||{});
  }
  // Each tier carries a local school of 5–9 lower-mass enemies. Unlike an
  // isolated single catch, a player can chain near-by targets and see larger
  // silhouettes further ahead. Late schools weigh only 1.6% of their giant.
  for(let tier=0;tier<main.length;tier++){
    const anchor=main[tier],n=tier<5?9:6;
    const schoolBudget=Math.max(n*(START_MASS+35),Math.round(anchor.mass*.012));
    for(let j=0;j<n;j++){
      const m=Math.max(START_MASS+10,Math.round(schoolBudget/n*(.90+.25*rng()))),r=radius(m);
      let pos;
      for(let attempt=0;attempt<140;attempt++){
        const a=rng()*Math.PI*2;
        const d=radius(anchor.mass)+r+(tier<5?38:tier<13?120:550)+rng()*(tier<5?160:tier<13?330:410);
        const x=anchor.x+Math.cos(a)*d,y=anchor.y+Math.sin(a)*d;
        if(clear(x,y,r,20)&&main.slice(Math.max(tier+1,13)).every(e=>Math.hypot(x-e.x,y-e.y)>radius(e.mass)+radius(Math.min(150000,anchor.mass*2))+r+70)){pos={x,y};break;}
      }
      if(!pos)pos=place(anchor,r,20);
      add('trial-school-'+tier+'-'+j,j%3===0?'hole':'spike',m,pos,{homeRadius:8});
    }
  }
  // Small visible ink flecks along the first few route segments, not another
  // mass ladder.
  for(let k=0;k<6;k++){
    const a=k?main[k-1]:start,b=main[k];
    const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/90);
    for(let j=1;j<n;j++){
      const t=j/n;
      cfg.drops.push({x:a.x+(b.x-a.x)*t+12*(rng()-.5),
        y:a.y+(b.y-a.y)*t+12*(rng()-.5),mass:.7+.7*rng()});
    }
  }
  return cfg;
}
