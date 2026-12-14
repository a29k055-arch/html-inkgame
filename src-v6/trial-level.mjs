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

// The growth ladder fixes mass; positions and optional rivals give each meal several approaches.
const units=[Math.round(START_MASS*.94),264];
while(units.length<13)units.push(units.at(-1)+units.at(-2));
export const TRIAL_LADDER=[...units,135000,275000,530000,1020000];
const masses=TRIAL_LADDER;
const radius=mass=>2*Math.sqrt(mass);

export function makeTrial(seed,rng,variant=0){
  const art=POND_ARTWORKS[TRIAL.artworkIndex];
  const width=art.width*11,height=art.height*11;
  const point=(u,v)=>({x:u*width,y:v*height});
  const start=point(.24,.46);
  const inlet=(x,y)=>({x:start.x+x,y:start.y+y});
  const cfg={id:TRIAL.id,kind:'trial',index:0,seed,width,height,speed:142,sipDurationScale:.58,foodSpacing:142,foodMassScale:.38,flowerMass:36,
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
  // Leave the opening catch clear, with three distinct short swims to a form.
  item('fish',inlet(225,175),34);item('shrimp',inlet(265,-190),40);item('turtle',inlet(80,440),36);
  item('shrimp',point(.33,.26),40);item('fish',point(.62,.40),62);item('turtle',point(.72,.70),42);

  // Index occupied bounds while packing the pond. A rejected candidate only
  // visits bodies in its own neighbourhood, including giants spanning many cells.
  const cellSize=420,columns=Math.ceil(width/cellSize);
  const buckets=Array.from({length:columns*Math.ceil(height/cellSize)},()=>[]);
  const tile=value=>Math.floor(value/cellSize);
  let query=0;
  function add(id,type,mass,pos,extra={}){
    const angle=rng()*Math.PI*2,v=(type==='hole'?.8:1.1)+rng()*1.2;
    const e={id,type,...pos,mass,vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,homeRadius:16,...extra};
    const r=radius(mass),disk={x:pos.x,y:pos.y,r,seen:0};
    for(let y=tile(pos.y-r);y<=tile(pos.y+r);y++){
      for(let x=tile(pos.x-r);x<=tile(pos.x+r);x++)buckets[y*columns+x].push(disk);
    }
    cfg.enemies.push(e);return e;
  }
  const phase=[-.68,1.92,2.94,.76][variant];
  const polar=(angle,distance)=>inlet(Math.cos(angle+phase)*distance,Math.sin(angle+phase)*distance);
  const first=polar(0,112);
  function clear(x,y,r,pad=25){
    if(x<r+20||x>width-r-20||y<r+20||y>height-r-20)return false;
    if(Math.hypot(x-start.x,y-start.y)<r+radius(START_MASS)+35)return false;
    // Keep the line from spawn to its first meal navigable in every seed.
    const dx=x-start.x,dy=y-start.y,fx=first.x-start.x,fy=first.y-start.y;
    const along=Math.max(0,Math.min(1,(fx*dx+fy*dy)/(fx*fx+fy*fy)));
    if((x!==first.x||y!==first.y)&&Math.hypot(dx-fx*along,dy-fy*along)<r+radius(START_MASS)+22)return false;
    if(cfg.leaves.some(l=>Math.hypot(x-l.x,y-l.y)<r+l.r+25))return false;
    if(cfg.items.some(i=>Math.hypot(x-i.x,y-i.y)<r+30))return false;
    const extent=r+pad,serial=++query;
    const top=tile(Math.max(0,y-extent)),bottom=tile(Math.min(height-1,y+extent));
    const left=tile(Math.max(0,x-extent)),right=tile(Math.min(width-1,x+extent));
    for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
      for(const disk of buckets[row*columns+col]){
        if(disk.seen===serial)continue;
        disk.seen=serial;
        const dx=x-disk.x,dy=y-disk.y,reach=extent+disk.r;
        if(dx*dx+dy*dy<=reach*reach)return false;
      }
    }
    return true;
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
  // Put the biggest footprints down first. The early rungs alternate sides of the inlet.
  function shore(tier,side){
    const margin=radius(masses[tier])*1.065+12;
    return {x:side.endsWith('w')?margin:width-margin,y:side.startsWith('n')?margin:height-margin};
  }
  const ladder=[
    ['trial-first-blue','spike',first],
    ['trial-step-1','hole',polar(2.3,170)],
    ['trial-step-2','spike',polar(-1.5,245)],
    ['trial-step-3','hole',polar(.62,355)],
    ['trial-step-4','spike',polar(-2.8,460)],
    ['trial-step-5','hole',polar(1.5,650)],
    ['trial-step-6','spike',polar(-.60,920)],
    ['trial-step-7','hole',point(.48,.34)],
    ['trial-step-8','spike',point([.50,.59,.47,.43][variant],.49)],
    ['trial-step-9','hole',point(.72,.54)],
    ['trial-step-10','spike',point(.60,[.68,.72,.62,.77][variant])],
    ['trial-step-11','hole',point(.47,.83)],
    ['trial-deep-adult','spike',point(.54,.35),{major:true}],
    ['trial-nw-adult','spike',shore(13,'nw'),{cornerBoss:true,cornerSlot:'nw'}],
    ['trial-se-adult','hole',shore(14,'se'),{cornerBoss:true,cornerSlot:'se'}],
    ['trial-sw-adult','spike',shore(15,'sw'),{cornerBoss:true,cornerSlot:'sw'}],
    ['trial-ne-adult','hole',shore(16,'ne'),{cornerBoss:true,cornerSlot:'ne'}]
  ];
  for(let tier=ladder.length-1;tier>=0;tier--){
    const [id,type,ideal,flags]=ladder[tier];
    const pos=place(ideal,radius(masses[tier]),45);
    add(id,type,masses[tier],pos,tier===0?{vx:0,vy:0}:flags||{});
  }
  // More than one shore opens after the first meal. Spread these near-peers
  // around the inlet; the broad ring outside it carries much larger silhouettes.
  const second=masses[1];
  add('trial-bay-inlet','spike',second,place(polar(-2.45,220),radius(second)));

  // Give open regions a dominant silhouette before placing smaller neighbours.
  // Vary mass between growth rungs; leave the narrowest channels open.
  const layers=[
    {cols:5,rows:8,tiers:[12,13,14],gap:105,trials:22},
    {cols:7,rows:11,tiers:[10,11,12],gap:95,trials:18},
    {cols:9,rows:14,tiers:[7,8,9,10],gap:110,trials:8}
  ];
  for(const [layer,{cols,rows,tiers,gap,trials}] of layers.entries()){
    for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
      const tier=tiers[Math.floor(rng()*tiers.length)];
      const mass=Math.round(masses[tier]*(.82+.36*rng())),r=radius(mass);
      for(let attempt=0;attempt<trials;attempt++){
        const pos=point((x+.08+rng()*.84)/cols,(y+.08+rng()*.84)/rows);
        if(Math.hypot(pos.x-start.x,pos.y-start.y)<r+360||!clear(pos.x,pos.y,r,gap))continue;
        add('trial-bay-'+layer+'-'+y+'-'+x,rng()<.5?'hole':'spike',mass,pos,{homeRadius:10});
        break;
      }
    }
  }
  return cfg;
}
