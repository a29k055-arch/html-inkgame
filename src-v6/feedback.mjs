import {orientationTip} from './artworks.mjs';

const words={
  zh:{
    hybrid:'轻点前往，双击加速 · 长按滑动转向，松手急停 · 右下角喷墨',
    desktop:'WASD 或方向键移动 · 按住 Shift 喷墨 · 1–3 使用道具',
    tap:'点击或拖动水面移动 · 按住右下按钮喷墨 · 点击右侧道具使用',
    stick:'拖动水面上的摇杆移动 · 按住右下按钮喷墨 · 点击右侧道具使用',
    fish:'鲤鱼',shrimp:'虾',turtle:'乌龟',dragon:'墨龙',
    pickup:(name,slot,mobile)=>mobile?`获得${name} · 点击右侧道具使用`:`获得${name} · 按 ${slot} 或点击道具使用`,
    full:'道具已满，请先使用一个道具，再收取新的道具'
  },
  ja:{
    hybrid:'タップで移動、ダブルタップで加速。長押しで方向を変え、離すと停止。右下で墨を吐けます。',
    desktop:'WASD・方向キーで移動 ／ Shift 長押しで墨を吐く ／ 1〜3 でアイテムを使う',
    tap:'水面をタップ・ドラッグして移動 ／ 右下のボタンを長押し ／ 右側のアイテムをタップして使う',
    stick:'水面のスティックをドラッグして移動 ／ 右下のボタンを長押し ／ 右側のアイテムをタップして使う',
    fish:'コイ',shrimp:'エビ',turtle:'カメ',dragon:'墨の龍',
    pickup:(name,slot,mobile)=>mobile?`${name}を獲得 ／ 右側のアイテムをタップして使う`:`${name}を獲得 ／ ${slot} キーかアイテムをクリックして使う`,
    full:'アイテム枠がいっぱいです。アイテムを使ってから、新しいものを取りましょう'
  },
  en:{
    hybrid:'Tap to swim, double-tap to dash. Hold and drag to steer, release to stop. Jet ink at bottom right.',
    desktop:'WASD / arrows to swim · Hold Shift to jet ink · 1–3 to use items',
    tap:'Tap or drag the water to swim · Hold the lower-right button to jet ink · Tap an item to use it',
    stick:'Drag the joystick to swim · Hold the lower-right button to jet ink · Tap an item to use it',
    fish:'Carp',shrimp:'Shrimp',turtle:'Turtle',dragon:'Ink dragon',
    pickup:(name,slot,mobile)=>mobile?`Collected ${name} · Tap its item icon to use it`:`Collected ${name} · Press ${slot} or click its icon to use it`,
    full:'Inventory full. Use an item before collecting another.'
  }
};
const local=lang=>words[lang]||words.zh;

// Effects are driven by the simulation's contact events and clock. A low frame
// rate does not generate extra notifications, and a paused pond sends no pulses.
export function createFeedback(){
  const toast=document.querySelector('#pond-toast'),edge=document.querySelector('#damage-edge');
  const lessonTip=document.querySelector('#lesson-direction');
  let mobile=false,movement='stick',lang='zh',tutorial=false;
  let front=null,expires=0,damageUntil=-Infinity,lastPulse=-Infinity,lastFull=-Infinity;
  let edgeActive=false;

  function pulse(pattern){
    if(!mobile||typeof navigator.vibrate!=='function')return;
    try{navigator.vibrate(pattern);}catch{/* Some browsers expose vibrate but disallow it. */}
  }
  function visibleDamage(active){
    if(edgeActive===active)return;
    edgeActive=active;edge.classList.toggle('active',active);
  }
  function display(){
    lessonTip.hidden=true;
    if(!front){toast.hidden=true;toast.textContent='';return;}
    if(front.kind==='orientation'){
      const target=tutorial?lessonTip:toast;
      target.textContent=orientationTip(front.artworkIndex,lang);
      target.hidden=false;
      return;
    }
    const l=local(lang);
    const copy=front.kind==='intro'?l[mobile?movement:'desktop']:
      front.kind==='pickup'?l.pickup(l[front.form]||front.form,front.slot,mobile):l.full;
    if(copy!==toast.textContent)toast.textContent=copy;
    toast.hidden=false;
  }
  function hint(frontHint,time,duration){
    front=frontHint;expires=time+duration;display();
  }
  function clear(){
    front=null;expires=0;damageUntil=-Infinity;lastPulse=-Infinity;lastFull=-Infinity;
    display();visibleDamage(false);pulse(0);
  }
  function suspend(){
    // The pause dialog should not have a red wash or keep vibrating behind it.
    damageUntil=-Infinity;lastPulse=-Infinity;visibleDamage(false);pulse(0);
  }
  function begin(options={}){
    clear();
    ({mobile=false,movement='stick',lang='zh',tutorial=false}=options);
    if(mobile&&options.artworkIndex!=null&&orientationTip(options.artworkIndex,lang)){
      hint({kind:'orientation',artworkIndex:options.artworkIndex},0,3);
    }else if(!tutorial)hint({kind:'intro'},0,6.5);
  }
  function update(world,events,nextLang=lang){
    if(!world?.player)return;
    const time=world.time;
    if(nextLang!==lang){lang=nextLang;if(front)display();}
    if(front&&time>=expires){
      if(front.kind==='orientation'&&!tutorial)hint({kind:'intro'},time,6.5);
      else {front=null;display();}
    }
    let caught=false,damaged=false,pickup=null,full=false;
    for(const e of events){
      if(e.type==='eat'&&(e.target==='spike'||e.target==='hole'))caught=true;
      if(e.type==='damage'&&e.mass>0)damaged=true;
      if(e.type==='pickup'){
        const found=world.player.inventory.findIndex(item=>item.id===e.id);
        pickup={kind:'pickup',form:e.form,slot:e.slot??Math.max(1,found+1)};
      }
      if(e.type==='inventoryFull')full=true;
    }
    if(damaged){
      damageUntil=time+.68;
      if(time-lastPulse>=.40){pulse([150,55,150]);lastPulse=time;}
    }else if(caught&&time>=damageUntil&&time-lastPulse>=.20){
      pulse(55);lastPulse=time;
    }
    visibleDamage(time<damageUntil);
    if(!tutorial){
      if(pickup)hint(pickup,time,4.4);
      else if(full&&time-lastFull>=3&&!(front?.kind==='pickup'&&expires-time>2)){
        hint({kind:'full'},time,3.5);lastFull=time;
      }
    }
  }
  return {begin,update,clear,suspend};
}
