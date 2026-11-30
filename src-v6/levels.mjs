import {TRIAL,makeTrial} from './trial-level.mjs';
import {POND_ARTWORKS,paintingSize} from './artworks.mjs';
import {looseFoodRadius} from './food-field.mjs';
import {START_MASS,rivalMass,inkBudgetScale} from './levels-scale.mjs';
export {TRIAL};
// World units are independent of screen size. Each painting fixes its shores and
// teaching encounter; a seed moves secondary creatures within their home bays.
const words = (zh, ja, en) => ({ zh, ja, en });

const originalLevels = [
  [words('壹','壹','I'), words('先收集浮墨，贴住泛蓝光的对手，把它吸尽。游向四角，吸收大敌。成为池中最大、画上只余零星留白时即可收笔。','浮かんだ墨を集め、水色に光る敵に触れ続けて吸収しよう。四隅の大きな敵も吸収して池でいちばん大きくなり、絵がほぼ見えたらクリア。','Gather ink and stay in contact with blue rivals to absorb them. Absorb the large rivals near the four corners. Finish as the largest in the pond with the painting nearly complete.')],
  [words('貳','貳','II'), words('喷墨缩身，穿过荷叶之间的窄隙，也可以沿岸绕行。','墨を吐いて小さくなれば、ハスの葉の間を通れる。岸沿いに回ってもいい。','Shed ink to slip through, or follow the lotus bank.')],
  [words('參','參','III'), words('让两颗刺球相撞，给自己挤出一条水路。','トゲ玉どうしをぶつけて、水路を開こう。','Nudge two spiked balls together to open the crossing.')],
  [words('肆','肆','IV'), words('赶在黑洞之前，选定觅食的岸。','黒い渦に先を越される前に、岸辺の墨を集めよう。','Choose a feeding bank before the whirl reaches it.')],
  [words('伍','伍','V'), words('沿外岸蓄墨，在窄口换路。','岸辺で墨を蓄え、狭い水路を渡ろう。','Gather ink on the outer bank, then change course at a narrow gate.')],
  [words('陸','陸','VI'), words('两岸合流，选择养花、截食或推开刺门。','流れが合わさる池。花を育てるか、先回りして墨を集めるか、トゲ玉を押しのけるか。進み方を選ぼう。','Two basins meet. Grow a flower, intercept a mote, or open the thorn gate.')],
  [words('柒','柒','VII'), words('狭长水道，循纵向两岸逐步蓄墨。留意岸角的大敌和荷叶下的回旋空间。','細長い水路。両岸を進みながら墨を集め、角の大きな敵とハスの葉の周りに気をつけよう。','A long, narrow channel. Gather ink along both banks and watch the great rivals and lotus shelters.')],
  [words('捌','捌','VIII'), words('多重涡门，将危险的黑洞与刺球分开，沿空隙逐个挑战。','いくつもの渦の門。大きな渦とトゲ玉の間に道を見つけよう。','Several whirl gates divide the pond. Find paths between the great holes and thorn motes.')],
  [words('玖','玖','IX'), words('横幅水域，跨过远岸，借移动形态追上分散的食物与大敌。','横長の池。変身を生かして離れた岸の墨や大きな敵に近づこう。','Cross a wide scroll, using a swimming form to reach scattered prey and distant banks.')],
  [words('拾','拾','X'), words('群墨合流，先在小水域积累，掌握各形态和荷叶，再清理四岸的巨墨。','墨が集まる池。小さな水域で墨を集め、変身とハスの葉を活用して四隅の大きな敵に挑もう。','A final convergence. Grow in the smaller bays, master the forms and lotus shelters, then challenge the giants of all four banks.')]
];
const numerals=['','壹','貳','參','肆','伍','陸','柒','捌','玖'];
const numeral=n=>n<10?numerals[n]:(n<20?'拾':numerals[Math.floor(n/10)]+'拾')+numerals[n%10];
const roman=n=>{let out='';for(const [v,c] of [[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']])while(n>=v){out+=c;n-=v;}return out;};
const laterSubtitles=[
  words('在重重山水之间蓄墨，挑战两岸巨墨。','山水の間で墨を集め、岸辺の大きな敵に挑もう。','Gather ink between mountain waterways and challenge the giants.'),
  words('疏密不一的墨群，留意彼此碰撞的机会。','大小の墨玉が入り交じる池。衝突の機会を見極めよう。','Read the mixed schools and their collisions.'),
  words('沿纵向水路成长，在山谷窄口选择进路。','縦長の水路を進み、谷間の狭い道を選ぼう。','Grow along the long channel and choose a passage through the valleys.'),
  words('狭长画幅中，留意荷叶与巨墨之间的缝隙。','細長い画面。ハスの葉と大きな敵の間に気をつけよう。','Find the space between lotus leaves and giants in this slender scroll.'),
  words('横卷渐展，跨越漫长水域收集不同岸的墨群。','横長の絵巻。離れた岸の墨玉を集めていこう。','Journey across the long scroll and collect schools from distant banks.'),
  words('河畔水流舒缓，在散布的墨群中逐渐成长。','穏やかな川辺。点在する墨玉を吸収して成長しよう。','Grow among the scattered schools of a quiet riverside.'),
  words('桥畔水道收窄，利用道具穿越相连墨群。','橋の近くは水路が狭い。アイテムを使いながら進もう。','Use creature forms to pass the clustered schools near the bridge.'),
  words('众墨汇集，运用一路掌握的技巧，完成最后一幅长卷。','墨玉が集まる池。これまでのコツを生かして絵巻を完成させよう。','Bring your skills together to complete the final crowded scroll.')
];
const laterSubtitle=words('先吸收较小墨团，再利用道具与水路挑战巨墨，逐渐显露整幅画。','小さな墨玉から吸収し、アイテムや水路を活用して大きな敵に挑もう。','Gather smaller motes, then use items and channels to challenge the larger bodies.');
export const LEVELS = [...originalLevels,...POND_ARTWORKS.slice(originalLevels.length).map((_,i)=>{
  const n=originalLevels.length+i+1;return [words(numeral(n),numeral(n),roman(n)),laterSubtitles[i]??laterSubtitle];
})].map(([title,subtitle],index)=>({id:'level-'+(index+1),kind:'level',index,title,subtitle}));

export const TUTORIALS = [
  [words('移动与吞噬','移動と吸収','Move and absorb'), words('移动、停住、辨认淡蓝圈。','泳いだり止まったりしながら、吸収できる相手の水色の輪を見つけよう。','Steer, slow down and recognize an edible ring.')],
  [words('敌人碰撞','敵との接触','Enemy contact'), words('观察两种敌人怎样交换或失去墨。','トゲ玉や黒い渦がぶつかると、墨の量はどう変わる？　近くで見てみよう。','See which encounters transfer ink and which wear both bodies down.')],
  [words('使用道具','アイテムの使い方','Use items'), words('先把游来的生物收入道具栏，再选择使用时机。','生き物を集めて、好きなタイミングで変身しよう。','Collect a creature, store it, then choose when to change.')],
  [words('喷墨','墨の吐き方','Jet ink'), words('向后喷墨可以推开对手。把墨留在荷叶上，等花开了再吃。','後ろに墨を吐いて相手を押そう。ハスの葉に墨をためると花が咲く。','Push a mote with your jet and regain ink from a blossom.')]
].map(([title,subtitle],index)=>({id:'tutorial-'+(index+1),kind:'tutorial',index,title,subtitle}));

const plans = [
// width, height, number of enemies, visibly drifting fraction, player speed
  [5000,2850,15,.60,108],
  [6500,3300,21,.30,109],
  [6620,3340,24,.20,105],
  [7530,3900,26,.60,108],
  [6860,3610,30,.20,110],
  [7460,3890,34,.56,112],
  [9800,5200,39,.24,114],
  [9700,5400,42,.35,116],
  [11900,4700,45,.62,118],
  [11700,5900,50,.44,120]
];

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
  cfg.foodMassScale=(cfg.foodMassScale??1)*inkBudgetScale;
  cfg.flowerMass*=inkBudgetScale;
  for(const d of cfg.drops){
    d.r=looseFoodRadius(d.mass);
    d.mass*=inkBudgetScale;
  }
  for(const leaf of cfg.leaves)leaf.stored=(leaf.stored??0)*inkBudgetScale;
  return cfg;
}

function lessonWorld(meta,seed) {
  const cfg = {id:meta.id,kind:meta.kind,index:meta.index,seed,...paintingSize(0,1000*1542.5),speed:129,flowerMass:30,
    player:{x:405,y:330,mass:START_MASS,angle:0}, enemies:[],leaves:[],drops:[],items:[],tutorial:true,spawnItems:false};
  if (meta.index===0) {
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
  cfg.layoutVariant=variant;
  for(const body of [cfg.player,...cfg.enemies,...cfg.leaves,...cfg.items,...cfg.drops]){
    if(mirrorX){body.x=cfg.width-body.x;if(body.vx)body.vx=-body.vx;}
    if(mirrorY){body.y=cfg.height-body.y;if(body.vy)body.vy=-body.vy;}
    if(body.cornerBoss)body.cornerSlot=(body.y<cfg.height/2?'n':'s')+(body.x<cfg.width/2?'w':'e');
  }
  cfg.player.angle=mirrorX?Math.PI:0;
  return cfg;
}
export function makeLevel(id, seed=1) {
  const meta=typeof id==='object' ? id : [TRIAL,...LEVELS,...TUTORIALS].find(entry=>entry.id===id);
  if (!meta) throw new RangeError('Unknown pond: '+id);
  if (meta.kind==='trial') return arrangeBanks(scaleFood(makeTrial(seed,randomFor(seed),layoutFor(seed))),layoutFor(seed));
  if (meta.kind==='tutorial') return scaleFood(lessonWorld(meta,seed));
  const {index}=meta, rng=randomFor(seed);
  // New paintings are appended to the same deterministic difficulty series.
  // Keep count and distance increases bounded so extra scrolls stay playable.
  const extra=index-9;
  const [planWidth,planHeight,count,driftFraction,speed]=plans[index]??[
    11700+extra*430,5900+extra*110,50+Math.min(36,extra*4),Math.min(.66,.44+extra*.025),Math.min(135,120+extra*2)
  ];
  const {width,height}=paintingSize(index,planWidth*planHeight);
  const variant=layoutFor(seed);
  const point = (u,v) => ({x:u*width, y:v*height});
  const cfg = {id:meta.id,kind:'level',index,seed,width,height,speed:Math.round(speed*1.12),tutorial:false,spawnItems:true,flowerMass:30,foodSpacing:79,
    player:{...point(.18,.46),mass:START_MASS,angle:0},enemies:[],leaves:[],drops:[],items:[]};
  const enemies=cfg.enemies;
  const add = (key,type,mass,p,extra={}) => {
    const entity={id:key,type,mass:rivalMass(mass),...p,vx:0,vy:0,...extra};
    enemies.push(entity);
    return entity;
  };
  const atOffset=(obj,x,y)=>({x:obj.x+x,y:obj.y+y});
  const leaf=(key,u,v,r,stored=0) => cfg.leaves.push({id:key,...point(u,v),r:r*1.2,stored,flowers:0});
  const first=add('first-blue','spike',101,atOffset(cfg.player,145,12),{vy:9});
  add('second-blue','hole',104,atOffset(cfg.player,255,-78),{vx:-3,vy:5});
  leaf('near-leaf',.18,.59,72,15);
  if(index===1) leaf('crossing-leaf',.43+165/width,.50,77,14);
  else if(index>=2) leaf('crossing-leaf',index>=4?.545:.56,index===3?.71:.39,86,9);
  if(index>=4) leaf('outer-leaf',.77,.60,78,11);
  if(index>=6) leaf('upper-shelter',.50,.16,115,18);
  if(index>=8) leaf('lower-shelter',.57,.86,138,14);

  // Every gate admits the starting body by a long detour. The short way is
  // measured between the two physical radii, not between texture edges.
  function gate(key,u,v,a,b,gap,same=true,stagger=0) {
    const center=point(u,v);
    add(key+'-north','spike',a,atOffset(center,-stagger,-(2*Math.sqrt(rivalMass(a))+gap/2)));
    add(key+'-south',same?'spike':'hole',b,atOffset(center,stagger,2*Math.sqrt(rivalMass(b))+gap/2));
  }
  if(index===0) add('red-compare','hole',202,atOffset(cfg.player,178,146));
  if(index===1) gate('lotus-gate',.43,.50,180,265,41,false);
  if(index===2) gate('twin-gate',.43,.47,260,380,15,true,4);
  if(index===3) {
    add('feeding-whirl','hole',210,point(.51,.44),{vx:11,vy:2});
    for(let i=0;i<8;i++) cfg.drops.push({id:'bay-drop-'+i,...point(.54+i*.006,.45+.014*Math.sin(i)),mass:4});
  }
  if(index>=4) {
    gate('west-gate',.43,.52,1550,2360,40,true,5);
    gate('east-gate',.59,.47,2930,2220,index===4?32:46,false,11);
    if(index===4) gate('outer-gate',.55,.65,1710,1360,56,true);
    else add('feeding-whirl','hole',3200,point(.65,.68),{vx:12,vy:-4});
    if(index>=7) gate('upper-gate',.72,.28,1450+index*95,2500+index*100,56,false,12);
    if(index>=9) gate('lower-gate',.36,.70,1830,2750,58,true,9);
  }

    // Narrow scrolls can place several nominal gates close together. For added
  // paintings, keep each fixed original setup but move it just enough to
  // clear already authored bodies, leaves and the initial player.
  if(index>=10){
    const r=m=>2*Math.sqrt(m);
    for(let i=0;i<enemies.length;i++){
      const e=enemies[i],rr=r(e.mass);
      function clear(x,y){return x>rr+8&&x<width-rr-8&&y>rr+8&&y<height-rr-8&&
        Math.hypot(x-cfg.player.x,y-cfg.player.y)>rr+r(START_MASS)+15&&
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
  const fixed=enemies.length;
  let entrants=count-fixed-1, budget=161;
  // Each corner casts a large ink wash onto a different piece of the artwork.
  // Rotate the feeding order between paintings; the coordinates always refer
  // to physical corners even when the smaller banks are mirrored.
  const corners=[['nw',.115,.15],['ne',.885,.15],['se',.885,.85],['sw',.115,.85]];
  const cornerMass=[2800,5200,8600,3900];
  for(let i=0;i<corners.length;i++){
    const [slot,u,v]=corners[i],tier=(i+index)%4;
    const mass=Math.round(cornerMass[tier]*(1+index*.08+(Math.max(0,index-5)*.035)));
    add('corner-'+slot,tier%2?'hole':'spike',mass,{x:width*u,y:height*v},
      {cornerBoss:true,cornerSlot:slot});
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
  function spareWater(intended,mass){
    let spot=null, nearest=Infinity;
    const margin=radius(rivalMass(mass))+15;
    for(let y=margin;y<height-margin;y+=60){
      for(let x=margin;x<width-margin;x+=60){
        const delta=(x-intended.x)**2+(y-intended.y)**2;
        if(delta<nearest&&clearSpot({x,y},mass)){spot={x,y};nearest=delta;}
      }
    }
    if(!spot)throw new Error('No clear water for '+cfg.id);
    return spot;
  }
  for(let band=0;band<bays.length;band++) {
    const slots=Math.ceil(entrants/(bays.length-band));
    // Each bank has one mouthful whose size only just becomes edible after
    // feeding at the preceding bank. The other swimmers make the approach
    // rewarding without letting an entire shore instantly turn blue.
    const openWater=index===0||index===3;
    const gain=budget*.93;
    const major = Math.round(openWater
      ? (slots===1?gain:budget*(.76+rng()*.045))
      : budget*(.82+rng()*.04));
    const satellite = openWater&&slots>1?Math.round((gain-major)/(slots-1)):10+band*2+index;
    for(let j=0;j<slots;j++){
      // The final feeder is intentionally smaller than its nominal tier:
      // even after a failed approach, the player can recover through a catch.
      const mass=Math.max(120+band*4,j===0?Math.round(major*(openWater&&band===5?.82:1)):satellite);
      const [shore,v]=bays[band];
      const u=index<4&&index!==2?shore:(shore<.5?shore*.65:.90+(shore-.80)*.50);
      let pos;
      for(let attempt=0;attempt<240;attempt++) {
        const spread=attempt<80?1:attempt<160?2:3;
        pos=point(u+(rng()-.5)*.105*spread,v+(rng()-.5)*.17*spread);
        if(clearSpot(pos,mass)) break;
      }
      if(!clearSpot(pos,mass))pos=spareWater(point(u,v),mass);
      const e=add('bank-'+band+'-'+j,rng()<.45?'hole':'spike',mass,pos);
      // Keep the most valuable mobile prey drifting across its own bank,
      // where it stays interceptable rather than feeding the leader early.
      if(j===0){e.bankMajor=true;e.homeRadius=width*.065;}
      movers.push(e);
    }
    // Reserve a real margin for misses and natural losses. A player who
    // follows the main catches can reach the next one without waiting for flowers.
    budget+=openWater?gain:major+satellite*Math.min(2,slots-1);
    entrants-=slots;
  }
  // The leading creature has a reachable food budget even if the player
  // spent ink at several gates. Its initial home is clear of easy feeding chains.
  const availableInk=enemies.reduce((total,e)=>total+e.mass,START_MASS);
  const leadMass=index<10?Math.round(budget*.82):Math.max(Math.round(budget*.82),
    Math.round(availableInk*Math.min(.76,.34+(index-10)*.06)/rivalMass(1)));
  let lead=point(.59,.14);
  if(!clearSpot(lead,leadMass)) {
    for(let i=0;i<200;i++) {
      lead=point(.53+.21*rng(),.10+.75*rng());
      if(clearSpot(lead,leadMass))break;
    }
    if(!clearSpot(lead,leadMass))lead=spareWater(point(.59,.14),leadMass);
  }
  add('leading-mote',index===5&&rng()<.5?'spike':'hole',leadMass,lead,{major:true});
  // Shuffle eligible movers, preserving the deliberate first intercept and the gates.
  for(let i=movers.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[movers[i],movers[j]]=[movers[j],movers[i]];}
  const n=Math.min(movers.length,Math.round(count*driftFraction)-enemies.filter(e=>e.vx||e.vy).length);
  for(const e of movers.slice(0,Math.max(0,n))){
    const angle=rng()*Math.PI*2, v=(e.bankMajor?.035+.015*rng():.10+.12*rng())*speed;
    e.vx=Math.cos(angle)*v;e.vy=Math.sin(angle)*v;
  }
  // Black whirls cross a bank more slowly than the lighter thorn seeds.
  for(const e of enemies)if(e.type==='hole'){e.vx*=.60;e.vy*=.60;}
  const forms=['fish','shrimp','turtle'];
  cfg.items.push({id:'near-form',type:forms[index%3],...atOffset(first,85,70),vx:0,vy:0});
  cfg.items.push({id:'far-form',type:forms[(index+1)%forms.length],...point(.67,.69),vx:-4,vy:1});
  cfg.items.push({id:'crossing-form',type:index===2?'fish':index===3?'shrimp':'turtle',...point(.48,.50),vx:0,vy:2});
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
