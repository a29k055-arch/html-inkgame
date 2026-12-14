import {TRIAL,makeTrial} from './trial-level.mjs';
import {POND_ARTWORKS,paintingSize} from './artworks.mjs';
import {looseFoodRadius} from './food-field.mjs';
import {START_MASS,rivalMass,inkBudgetScale} from './levels-scale.mjs';
import {CAMPAIGN} from './campaign.mjs';
export {TRIAL};
// World units are independent of screen size. Each painting fixes its shores and
// teaching encounter; a seed moves secondary creatures within their home bays.
const words = (zh, ja, en) => ({ zh, ja, en });

const numerals=['','壹','貳','參','肆','伍','陸','柒','捌','玖'];
const numeral=n=>n<10?numerals[n]:(n<20?'拾':numerals[Math.floor(n/10)]+'拾')+numerals[n%10];
const roman=n=>{let out='';for(const [v,c] of [[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=v){out+=c;n-=v;}return out;};
export const LEVELS = POND_ARTWORKS.map((_,index)=>{
  const n=index+1, title=words(numeral(n),numeral(n),roman(n));
  return {id:'level-'+n,kind:'level',index,title,arena:!!CAMPAIGN[index].arena,subtitle:CAMPAIGN[index].subtitle};
});

export const TUTORIALS = [
  [words('移动与吞噬','移動と吸収','Move and absorb'), words('移动、停住、辨认淡蓝圈。','泳いだり止まったりしながら、吸収できる相手の水色の輪を見つけよう。','Steer, slow down and recognize an edible ring.')],
  [words('敌人接触','敵との接触','Enemy contact'), words('观察两种敌人怎样交换或失去墨。','トゲ玉や黒い渦に触れると、墨の量はどう変わる？　近くで見てみよう。','See which encounters transfer ink and which wear both bodies down.')],
  [words('使用道具','アイテムの使い方','Use items'), words('先把游来的生物收入道具栏，再选择使用时机。','生き物を集めて、好きなタイミングで変身しよう。','Collect a creature, store it, then choose when to change.')],
  [words('喷墨','墨の吐き方','Jet ink'), words('向后喷墨可以推开对手。把墨留在荷叶上，等花开了再吃。','後ろに墨を吐いて相手を押そう。ハスの葉に墨をためると花が咲く。','Push a mote with your jet and regain ink from a blossom.')]
].map(([title,subtitle],index)=>({id:'tutorial-'+(index+1),kind:'tutorial',index,title,subtitle}));

function randomFor(seed) {
  let state = typeof seed==='number' ? seed>>>0 : 2166136261;
  if (typeof seed!=='number') for (const c of String(seed)) state=Math.imul(state ^ c.charCodeAt(0),16777619)>>>0;
  return () => {
    state=(state+0x6D2B79F5)>>>0;
    let x=Math.imul(state ^ (state>>>15),1|state);
    x=(x+Math.imul(x ^ (x>>>7),61|x))^x;
    return ((x^(x>>>14))>>>0)/4294967296;
  };
}

// Increase ink yields with the new starting mass. A placed fleck's appearance
// uses its authored size, independent of the experience level's food budget.
function scaleFood(cfg){
  // Double the reward only at the source. Converting a fleck into a
  // magnetic pickup or reclaiming spent spray must not multiply ink.
  const nutrition=inkBudgetScale*(cfg.tutorial?1:2);
  cfg.foodMassScale=(cfg.foodMassScale??1)*nutrition;
  cfg.flowerMass*=inkBudgetScale;
  for(const d of cfg.drops){
    d.r=looseFoodRadius(d.mass);
    d.mass*=nutrition;
  }
  for(const leaf of cfg.leaves)leaf.stored=(leaf.stored??0)*inkBudgetScale;
  return cfg;
}

function lessonWorld(meta,seed) {
  const cfg = {id:meta.id,kind:meta.kind,index:meta.index,seed,...paintingSize(0,1000*1542.5),speed:129,flowerMass:30,
    player:{x:405,y:330,mass:START_MASS,angle:0}, enemies:[],leaves:[],drops:[],items:[],tutorial:true,spawnItems:false};
  if (meta.index===0) {
    // The first guided pass is deliberately forgiving: a straight stroke
    // across the centre can finish the catch even with the stick held down.
    cfg.sipDurationScale=.30;
    cfg.enemies=[
      {id:'first-blue',type:'spike',x:520,y:330,mass:Math.round(START_MASS*.94),vx:0,vy:0},
      {id:'red-compare',type:'hole',x:695,y:228,mass:rivalMass(175)}
    ];
  }
  if (meta.index===1) cfg.enemies.push({id:'touch-spike',type:'spike',x:521,y:330,mass:rivalMass(175)});
  if (meta.index===2) cfg.items.push({id:'lesson-fish',type:'fish',x:498,y:330,vx:-3,vy:0});
  if (meta.index===3) cfg.enemies.push({id:'push-behind',type:'spike',x:334,y:330,mass:rivalMass(151)});
  for(const body of [cfg.player,...cfg.enemies,...cfg.items])body.y+=cfg.height/2-330;
  return cfg;
}

const bankRoutes = [
  [[.35,.29],[.87,.65],[.29,.78],[.83,.22],[.20,.54],[.78,.81]],
  [[.43,.68],[.86,.28],[.21,.32],[.79,.80],[.40,.20],[.85,.56]],
  [[.30,.26],[.86,.70],[.26,.77],[.72,.24],[.38,.57],[.82,.78]],
  [[.35,.72],[.84,.22],[.20,.27],[.82,.79],[.34,.48],[.83,.50]],
  [[.30,.20],[.84,.75],[.21,.70],[.82,.22],[.30,.83],[.83,.53]],
  [[.28,.74],[.80,.23],[.22,.29],[.83,.76],[.30,.49],[.82,.47]],
  [[.26,.28],[.81,.45],[.22,.75],[.84,.22],[.33,.83],[.76,.63]],
  [[.35,.23],[.85,.76],[.24,.56],[.83,.20],[.25,.81],[.76,.47]],
  [[.35,.68],[.81,.24],[.23,.26],[.86,.73],[.30,.47],[.78,.51]],
  [[.28,.27],[.86,.70],[.24,.81],[.82,.24],[.35,.68],[.75,.42]],
  [[.30,.23],[.81,.32],[.25,.58],[.83,.78],[.32,.82],[.80,.54]],
  [[.35,.64],[.81,.54],[.32,.27],[.85,.22],[.24,.79],[.82,.73]],
  [[.24,.20],[.81,.30],[.27,.42],[.83,.68],[.24,.80],[.77,.86]],
  [[.30,.24],[.78,.38],[.28,.45],[.80,.63],[.28,.77],[.78,.88]],
  [[.29,.28],[.79,.60],[.31,.78],[.82,.22],[.26,.44],[.78,.78]],
  [[.26,.74],[.83,.75],[.29,.25],[.81,.30],[.35,.53],[.78,.56]],
  [[.30,.28],[.86,.24],[.24,.74],[.84,.76],[.35,.53],[.80,.56]],
  [[.30,.35],[.84,.69],[.25,.79],[.81,.20],[.35,.55],[.82,.53]]
];

// Four authored traversals share the painting's proportions. Reflect every
// physical object and its heading together to preserve the opening contact.
function layoutFor(seed){
  const code=typeof seed==='number'?seed:Array.from(String(seed)).reduce((h,c)=>Math.imul(h,31)+c.charCodeAt(0),0);
  return (code>>>0)%4;
}
function arrangeBanks(cfg,variant){
  const mirrorX=Boolean(variant&1),mirrorY=Boolean(variant&2);
  // Scale travel, not simulation time: skill timers, steering, collection
  // and relief windows retain their real durations in a contest.
  const pace=cfg.arenaSupply ? .88 : 1;
  cfg.speed*=pace;
  cfg.layoutVariant=variant;
  for(const body of [cfg.player,...cfg.enemies,...cfg.leaves,...cfg.items,...cfg.drops]){
    if(mirrorX){body.x=cfg.width-body.x;if(body.vx)body.vx=-body.vx;}
    if(mirrorY){body.y=cfg.height-body.y;if(body.vy)body.vy=-body.vy;}
    if(mirrorX!==mirrorY&&body.turnRate)body.turnRate=-body.turnRate;
    if(body.cornerBoss)body.cornerSlot=(body.y<cfg.height/2?'n':'s')+(body.x<cfg.width/2?'w':'e');
  }
  cfg.player.angle=mirrorX?Math.PI:0;
  // Give each non-hunter its own current or patrol rather than leaving
  // stationary placeholders. The lesson does not use this layout pass.
  for(const [i,e] of cfg.enemies.entries()){
    e.vx=(e.vx??0)*.82*pace;e.vy=(e.vy??0)*.82*pace;
    if(e.huntSpeed)e.huntSpeed*=pace;
    if(e.aiSpeed)e.aiSpeed*=pace;
    if(e.personality)continue;
    const drift=Math.hypot(e.vx,e.vy);
    const sheltered=e.cornerBoss||e.major||e.id.includes('gate')||cfg.kind==='trial';
    e.phase=(i+variant*.37)*2.39996;
    if(drift&&!e.id.startsWith('twin-gate')){
      e.personality='drift';
      e.patrol='current';
      e.patrolSpeed=drift;
    }else{
      e.personality=sheltered?'conservative':e.type==='spike'?'flee':'balanced';
      e.patrol=sheltered?'guard':'roam';
      e.patrolSpeed=(sheltered?3:6)*(1+.2*Math.sin(e.phase))*pace;
      e.homeRadius=sheltered?15:42;
    }
  }
  return cfg;
}
export function makeLevel(id, seed=1) {
  const meta=typeof id==='object' ? id : [TRIAL,...LEVELS,...TUTORIALS].find(entry=>entry.id===id);
  if (!meta) throw new RangeError('Unknown pond: '+id);
  if (meta.kind==='trial') return arrangeBanks(scaleFood(makeTrial(seed,randomFor(seed),layoutFor(seed))),layoutFor(seed));
  if (meta.kind==='tutorial') return scaleFood(lessonWorld(meta,seed));
  const {index}=meta, rng=randomFor(seed);
  const {area,count,start,pace:speed,moving:driftFraction,flow,hunters,arena}=CAMPAIGN[index];
  const {width,height}=paintingSize(index,area);
  const scaledMass=m=>Math.round(m*start/START_MASS);
  // Ordinary ponds share repeated Fibonacci mass bands. Keep the two
  // introductory catches and the nearby red ring as the first growth step.
  const fibonacci=[101,163];
  while(fibonacci.at(-1)<1000000)fibonacci.push(fibonacci.at(-1)+fibonacci.at(-2));
  const tiers=fibonacci.map(scaledMass);
  const bandMass=(m,min=0,max=Infinity)=>{
    if(hunters)return m;
    const choices=tiers.filter(t=>t>=min&&t<=max);
    return choices.length?choices.reduce((a,b)=>Math.abs(Math.log(b/m))<Math.abs(Math.log(a/m))?b:a):m;
  };
  const variant=layoutFor(seed);
  const point = (u,v) => ({x:u*width, y:v*height});
  // All openings share the quieter spacing. Competition changes the
  // replenishment rhythm instead of crowding the first screen.
  const foodSpacing=Math.min(79,Math.floor(Math.sqrt(area/2300)));
  const cfg = {id:meta.id,kind:'level',index,seed,width,height,speed:Math.round(speed*1.12),tutorial:false,spawnItems:true,flowerMass:30,foodSpacing,
    arenaSupply:!!arena,
    player:{...point(.18,.46),mass:start,angle:0},enemies:[],leaves:[],drops:[],items:[]};
  const enemies=cfg.enemies;
  const add = (key,type,mass,p,extra={}) => {
    const entity={id:key,type,mass:rivalMass(mass),...p,vx:0,vy:0,...extra};
    enemies.push(entity);
    return entity;
  };
  const atOffset=(obj,x,y)=>({x:obj.x+x,y:obj.y+y});
  const leaf=(key,u,v,r,stored=0) => cfg.leaves.push({id:key,...point(u,v),r:r*1.2,stored,flowers:0});
  // Demonstrate each current before the player needs to consult the minimap.
  // Keep the first meal within the short edge of the two-notch closer view.
  const reach=Math.round(2*Math.sqrt(start)*1.96+18);
  const first=add('first-blue','spike',scaledMass(101),atOffset(cfg.player,reach,6));
  const tide=flow==='tide',eddy=flow==='eddy',pass=flow==='pass';
  const secondOffset=tide?[-reach,-6]:eddy?[-65,90]:pass&&!arena?[18,-94]:[22,95];
  const second=add('second-blue','hole',scaledMass(104),atOffset(cfg.player,...secondOffset));
  if(tide){
    first.vy=11;second.vy=-18;
    first.homeRadius=second.homeRadius=85;
  }else if(eddy){
    first.vy=15;first.turnRate=.32;
    second.vx=19;second.turnRate=-.28;
  }else if(!pass){
    first.vy=-7;second.vx=-8;
  }
  // Keep a contested lane above both protected blue starters. Even in
  // portrait the first pursuit is visible without panning or zooming out.
  const lane=-Math.ceil(Math.sqrt(start)*4.45+4)-(tide?12:0);
  const turn=arena?[-84,lane]:tide?[36,Math.max(90,reach+5)]:pass?[-88,68]:[-90,-85];
  const neighbour=add('opening-turn',pass?'spike':'hole',scaledMass(163),atOffset(cfg.player,...turn));
  if(arena){
    first.nurseryUntil=second.nurseryUntil=6;
    neighbour.school=6;
    add('opening-prize','spike',scaledMass(122),atOffset(cfg.player,62,lane),{school:6,vy:-16});
    add('opening-challenger','hole',scaledMass(213),atOffset(cfg.player,-340,-195),{school:6});
  }
  leaf('near-leaf',.18,.59,72,15);
  if(index===1) leaf('crossing-leaf',.43+165/width,.50,77,14);
  else if(index>=2) leaf('crossing-leaf',index>=4?.545:.56,index===3?.71:.39,86,9);
  if(index>=4) leaf('outer-leaf',.77,.60,78,11);
  if(index>=6) leaf('upper-shelter',.50,.16,115,18);
  if(index>=8) leaf('lower-shelter',.57,.86,138,14);

  // Pairs mark zones of contact damage. Crossing them carries a cost even
  // though the player can swim through an enemy or across a leaf.
  function gate(key,u,v,a,b,gap,same=true,stagger=0) {
    a=bandMass(a);b=bandMass(b);
    const center=point(u,v);
    add(key+'-north','spike',a,atOffset(center,-stagger,-(2*Math.sqrt(rivalMass(a))+gap/2)));
    add(key+'-south',same?'spike':'hole',b,atOffset(center,stagger,2*Math.sqrt(rivalMass(b))+gap/2));
  }
  if(index===0) add('red-compare','hole',bandMass(scaledMass(202)),atOffset(cfg.player,178,146));
  if(index===1) gate('lotus-gate',.43,.50,scaledMass(180),scaledMass(265),128,false);
  if(index===2){
    gate('twin-gate',.43,.47,scaledMass(260),scaledMass(380),15,true,4);
    // Let the two spikes meet on their own while the first catches are eaten.
    enemies.at(-2).vy=2.2;
    enemies.at(-1).vy=-1.8;
  }
  if(index===3) {
    add('feeding-whirl','hole',scaledMass(210),point(.51,.44),{vx:11,vy:2});
    for(let i=0;i<8;i++) cfg.drops.push({id:'bay-drop-'+i,...point(.54+i*.006,.45+.014*Math.sin(i)),mass:4});
  }
  if(index>=4) {
    gate('west-gate',.43,.52,1550,2360,index===4||index===6?100:40,true,5);
    gate('east-gate',.59,.47,2930,2220,index===4?32:46,false,11);
    if(index===4) gate('outer-gate',.55,.65,1710,1360,56,true);
    else add('feeding-whirl','hole',bandMass(3200),point(.65,.68),{vx:12,vy:-4});
    if(index>=7) gate('upper-gate',.72,.28,1450+index*95,2500+index*100,56,false,12);
    if(index>=9) gate('lower-gate',.36,.70,1830,2750,58,true,9);
  }

  let entrants=count-enemies.length-1, budget=scaledMass(161);
  // Each corner casts a large ink wash onto a different piece of the artwork.
  // Rotate the feeding order between paintings; the coordinates always refer
  // to physical corners even when the smaller banks are mirrored.
  const corners=[['nw',.115,.15],['ne',.885,.15],['se',.885,.85],['sw',.115,.85]];
  const cornerMass=[2800,5200,8600,3900];
  for(let i=0;i<corners.length;i++){
    const [slot,u,v]=corners[i],tier=(i+index)%4;
    const mass=bandMass(Math.max(start*9,Math.round(cornerMass[tier]*(1+index*.08+Math.max(0,index-5)*.035))),start*9);
    const inset=2*Math.sqrt(rivalMass(mass))+10;
    const edge=(length,u)=>Math.max(inset,Math.min(length-inset,length*u));
    add('corner-'+slot,tier%2?'hole':'spike',mass,{x:edge(width,u),y:edge(height,v)},
      {cornerBoss:true,cornerSlot:slot});
  }

  // Preserve the fixed shoreline geometry even on the narrowest scrolls.
  {
    const r=m=>2*Math.sqrt(m);
    for(let i=0;i<enemies.length;i++){
      const e=enemies[i],rr=r(e.mass);
      function clear(x,y){return x>rr+8&&x<width-rr-8&&y>rr+8&&y<height-rr-8&&
        Math.hypot(x-cfg.player.x,y-cfg.player.y)>rr+r(start)+15&&
        enemies.slice(0,i).every(b=>Math.hypot(x-b.x,y-b.y)>rr+r(b.mass)+8)&&
        cfg.leaves.every(l=>Math.hypot(x-l.x,y-l.y)>rr+l.r+8);}
      if(!clear(e.x,e.y)){
        let found=false;
        for(let d=20;d<Math.max(width,height)&&!found;d+=25)for(let k=0;k<32&&!found;k++){
          const a=k*Math.PI/16,x=e.x+Math.cos(a)*d,y=e.y+Math.sin(a)*d;
          if(clear(x,y)){e.x=x;e.y=y;found=true;}
        }
        if(!found)throw new Error('No fixed gate water for '+meta.id);
      }
    }
  }
  const bays=bankRoutes[(index+variant*3)%bankRoutes.length];
  const movers=[];
  const radius=m=>2*Math.sqrt(m);
  function clearSpot(pos,m) {
    const r=radius(rivalMass(m));
    return pos.x>r+12 && pos.x<width-r-12 && pos.y>r+12 && pos.y<height-r-12 &&
      enemies.every(e=>Math.hypot(e.x-pos.x,e.y-pos.y)>radius(e.mass)+r+28) &&
      cfg.leaves.every(l=>Math.hypot(l.x-pos.x,l.y-pos.y)>l.r+r+8) &&
      Math.hypot(cfg.player.x-pos.x,cfg.player.y-pos.y)>r+210;
  }
  function spareWater(intended,mass,optional=false){
    let spot=null, nearest=Infinity;
    const margin=radius(rivalMass(mass))+15;
    for(let y=margin;y<height-margin;y+=60){
      for(let x=margin;x<width-margin;x+=60){
        const delta=(x-intended.x)**2+(y-intended.y)**2;
        if(delta<nearest&&clearSpot({x,y},mass)){spot={x,y};nearest=delta;}
      }
    }
    if(!spot&&!optional)throw new Error('No clear water for '+cfg.id);
    return spot;
  }
  for(let band=0;band<bays.length;band++) {
    const slots=Math.ceil(entrants/(bays.length-band));
    // Each bank has one mouthful whose size only just becomes edible after
    // feeding at the preceding bank. The other swimmers make the approach
    // rewarding without letting an entire shore instantly turn blue.
    const openWater=flow==='calm'||flow==='hunt';
    const gain=budget*.93;
    const targetMajor = Math.round(openWater
      ? (slots===1?gain:budget*(.76+rng()*.045))
      : budget*(.82+rng()*.04));
    // Reserve a single walkable growth ladder across the six banks, even
    // when a sparse pond only has one rival at each of the last two banks.
    const major=hunters?targetMajor:tiers[band+1];
    const satellite=Math.round(Math.max(scaledMass(128),major*(.34+.04*band)));
    // Gate levels form banks around their mouths, while currents spread the
    // swimmers across the open water instead of piling up along the edges.
    const [shore,v]=bays[band];
    const u=flow==='pass'?shore:shore*.82+.09;
    for(let j=0;j<slots;j++){
      const mass=bandMass(Math.max(scaledMass(120+band*4),j===0?major:Math.round(satellite*(.76+.44*rng()))),scaledMass(120));
      let pos;
      for(let attempt=0;attempt<240;attempt++) {
        const spread=(flow==='pass'?1:1.75)*(attempt<80?1:attempt<160?2:3);
        pos=point(u+(rng()-.5)*.105*spread,v+(rng()-.5)*.17*spread);
        if(clearSpot(pos,mass)) break;
      }
      if(!clearSpot(pos,mass))pos=spareWater(point(u,v),mass);
      const e=add('bank-'+band+'-'+j,rng()<.45?'hole':'spike',mass,pos);
      // Keep the most valuable mobile prey drifting across its own bank,
      // where it stays interceptable rather than feeding the leader early.
      if(j===0){e.bankMajor=true;e.homeRadius=Math.min(width,height)*.095;}
      e.school=band;
      movers.push(e);
    }
    // Reserve a real margin for misses and natural losses. A player who
    // follows the main catches can reach the next one without waiting for flowers.
    budget+=openWater?gain:major;
    entrants-=slots;
  }
  // The leading creature has a reachable food budget even if the player
  // spent ink at several gates. Its initial home is clear of easy feeding chains.
  const availableInk=enemies.reduce((total,e)=>total+e.mass,start);
  // Bound the leader by the short shore so even a vertical scroll has a
  // navigable route around it. Food budget and geometry both constrain it.
  let leadMass=Math.round(Math.min(
    (Math.min(width,height)*.078)**2/rivalMass(1),
    index<10?budget*.82:availableInk*Math.min(.4,.26+(index-10)*.02)/rivalMass(1)));
  leadMass=bandMass(leadMass,0,leadMass);
  let lead=point(.59,.14);
  if(!clearSpot(lead,leadMass)) {
    for(let i=0;i<200;i++) {
      lead=point(.53+.21*rng(),.10+.75*rng());
      if(clearSpot(lead,leadMass))break;
    }
    if(!clearSpot(lead,leadMass)){
      // A particularly dense seed may have no empty circle large enough.
      // Fit the guardian to the largest available gap without evicting prey.
      const home=point(.59,.14);
      lead=spareWater(home,leadMass,true);
      while(!lead&&leadMass>4000){
        leadMass=bandMass(Math.floor(leadMass*.88),0,Math.floor(leadMass*.88));
        lead=spareWater(home,leadMass,true);
      }
      if(!lead)throw new Error('No guardian space for '+cfg.id);
    }
  }
  add('leading-mote',index===5&&rng()<.5?'spike':'hole',leadMass,lead,{major:true});
  // A champion can dominate a bank but should never consume the entire
  // growth ladder off screen.
  const feedingLimit=Math.round((availableInk+rivalMass(leadMass))*.27);
  for(const enemy of enemies)enemy.feedingLimit=feedingLimit;
  // Shuffle eligible movers, preserving the deliberate first intercept and the gates.
  for(let i=movers.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[movers[i],movers[j]]=[movers[j],movers[i]];}
  const n=Math.min(movers.length,Math.round(count*driftFraction)-enemies.filter(e=>e.vx||e.vy).length);
  for(const e of movers.slice(0,Math.max(0,n))){
    const angle=rng()*Math.PI*2, v=(e.bankMajor?.035+.015*rng():.10+.12*rng())*speed;
    e.vx=Math.cos(angle)*v*(hunters?1.35:1);e.vy=Math.sin(angle)*v*(hunters?1.35:1);
  }
  for(const e of movers){
    if(flow==='eddy'&&(e.vx||e.vy)){
      e.turnRate=(e.school%2?-1:1)*(.12+.06*rng());
    }else if(flow==='tide'&&(e.vx||e.vy)){
      const v=(e.school%2?-1:1)*(13+18*rng())*(hunters?1.35:1);
      e.vx=width>height?v:0;e.vy=width>height?0:v;
      e.homeRadius=Math.min(width,height)*.17;
    }
  }
  for(const e of enemies)if(e.type==='hole'){e.vx*=.60;e.vy*=.60;}
  if(arena){
    const leaders=[arena.lead,arena.challenger];
    const roster=['aggressive','competitor','expert','opportunist','balanced','conservative','flee','novice'];
    const order=[...leaders,...roster.filter(name=>!leaders.includes(name))];
    const primary=[neighbour,enemies.find(e=>e.id==='opening-challenger')];
    // Place one hunter in each additional bay. Let the remaining bank
    // reserves drift normally; small rivals are free to cross schools.
    for(const school of [2,1,4,3,5,0].slice(0,hunters-2)){
      primary.push(movers.find(e=>e.bankMajor&&e.school===school));
    }
    const field=[...primary,...movers.filter(e=>!e.bankMajor)].slice(0,6+hunters*2);
    const pace=speed*arena.tempo;
    field.forEach((e,i)=>{
      e.personality=order[i%order.length];
      e.arena=arena;
      e.homeRadius=0;
      if(i<hunters)e.huntSpeed=pace;
      else e.aiSpeed=pace*(e.personality==='novice'?.64:.84);
    });
    // The opening quarry crosses the lane rather than charging its predator.
    Object.assign(enemies.find(e=>e.id==='opening-prize'),{personality:'drift',aiSpeed:15,arena});
  }
  const forms=['fish','shrimp','turtle'];
  cfg.items.push({id:'near-form',type:forms[index%3],...atOffset(cfg.player,230,175),swimRange:34,vx:0,vy:0});
  cfg.items.push({id:'far-form',type:forms[(index+1)%forms.length],...point(.67,.69),vx:-4,vy:1});
  // Two gentle trails through the middle give both shore crossings something
  // to steer toward. Their ink budget is deliberately small.
  for(let j=0;j<13;j++) {
    cfg.drops.push({id:'crossing-ink-'+j,...point(.31+j*.032,.32+Math.sin(j*.53)*.08),mass:2+(j%3)});
    if(index>0)cfg.drops.push({id:'outer-ink-'+j,...point(.31+j*.032,.69+Math.cos(j*.44)*.06),mass:2});
  }
  if(index===1||index===2){
    const mouth=point(.43,index===1?.5:.47);
    for(let j=0;j<4;j++)cfg.drops.push({id:'gate-reward-'+j,...atOffset(mouth,55+j*14,(j%2?1:-1)*9),mass:3});
  }
  // A fork visible from the starting bank leads into both crossings. Clumps
  // of collectible ink outline the useful turns at a normal camera zoom.
  let marker=0;
  function trail(points) {
    for(let seg=1;seg<points.length;seg++){
      const a=point(...points[seg-1]),b=point(...points[seg]);
      const n=Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/250);
      for(let k=1;k<=n;k++){
        const t=k/n;
        cfg.drops.push({id:'trail-'+(++marker),x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,mass:1.5});
      }
    }
  }
  trail([[.20,.50],[.27,.45],[.32,.33],[.35,.29]]);
  trail([[.24,.48],[.31,.59],[.35,.69]]);
  trail([[.67,.32],[.76,.32],[.83,.24]]);
  trail([[.67,.68],[.75,.74],[.84,.73]]);
  // Later scrolls give each mature opponent a longer absorption window.
  // This increases the value of shields, repositioning and nearby leaves.
  cfg.sipDurationScale=1+Math.max(0,index-7)*.26;
  if(index>=10){
    for(const e of enemies)if(e.bankMajor&&(index>=14||Number(e.id.split('-')[1])%2===0))e.major=true;
  }
  return arrangeBanks(scaleFood(cfg),variant);
}
