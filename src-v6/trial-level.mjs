import {POND_ARTWORKS} from './artworks.mjs';
import {START_MASS} from './levels-scale.mjs';

// An independent experience pond built around a deliberately spaced growth ladder.
export const TRIAL={
  id:'trial',kind:'trial',index:0,artworkIndex:0,
  title:{zh:'体验关卡',ja:'体験ステージ',en:'Trial stage'},
  subtitle:{
    zh:'吸收比自己小的墨团，逐渐成长。成为池中最大、吸尽大敌，将游过的墨迹连成一幅画。',
    ja:'小さな墨玉を吸収して成長しよう。大きな敵を吸収し、泳いだ跡から絵を浮かび上がらせよう。',
    en:'Absorb smaller motes and grow into the largest body in the pond. Absorb the largest silhouettes to reveal the painting.'
  }
};

// One main catch per Fibonacci step. Before most consecutive steps, the
// player has only enough ink to swallow the next body, not the one after it.
// Spare smaller motes provide recovery after a mistake but their total ink
// is deliberately small; they are not a parallel duplicate growth ladder.
const units=[1,2];
while(units.length<13)units.push(units.at(-1)+units.at(-2));
// The final four giants widen the gaps beyond Fibonacci so a few spare
// mouthfuls cannot advance two shore bosses at once.
const masses=[...units.map(unit=>unit*START_MASS/2),76000,144000,260000,470000];
const radius=mass=>2*Math.sqrt(mass);

export function makeTrial(seed,rng){
  const art=POND_ARTWORKS[TRIAL.artworkIndex];
  const width=art.width*9,height=art.height*9;
  const point=(u,v)=>({x:u*width,y:v*height});
  const start=point(.24,.51);
  const inlet=(x,y)=>({x:start.x+x,y:start.y+y});
  const cfg={id:TRIAL.id,kind:'trial',index:0,seed,width,height,speed:124,sipDurationScale:1.20,foodSpacing:142,foodMassScale:.38,flowerMass:36,
    player:{...start,mass:START_MASS,angle:0},tutorial:false,spawnItems:true,nextItem:8,itemInterval:13,
    enemies:[],leaves:[],items:[],drops:[]};
  function leaf(id,pos,r,stored,flowers){cfg.leaves.push({id,...pos,r,stored,flowers});}
  leaf('home-lotus',inlet(-260,270),146,20,1);
  leaf('north-lotus',point(.66,.29),244,14,1);
  leaf('shelter-lotus',point(.47,.74),330,12,1);
  leaf('east-lotus',point(.78,.72),188,25,1);
  function item(type,pos,swimRange){
    cfg.items.push({id:'trial-'+type+'-'+cfg.items.length,type,...pos,swimRange});
  }
  item('fish',inlet(175,90),34);item('shrimp',inlet(265,-190),40);item('turtle',inlet(340,165),36);
  item('shrimp',point(.33,.26),40);item('fish',point(.62,.40),62);item('turtle',point(.72,.70),42);

  function add(id,type,tier,pos,extra={}){
    const angle=rng()*Math.PI*2,v=(type==='hole'?.9:1.25)+rng()*1.25;
    cfg.enemies.push({id,type,...pos,mass:masses[tier],vx:Math.cos(angle)*v,vy:Math.sin(angle)*v,homeRadius:65,...extra});
  }
  // Keep the opening readable, then alternate banks rather than placing
  // multiple newly blue schools next to one another. Each late catch becomes
  // a large brush mark toward one of the four shores.
  const ladder=[
    [0,'trial-first-blue','spike',inlet(115,3)],
    [1,'inlet-0-0','hole',point(.40,.50)],
    [2,'inlet-0-1','spike',point(.26,.35)],
    [3,'inlet-0-2','hole',point(.52,.20)],
    [4,'inlet-0-3','spike',point(.48,.39)],
    [5,'inlet-0-4','hole',point(.35,.16)],
    [6,'inlet-0-5','spike',point(.52,.68)],
    [7,'inlet-0-6','hole',point(.27,.67)],
    [8,'trial-middle-8','spike',point(.38,.82)],
    [9,'trial-middle-9','hole',point(.60,.86)],
    [10,'trial-middle-10','spike',point(.81,.54)],
    [11,'trial-middle-11','hole',point(.53,.48)],
    [12,'trial-deep-adult','spike',point(.55,.34),{major:true}],
    [13,'trial-nw-adult','spike',point(.17,.12),{cornerBoss:true,cornerSlot:'nw'}],
    [14,'trial-se-adult','hole',point(.83,.87),{cornerBoss:true,cornerSlot:'se'}],
    [15,'trial-sw-adult','spike',point(.19,.87),{cornerBoss:true,cornerSlot:'sw'}],
    [16,'trial-ne-adult','hole',point(.805,.14),{cornerBoss:true,cornerSlot:'ne'}]
  ];
  for (const [tier,id,type,pos,flags] of ladder) {
    if(tier>0&&tier<13){pos.x+=(rng()-.5)*60;pos.y+=(rng()-.5)*60;}
    add(id,type,tier,pos,tier===0?{vx:0,vy:0}:flags||{});
  }

  function clear(x,y,r){
    if(x<r+25||x>width-r-25||y<r+25||y>height-r-25)return false;
    if(Math.hypot(x-start.x,y-start.y)<r+420)return false;
    if(cfg.leaves.some(l=>Math.hypot(x-l.x,y-l.y)<r+l.r+65))return false;
    if(cfg.items.some(i=>Math.hypot(x-i.x,y-i.y)<r+75))return false;
    return cfg.enemies.every(e=>Math.hypot(x-e.x,y-e.y)>r+radius(e.mass)+145);
  }
  // Recovery catches live in local alcoves, with mass seven growth steps
  // below the nearest big prey. They repair ink spent on a bad encounter,
  // but are too small to make an entire later stage turn blue at once.
  for(let tier=7;tier<17;tier++){
    const reserveTier=tier-7,anchor=ladder[tier][3],r=radius(masses[reserveTier]);
    let pos;
    for(let attempt=0;attempt<160;attempt++){
      const a=rng()*Math.PI*2,d=radius(masses[tier])+r+225+rng()*580;
      const x=anchor.x+Math.cos(a)*d,y=anchor.y+Math.sin(a)*d;
      if(clear(x,y,r)){pos={x,y};break;}
    }
    if(!pos){
      for(let y=r+40;y<height-r&&!pos;y+=80)for(let x=r+40;x<width-r;x+=80){
        if(clear(x,y,r)){pos={x,y};break;}
      }
    }
    if(!pos)throw new Error('No room for trial recovery tier '+reserveTier);
    add('trial-reserve-'+tier,tier%2?'hole':'spike',reserveTier,pos);
  }
  // Local, low-value ink marks guide players from the spawn to the first
  // landmark and between banks without providing a second growth strategy.
  for(const [a,b] of [
    [start,ladder[0][3]],[ladder[0][3],ladder[1][3]],
    ...ladder.slice(2,8).map((entry,i)=>[ladder[i+1][3],entry[3]]),
    [ladder[7][3],ladder[8][3]],[ladder[9][3],ladder[10][3]]
  ]){
    const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/160);
    for(let j=1;j<n;j++){
      const t=j/n;
      cfg.drops.push({x:a.x+(b.x-a.x)*t+12*(rng()-.5),
        y:a.y+(b.y-a.y)*t+12*(rng()-.5),mass:.7+.7*rng()});
    }
  }
  return cfg;
}
