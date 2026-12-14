import {spawnEnemy, spawnItem, spawnDrop, spawnLeaf, playerRadius, sendDragonFromBank, FORM_SECONDS, ITEM_LOCK_SECONDS} from './sim.mjs';
import {introductions,results,LESSON_INTRO,LESSON_HOLD,LESSON_DISSOLVE} from './lesson-scenes.mjs';

import {START_MASS,rivalMass} from './levels-scale.mjs';

const line=(zh,ja,en)=>({zh,ja,en});
const forms=['fish','shrimp','turtle','dragon'];
const hints={
  flecks:line('游过小墨点，收集散墨。','墨の粒に触れて集めましょう。','Swim through the flecks to collect ink.'),
  eat:line('贴住淡蓝圈，松开方向，让墨慢慢吸进来。','水色の輪に重なったら、操作をやめて墨を吸収しましょう。','Release the controls inside the blue ring. Stay there to absorb the ink.'),
  returnToBlue:line('还差一点！回到淡蓝圈里，停住吸完。','あと少し！ 水色の輪に戻り、吸い終わるまで待ちましょう。','Almost there! Return to the blue ring and stay until it disappears.'),
  red:line('你比它小了。先收集墨点，等红圈变蓝。','相手が大きくなりました。輪が水色になるまで墨の粒を集めましょう。','You’re smaller now. Collect flecks until the ring turns blue.'),
  spike:line('游到右边，轻轻贴住红圈刺球，看看两边的墨量。','右に泳いで、赤い輪のトゲ玉に触れてみましょう。','Swim right and stay against the red spiked ball for a moment.'),
  hole:line('这次贴住红圈黑洞。观察墨从哪里流向哪里。','今度は赤い輪の黒い渦に触れて、墨がどちらに流れるか見てみましょう。','This time, touch the red whirl. Watch which way the ink flows.'),
  spikePair:line('向右游一小段，别碰到刺球。','トゲ玉に触れないよう、右に少し泳ぎましょう。','Swim a little to the right, staying clear of the spikes.'),
  holePair:line('靠近两个漩涡，留一点距离。','2つの渦に少し近づきましょう。','Move closer to the two whirls, but keep a little distance.'),
  mixedPair:line('游近刺球和漩涡，先别碰它们。','トゲ玉と渦に近づきましょう。まだ触れないでください。','Approach the spike and whirl without touching them.'),
  watchPair:line('停下来，看看相碰后谁会变小。','ここで止まって、ぶつかるとどちらが小さくなるか見てみましょう。','Stop here. Which one shrinks when they touch?'),
  watchRing:line('停下来，留意刺球的红圈。','ここで止まって、トゲ玉の赤い輪を見てみましょう。','Stop here and watch the red ring around the spike.'),
  intercept:line('刺球已经泛起淡蓝光，现在游过去吃掉它。','トゲ玉の輪が水色になりました。触れ続けて吸収しましょう。','The spiked ball now glows blue. Swim into it to absorb it.'),
  fishTake:line('游向鲤鱼，让墨球碰到它的身体。','コイの体に触れて、アイテムを手に入れましょう。','Swim up to the carp and touch its body to collect it.'),
  fishUse:line('点「加速」化成鲤鱼。鱼、虾、龟各持续 '+FORM_SECONDS.fish+' 秒。','「加速」でコイに変身。コイ・エビ・カメの変身は各'+FORM_SECONDS.fish+'秒です。','Tap Speed to become a carp. Carp, shrimp and turtle forms last '+FORM_SECONDS.fish+' seconds each.'),
  fishTry:line('朝前吐泡，推开刺球。','前に泡を吐いてトゲ玉を押しましょう。','Blow bubbles to push the spike away.'),
  shrimpTake:line('游过去，碰到虾的身体就能收下它。','エビの体に触れて拾いましょう。','Touch the shrimp’s body to collect it.'),
  shrimpUse:line('点「磁吸」变成虾。使用后，所有道具冷却 '+ITEM_LOCK_SECONDS+' 秒。','「引き寄せ」でエビに変身。次のアイテムは'+ITEM_LOCK_SECONDS+'秒後に使えます。','Tap Magnet to become a shrimp. All items then cool down for '+ITEM_LOCK_SECONDS+' seconds.'),
  shrimpTry:line('靠近散墨和淡蓝圈，看看谁先被虾吸过来。','墨の粒と水色の相手に近づきましょう。先に寄ってくるのはどちらでしょう？','Move near the loose ink and the blue rival. Which one comes to you first?'),
  turtleTake:line('接下来，游到龟的身边收下它。','次はカメの体に触れてみましょう。','Next, touch the turtle’s body to collect it.'),
  turtleUse:line('点「无敌」变成龟。同类道具续时，换形则重新计时。','「無敵」でカメに変身。同じ姿なら時間が延び、別の姿なら最初からです。','Tap Shield. The same form adds time. Changing forms starts a new timer.'),
  turtleTry:line('用龟壳碰一下红圈，观察自己的墨量。','甲羅で赤い輪に触れて、自分の墨の量を見てみましょう。','Brush the red rim with your shell. Watch your ink bar.'),
  dragonTake:line('最后一只游来的是龙。碰到它的身体，将它收进道具格。','最後は龍です。泳いでくる龍の体に触れましょう。','The last creature is a dragon. Touch its body to collect it.'),
  dragonUse:line('点「化龙」，体验 '+FORM_SECONDS.dragon+' 秒的龙形态。','「龍化」をタップすると、'+FORM_SECONDS.dragon+'秒間、龍の姿で泳げます。','Tap Dragon to transform for '+FORM_SECONDS.dragon+' seconds.'),
  dragonTry:line('先游到红圈，试试龙的护身能力。','まず赤い輪に触れて、龍の守りを試しましょう。','First touch the red ring to try the dragon’s shield.'),
  dragonBubble:line('龙也能向前吐泡。','龍も前に泡を吐けます。','The dragon can also blow bubbles forward.'),
  retry:line('变身时间到了。再碰一次这只生物，就能重试。','変身が解けました。もう一度触れて、やり直しましょう。','Time’s up. Collect the creature again to retry.'),
  release:line('先松开喷墨键，再按住它吐泡。','一度ボタンを離し、もう一度長押しして泡を吐きましょう。','Release the jet control, then hold it again to blow bubbles.'),
  jet:line('面向右边，按住喷墨键，用喷出的墨推开身后的刺球。','右を向いて墨を吐くボタンを長押しし、後ろのトゲ玉を押してみましょう。','Face right and hold the ink button. Use the jet to push the ball behind you.'),
  store:line('游进荷叶，在叶面上按住喷墨键。','ハスの葉に乗って、墨を吐くボタンを長押ししましょう。','Swim onto the lotus leaf and hold the ink button.'),
  fullLeaf:line('这片叶子已经开了三朵花。先吃一朵，腾出位置。','この葉にはもう3輪咲いています。1輪食べて場所を空けましょう。','This leaf already has three flowers. Eat one to make room.'),
  bloom:line('再喷一点，看看荷叶外缘，花就快开了。','もう少し墨を注ぎましょう。葉のすぐ外に花が咲きます。','Give it a little more ink. Watch just beyond the edge of the leaf.'),
  flower:line('松开喷墨键，游到荷花上，把墨补回来。','ボタンを離して、咲いた花に触れましょう。墨を補充できます。','Release the button. Swim into the blossom to regain ink.'),
  done:line('教学完成。','チュートリアル完了！','Lesson complete.')
};
const sequences=[
  ['move','flecks','eat','grew'],
  ['spike','hole','spikePair','holePair','mixedPair','intercept'],
  forms.flatMap(f=>[f+'Take',f+'Use',f+'Try']),
  ['jet','store','bloom','flower']
];

export function createTutorial(id,continuation=false){
  const index=Number(String(typeof id==='object'?id.id:id).split('-').pop())-1;
  if(!sequences[index]) throw new RangeError('Unknown lesson: '+id);
  return {index,step:0,key:sequences[index][0],phase:continuation?'active':'intro',pending:[],elapsed:0,done:false,cursor:0,entered:null,seen:new Set(),pairStarted:false,contactAt:null,firstEat:false};
}
const touchMove=line('按住水面向右轻拖，进入淡蓝圈后松手。','水面を右に軽くドラッグし、水色の輪に入ったら指を離しましょう。','Drag gently to the right. Release inside the blue ring.');
const keyboardMove=line('向右拖动或按 D、→，进入淡蓝圈后松开。','右にドラッグするか、D・→キーで進み、水色の輪に入ったら離しましょう。','Drag right or hold D or →. Release inside the blue ring.');
const keyboardJet=line('面向右边，按住 Shift 向后喷墨，试着推开身后的刺球。','右を向いて Shift キーを長押しし、後ろのトゲ玉を墨で押してみましょう。','Face right and hold Shift. Use your backward jet to push the spiked ball.');
const actionClue={
  touch:line('按住右下按钮。','右下のボタンを長押しします。','Hold the button at the bottom right.'),
  keyboard:line('按住 Shift 或右下按钮。','Shift キーか右下のボタンを長押しします。','Hold Shift or the button at the bottom right.')
};
export function tutorialHint(t,lang='zh',touch=false,movement='hybrid'){
  if(t.phase==='intro')return introductions[t.index][lang];
  if((t.phase==='hold'||t.phase==='fade-out'||t.done)&&results[t.key])return results[t.key][lang];
  if(t.key==='move'&&movement==='hybrid')return line('轻点右侧淡蓝圈，双击加速。也可以长按拖动，松手即停。','右の水色の輪をタップ。ダブルタップでダッシュします。長押しで方向を変え、指を離すと止まります。','Tap the blue rival on the right. Double-tap to dash, or hold and drag to steer. Release a hold to stop.')[lang];
  if(t.key==='move'&&movement==='tap')return line('点一下右侧的淡蓝圈。按住拖动可随时改向，松手后会游到最后指的位置。','右の水色の輪をタップしてみましょう。押したまま動かすと方向が変わり、離すと最後に指した場所まで泳ぎます。','Tap the blue rival on the right. Hold and drag to steer. Release to swim to the last spot you pointed at.')[lang];
  if(t.key==='move')return (touch?touchMove:keyboardMove)[lang];
  if(t.key==='jet'&&!touch)return keyboardJet[lang];
  if(t.key==='fishUse'&&!touch)return line('点「加速」或按 1。鱼、虾、龟各持续 '+FORM_SECONDS.fish+' 秒。','「加速」をクリックするか、1キーを押します。コイ・エビ・カメは各'+FORM_SECONDS.fish+'秒です。','Click Speed or press 1. Carp, shrimp and turtle forms last '+FORM_SECONDS.fish+' seconds each.')[lang];
  if(t.key.endsWith('Take')&&t.retry)return hints.retry[lang];
  if(t.key.endsWith('Pair')&&t.pairStarted)return hints[t.key==='mixedPair'?'watchRing':'watchPair'][lang];
  if(t.key==='eat'&&t.red)return hints.red[lang];
  if(t.key==='eat'&&t.missed)return hints.returnToBlue[lang];
  if(t.needsRelease)return hints.release[lang];
  if(t.key==='fishTry'&&t.seen.has('push')){
    const sprint=movement!=='stick'
      ?line('双击空隙，鲤鱼会加速游过去。','すき間をダブルタップすると、コイが一気に泳ぎます。','Double-tap the gap to dash through.')
      :line('把摇杆拉得更远，冲过空隙。','スティックを大きく倒して、すき間を駆け抜けましょう。','Pull the stick farther to dash through the gap.');
    const keys=line('用键盘时，连按两下同一方向键并按住。','キーボードでは、同じ移動キーを2回押し、2回目を押したままにします。','On a keyboard, tap a direction twice and hold the second press.');
    return [sprint[lang],touch?'':keys[lang]].filter(Boolean).join(lang==='en'?' ':'');
  }
  if(t.key==='eat'&&movement!=='stick')return line('点一下淡蓝圈，停在里面吸完墨。','水色の輪をタップして、吸収が終わるまで待ちましょう。','Tap the blue ring and stay inside until the ink is absorbed.')[lang];
  const key=t.done?'done':t.key==='store'&&t.fullLeaf?'fullLeaf':
    t.key==='dragonTry'&&t.seen.has('shield')?'dragonBubble':t.key;
  const s=hints[key]??results[key];
  const control=['fishTry','dragonBubble'].includes(key)?actionClue[touch?'touch':'keyboard'][lang]:'';
  return [s[lang]||s.zh,control].filter(Boolean).join(lang==='en'?' ':'');
}

function clearExercise(w){
  for(const key of ['enemies','items','departingItems','drops','leaves','shots']) w[key].length=0;
  w.contacts.clear();
  w.cueTimes.clear();
  w.nextJet=0;w.bubbleDelay=0;
  // The player's existing hold continues inside this lesson. A real change
  // of form still has the simulation's release latch.
  w.player.emitting=false;
}
function resetBody(w){
  Object.assign(w.player,{x:405,y:w.height/2,angle:0,vx:0,vy:0,mass:START_MASS,r:playerRadius(START_MASS,w.player.form)});
}
function putEnemy(w,id,type,x,y,mass,extra={}){
  return spawnEnemy(w,{id,type,x,y:w.height/2+(y-330),mass:rivalMass(mass),vx:0,vy:0,...extra});
}
function stock(w,form){
  if(form==='dragon')sendDragonFromBank(w,{x:506,y:w.height/2},{id:'lesson-dragon'});
  else spawnItem(w,{id:'lesson-'+form,type:form,x:506,y:w.height/2,vx:-3,vy:0});
}
function seedFirstFlecks(w){
  for(const [i,[dx,dy]] of [[47,0],[66,6],[75,-16],[60,26],[84,22]].entries())
    spawnDrop(w,{id:'first-ink-'+i,x:w.player.x+dx,y:w.player.y+dy,mass:2});
}
function seedMagnetFlecks(w,form,count){
  // Three staggered arcs put ink at different pull distances and leave
  // clear space around the red rim of the guard and the blue target.
  for(let i=0;i<count;i++){
    const angle=i*2.4, distance=65+33*(i%3)+i*1.9;
    spawnDrop(w,{id:form+'-ink-'+i,x:w.player.x+distance*Math.cos(angle),
      y:w.player.y+distance*.73*Math.sin(angle),mass:2+i%3});
  }
}
function pair(w,key){
  const mixed=key==='mixedPair',a=key==='holePair'?'hole':'spike',b=mixed?'hole':a;
  // Both should start red; the small spike only turns edible after contact.
  putEnemy(w,'demo-left',a,544,316,mixed?119:149);
  putEnemy(w,'demo-right',b,618,316,mixed?175:168);
}
function enter(t,w){
  const k=t.key;
  t.entered=w.time;t.pending.length=0;t.seen.clear();t.contactAt=null;t.rivalStartMass=null;t.pairStarted=false;
  t.needsRelease=false;t.retry=false;
  if(k==='hole'||k.endsWith('Pair')){
    clearExercise(w);resetBody(w);
    if(k==='hole')putEnemy(w,'touch-hole','hole',522,330,177);
    else pair(w,k);
  }
  if(k.endsWith('Take')){
    clearExercise(w);resetBody(w);
    // Each station supplies its own specimen; duplicates never occupy the pack.
    const f=k.slice(0,-4);
    if(!w.player.inventory.some(i=>(i?.type||i)===f))stock(w,f);
  }
  if(k.endsWith('Try')){
    clearExercise(w);resetBody(w);
    const f=k.slice(0,-3);
    if(f==='fish'){
      putEnemy(w,'fish-gate','spike',507,312,153);
      putEnemy(w,'fish-gate-far','spike',512,392,155);
      t.exit={x:554,y:w.height/2+12,r:27};
    } else if(f==='shrimp'){
      spawnDrop(w,{id:'lesson-ink',x:501,y:w.height/2-3,mass:7,ready:true});
      seedMagnetFlecks(w,f,24);
      putEnemy(w,'shrimp-food','spike',529,355,25);
      putEnemy(w,'shrimp-danger','hole',645,239,178);
    } else {
      // Leave a real swim between the transformed dragon and its first
      // shield contact, just as in the turtle exercise.
      putEnemy(w,'guard-target','hole',f==='dragon'?570:507,330,195);
      if(f==='dragon'){
        spawnDrop(w,{id:'dragon-ink',x:469,y:w.height/2+30,mass:8,ready:true});
        seedMagnetFlecks(w,f,30);
        putEnemy(w,'dragon-food','spike',510,395,21);
      }
    }
  }
  if(k==='store'){
    clearExercise(w);resetBody(w);
    spawnLeaf(w,{id:'lesson-leaf',x:540,y:w.height/2,r:85,stored:19,flowers:0});
  }
}
function enterNext(t,w){
  t.step++;
  t.key=sequences[t.index][t.step];
  enter(t,w);
}
function proceed(t,w){
  if(t.phase!=='active')return;
  if(results[t.key]){t.phase='hold';t.elapsed=0;return;}
  // Set up the next practice arrangement when the paper fade covers it.
  if(t.key.endsWith('Use')){t.phase='fade-out';t.elapsed=0;return;}
  enterNext(t,w);
}
export function advanceTutorialBeat(t,w,dt){
  if(!t||t.done||t.phase==='active')return;
  t.elapsed+=Math.max(0,dt);
  if(t.phase==='intro'&&t.elapsed>=LESSON_INTRO){
    t.phase='active';t.elapsed=0;
    if(t.entered===null)t.entered=w.time;
  }else if(t.phase==='hold'&&t.elapsed>=LESSON_HOLD){
    if(t.step===sequences[t.index].length-1){
      t.done=true;t.phase='finished';
    }else{
      t.phase='fade-out';t.elapsed=0;
    }
  }else if(t.phase==='fade-out'&&t.elapsed>=LESSON_DISSOLVE){
    enterNext(t,w);
    t.phase='fade-in';t.elapsed=0;
  }else if(t.phase==='fade-in'&&t.elapsed>=LESSON_DISSOLVE){
    t.phase='active';t.elapsed=0;
  }
}
function eventIs(events,type,test=()=>true){return events.some(e=>e.type===type&&test(e));}
function live(t,w,id){return w.enemies.find(e=>e.id===id&&e.mass>0);}
function readEvents(t,w,events){
  if(events){t.cursor=(w.events||[]).length;return events;}
  const all=w.events||[];
  const from=t.cursor>all.length?0:t.cursor;
  t.cursor=all.length;
  return all.slice(from);
}
function runPair(t,w,events){
  const left=live(t,w,'demo-left'),right=live(t,w,'demo-right');
  if(eventIs(events,'eat',e=>e.id==='demo-left'))t.firstEat=true;
  if(!left||!right){
    if(t.key==='mixedPair'&&t.firstEat){enterNext(t,w);proceed(t,w);return;}
    enter(t,w);return;
  }
  if(Math.hypot(w.player.x-(left.x+right.x)/2,w.player.y-(left.y+right.y)/2)<155)t.pairStarted=true;
  if(!t.pairStarted)return;
  const a=Math.atan2(right.y-left.y,right.x-left.x);
  // These are the initial currents of the demonstration; all mass changes
  // come from the same contact solver used in the six paintings.
  left.vx=16*Math.cos(a);left.vy=16*Math.sin(a);
  right.vx=-16*Math.cos(a);right.vy=-16*Math.sin(a);
  if(eventIs(events,'enemyContact',e=>[e.aId,e.bId].includes('demo-left')&&[e.aId,e.bId].includes('demo-right')) && t.contactAt===null)t.contactAt=w.time;
  if(t.contactAt!==null&&w.time-t.contactAt>.95&&(t.key!=='mixedPair'||left.mass<w.player.mass)){
    if(t.key==='mixedPair'){
      left.vx=-8;left.vy=0;right.vx=72;right.vy=8;
    }
    proceed(t,w);
  }
}
function formTrial(t,w,f,events){
  for(const e of events){
    if(e.type==='push'&&e.source==='bubble')t.seen.add('push');
    if(e.type==='magnet')t.seen.add(e.target==='drop'?'ink':'enemy');
    if(e.type==='eat'&&e.target==='drop')t.seen.add('collected');
    if(e.type==='bubble'||e.type==='shield')t.seen.add(e.type);
  }
  const has=k=>t.seen.has(k);
  t.needsRelease=w.waitRelease&&((f==='fish'&&!has('push'))||(f==='dragon'&&has('shield')&&!has('bubble')));
  // A magnet cue marks the start of attraction, not a completed catch.
  // Give the student time to see both arcs before showing the result.
  const succeeded=(f==='fish'&&has('push')&&Math.hypot(w.player.x-t.exit.x,w.player.y-t.exit.y)<t.exit.r+10) ||
    (f==='shrimp'&&has('ink')&&has('enemy')&&has('collected')&&w.time-t.entered>=1.7) || (f==='turtle'&&has('shield')) ||
    (f==='dragon'&&has('bubble')&&has('shield')&&(has('ink')||has('enemy')));
  if(succeeded){proceed(t,w);return;}
  if(w.player.form!==f&&w.time-t.entered>.15) {
    t.step-=2;t.key=f+'Take';enter(t,w);t.retry=true;
  }
}
function recoverExercise(t,w){
  clearExercise(w);
  Object.assign(w.player,{form:'ink',formTime:0,itemLock:0,activeItem:null,inventory:[]});
  resetBody(w);w.status='playing';w.waitRelease=w.held;
  const k=t.key;
  if(t.index===0){
    w.recordedMove=false;
    spawnEnemy(w,{id:'first-blue',type:'spike',x:520,y:w.height/2,mass:Math.round(START_MASS*.94)});
    seedFirstFlecks(w);
    t.step=0;t.key='move';t.collectedFleck=false;t.missed=false;t.red=false;
    putEnemy(w,'red-compare','hole',695,228,175);
  }else if(k==='spike'){
    putEnemy(w,'touch-spike','spike',521,330,175);
  }else if(k==='jet'){
    putEnemy(w,'push-behind','spike',334,330,151);
  }else{
    if(t.index===2)t.step-=t.step%3;
    if(k==='intercept')t.step--;
    if(k==='bloom'||k==='flower')t.step=1;
    t.key=sequences[t.index][t.step];
    enter(t,w);
  }
  t.entered=w.time;t.firstEat=false;t.contactAt=null;t.rivalStartMass=null;
}
export function updateTutorial(t,w,newEvents){
  if(!t||t.done)return Boolean(t?.done);
  if(t.index===0&&!t.seededFlecks){seedFirstFlecks(w);t.seededFlecks=true;}
  const fresh=readEvents(t,w,newEvents);
  if(t.phase!=='active'){
    // An eager player may reach a target before the opening words or fade
    // finish. Count that real interaction as soon as its prompt is active.
    if(t.phase==='intro'||t.phase==='fade-in')t.pending.push(...fresh);
    return false;
  }
  if(t.entered===null)t.entered=w.time;
  const events=t.pending.length?t.pending.splice(0).concat(fresh):fresh;
  if(w.status==='lost'||w.player.mass<12){recoverExercise(t,w);return false;}
  const k=t.key;
  if(t.index===0){
    if(eventIs(events,'eat',e=>e.id?.startsWith('first-ink-')))t.collectedFleck=true;
    if(eventIs(events,'eat',e=>e.id==='first-blue'))t.firstEat=true;
    const blue=live(t,w,'first-blue');
    t.red=!!blue&&blue.mass>=w.player.mass;
    t.missed=!!blue?.sipLastAt&&w.time-blue.sipLastAt>.2;
    // Spending ink too early can turn the only target red. Replenish the
    // practice flecks rather than asking the learner to eat a larger rival.
    if((t.red||k==='flecks'&&!t.collectedFleck)&&!w.drops.some(d=>d.id.startsWith('first-ink-')))seedFirstFlecks(w);
    if(k==='move'&&(eventIs(events,'move')||t.firstEat))proceed(t,w);
    if(t.key==='flecks'&&t.collectedFleck)proceed(t,w);
    if(t.key==='eat'&&t.firstEat)proceed(t,w);
    if(t.key==='grew')proceed(t,w);
  }else if(k==='spike'||k==='hole'){
    const rival=live(t,w,'touch-'+k);
    if(rival){
      t.rivalStartMass??=rival.mass;
      if(t.contactAt===null&&eventIs(events,'damage',e=>e.id===rival.id))t.contactAt=rival.absorption?.startedAt??w.time;
      // Leave both bodies in the water long enough to see the mass exchange.
      // Only the real collision's change to this rival can pass this station.
      const change=Math.max(rival.absorption?.amount??0,Math.abs(rival.mass-t.rivalStartMass));
      if(t.contactAt!==null && change>=7 && w.time-t.contactAt>=1.45)proceed(t,w);
    }else recoverExercise(t,w);
  }else if(k.endsWith('Pair')){
    runPair(t,w,events);
  }else if(k==='intercept'){
    if(eventIs(events,'eat',e=>e.id==='demo-left'))proceed(t,w);
    else if(!live(t,w,'demo-left')){
      // If the whirl got there first, restore just this experiment.
      t.step--;t.key='mixedPair';enter(t,w);
    }
  }else if(k.endsWith('Take')){
    const f=k.slice(0,-4);
    if(eventIs(events,'pickup',e=>e.form===f)||w.player.inventory.some(i=>(i?.type||i)===f))proceed(t,w);
    else if(!w.items.some(item=>item.type===f))stock(w,f);
  }else if(k.endsWith('Use')){
    const f=k.slice(0,-3);
    if(eventIs(events,'form',e=>e.form===f)||w.player.form===f)proceed(t,w);
  }else if(k.endsWith('Try')){
    formTrial(t,w,k.slice(0,-3),events);
  }else if(k==='jet'){
    if(eventIs(events,'push',e=>e.source==='spray'))proceed(t,w);
  }else if(t.index===3){
    t.fullLeaf=Boolean(w.leaves[0]?.flowers.length===3);
    if(eventIs(events,'flower')&&(k!=='store'||eventIs(events,'store')))t.firstEat=true;
    if(k==='store'&&eventIs(events,'store'))proceed(t,w);
    if(t.key==='bloom'&&(eventIs(events,'bloom')||w.leaves.some(l=>l.flowers.length)||t.firstEat))proceed(t,w);
    if(t.key==='flower'&&t.firstEat)proceed(t,w);
  }
  return t.done;
}

export function tutorialFocus(t,w){
  if(!t||t.done)return null;
  if(t.phase==='intro')return null;
  if(t.phase==='hold'||t.phase==='fade-out')return null;
  const k=t.key, e=id=>live(t,w,id);
  if(k==='flecks'||t.red)return w.drops.find(d=>d.id.startsWith('first-ink-'));
  if(k==='move'||k==='eat')return e('first-blue');
  if(k==='spike'||k==='hole')return e('touch-'+k);
  if(k.endsWith('Pair')||k==='intercept')return e('demo-left');
  if(k.endsWith('Take'))return w.items[0];
  if(k==='fishTry')return t.seen.has('push')?t.exit:e('fish-gate');
  if(k==='shrimpTry')return e('shrimp-food');
  if(k==='turtleTry'||k==='dragonTry')return e('guard-target');
  if(k==='jet')return e('push-behind');
  if(k==='store'&&t.fullLeaf)return w.leaves[0]?.flowers[0];
  if(k==='store'||k==='bloom')return w.leaves[0];
  if(k==='flower')return w.leaves[0]?.flowers[0]||w.leaves[0];
  return null;
}
