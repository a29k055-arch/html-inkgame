import {LoadingScroll} from '../src-v5/ui/loading-scroll.js';
import {HomeArtwork} from '../src-v5/ink/home-artwork.js';
import {createGallery} from './gallery.mjs';
import {applyTranslations,setLanguage,getLanguage,t,artTitle} from '../src-v5/ui/i18n.js';
import {defaultPreferences,normalizePreferences,homeQuality,touchHints} from './preferences.mjs';
import {POND_ARTWORKS} from './artworks.mjs';
import {createBambooLoader} from '../assets/ui/bamboo-scroll/bamboo-scroll.js?v=roll-clearance-2';
import {coverSettings,updateSettings,unlockedArtworks,resetPondSave} from './opening-save.mjs';
import {enhanceSettingsSelects} from './settings-select.mjs';

const $=id=>document.getElementById(id);
const selects=enhanceSettingsSelects($('settings'));
const words={zh:{assets:'游戏资源',file:'正在加载',ready:'素材就绪',prepare:'准备动画',elapsed:'已用',retry:'重试'},
 ja:{assets:'ゲーム素材',file:'読み込み中',ready:'素材の準備完了',prepare:'動きを準備しています',elapsed:'経過',retry:'再試行'},
 en:{assets:'Game assets',file:'Loading',ready:'Assets ready',prepare:'Preparing animation',elapsed:'Elapsed',retry:'Retry'}};
const art=POND_ARTWORKS.map(source=>({
  id:source.galleryId,file:source.id,width:source.width,height:source.height,
  titles:source.titles,title:source.titles.zh,label:source.titles.zh,
  src:new URL('./art/paintings/'+source.id+'.webp',import.meta.url).href
}));
const defaultPainting=art.find(entry=>entry.id==='ink-13');
const cfg=normalizePreferences(coverSettings());
let state={phase:'start',loadedBytes:0,totalBytes:0,completed:0,total:0,preparation:0},visible=true;
let bamboo=null,album=null,ink=null,picture=null,pointerTime=0,lastFrame=0,ending=false,done=false,host=false,settingsOnly=false;
const action=(name,value)=>window.frameElement?.openingAction?.(name,value);
const size=bytes=>(Math.max(0,bytes||0)/1e6).toFixed(2);
const wordsFor=()=>words[getLanguage()]||words.zh;
const estimating={zh:'正在核对总量',ja:'総容量を確認中',en:'Checking total size'};
const progressCanvas=$('bamboo-load');
document.body.dataset.homeVisual=cfg.homeVisual;

class PondLoadingScroll extends LoadingScroll {
 renderResourceLines(){
   const l=wordsFor(),s=state;
   // The bamboo tracks the full load. The final quarter brings in the menu.
   const fraction=this.ready&&this.progress>.998?1:Math.min(.999,this.progress);
   const percent=Math.floor(fraction*100);
   const lang=getLanguage(),isPreparing=['download-ready','prepare','ready'].includes(s.phase);
   const late=Math.max(0,(fraction-.74)/.26);
   const unfold=late*late*(3-2*late);
   document.body.style.setProperty('--late-ui',unfold);
   if(bamboo&&this.drawnFraction!==fraction){bamboo.setProgress(fraction);this.drawnFraction=fraction;}
   progressCanvas.setAttribute('aria-valuenow',percent);progressCanvas.setAttribute('aria-label',l.assets);
   $('loading-percent').textContent=percent+'%';$('loadProgress').value=fraction;
   this.resourceLine.hidden=!s.totalBytes;
   if(s.totalBytes){
     const volume=size(s.loadedBytes)+(s.sizeComplete?' / '+size(s.totalBytes)+' MB':' MB · '+estimating[lang]);
     this.resourceLine.textContent=l.assets+' '+volume+' · '+l.elapsed+' '+Math.floor((s.elapsedMs||0)/1000)+(lang==='en'?'s':'秒');
   }
   $('loadingCurrent').textContent=isPreparing?(this.ready?l.ready:l.prepare):s.current?l.file+' · '+s.current:'';
   if(this.resourceLine.hidden!==this.lastLineHidden){this.lastLineHidden=this.resourceLine.hidden;this.align();}
 }
}
const loader=new PondLoadingScroll($('loading'),{title:1,bamboo:1,menu:1,pond:97});

function fail(error){
 if(loader.failed||done)return;
 loader.fail();$('loading').setAttribute('aria-busy','false');$('loadingText').textContent=t('loadError');
 $('loadingCurrent').textContent=String(error?.message||error||'');$('loadingCurrent').title=$('loadingCurrent').textContent;
 $('loading').querySelector('[data-retry]').onclick=()=>{if(window.frameElement?.openingAction)action('retry');else window.parent.location.reload();};
}
const visualAssets=Promise.all([
 loader.track('title',Promise.all([...$('home').querySelectorAll('.title-mark img')].map(img=>img.decode())),{required:true}),
 loader.track('bamboo',createBambooLoader(progressCanvas,{fitCanvas:true}).then(obj=>{bamboo=obj;progressCanvas.setAttribute('role','progressbar');}),{required:true})
]);
visualAssets.catch(fail);
function updateBoot(){
 if(loader.failed||done)return;
 loader.resourceState=state;loader.resourceUpdated=performance.now();
 const bytes=Math.max(0,Math.min(1,state.progress||0)),prep=Math.max(0,Math.min(1,state.preparation||0));
 loader.partials.set('pond',Math.min(.99,bytes*.77+prep*.21));loader.updateTarget();
 if(state.phase==='ready'&&!ending){
   ending=true;
   (async()=>{
     await Promise.all([visualAssets,menuAssets]);await loader.track('pond',Promise.resolve(),{required:true});
     await loader.finish();
     done=true;bamboo?.setProgress(1);progressCanvas.setAttribute('aria-valuenow',100);
     $('loading').setAttribute('aria-busy','false');$('home').inert=false;
     $('grindBtn').focus({preventScroll:true});
     parent.postMessage({type:'boku:v6-opening-ready'},location.origin);
   })().catch(fail);
 }
}
function select(button){for(const item of document.querySelectorAll('.menu button'))item.classList.toggle('selected',item===button);}
for(const btn of document.querySelectorAll('.menu button'))for(const event of ['focus','pointerenter'])btn.addEventListener(event,()=>select(btn));
$('home').addEventListener('keydown',e=>{
 if(!['ArrowDown','ArrowUp'].includes(e.key))return;
 const menu=[...document.querySelectorAll('.menu button')],i=menu.indexOf(document.activeElement);
 e.preventDefault();menu[(Math.max(0,i)+(e.key==='ArrowDown'?1:menu.length-1))%menu.length].focus();
});
$('grindBtn').onclick=()=>action('play');
const settingsTabs=[...document.querySelectorAll('[data-settings-tab]')];
function selectSettingsTab(id,focus=false){
  selects.close();
  for(const button of settingsTabs){
    const selected=button.dataset.settingsTab===id;
    button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;
    $(button.getAttribute('aria-controls')).hidden=!selected;
    if(selected&&focus)button.focus();
  }
  document.querySelector('.settings-content').scrollTop=0;
}
for(const button of settingsTabs){
  button.onclick=()=>selectSettingsTab(button.dataset.settingsTab);
  button.onkeydown=e=>{
    const current=settingsTabs.indexOf(button);
    const next=e.key==='ArrowRight'?(current+1)%settingsTabs.length:e.key==='ArrowLeft'?(current+settingsTabs.length-1)%settingsTabs.length:e.key==='Home'?0:e.key==='End'?settingsTabs.length-1:-1;
    if(next<0)return;e.preventDefault();selectSettingsTab(settingsTabs[next].dataset.settingsTab,true);
  };
}
function openPreferences(inside=false){
  settingsOnly=inside;displayPrefs();selectSettingsTab('general');
  if(!$('settings').open)$('settings').showModal();
}
$('settingsBtn').onclick=()=>openPreferences();
$('unlockPaintings').onclick=()=>{
  if(settingsOnly)return;
  action('unlock-paintings');
  extraPrefs();
};
$('closeSettings').onclick=()=>$('settings').close();
$('materialNoticeBtn').onclick=()=>$('materialNotice').showModal();
$('closeMaterialNotice').onclick=()=>$('materialNotice').close();
$('settings').addEventListener('close',()=>{if(settingsOnly){settingsOnly=false;action('settings-closed');}});
$('resetData').onclick=()=>{if(!settingsOnly)$('resetConfirm').showModal();};
$('cancelReset').onclick=()=>$('resetConfirm').close();
$('confirmReset').onclick=()=>{if(!settingsOnly){resetPondSave();parent.location.reload();}};
const unlockLabels={
 zh:['解锁所有画卷','所有画卷已解锁'],
 ja:['すべての絵巻を解放','すべての絵巻を解放済み'],
 en:['Unlock all paintings','All paintings unlocked']
};
const extraWords={
 zh:{
  tabs:['常规','音效与音乐','画面质量','操作设置','视角设置'],tabList:'设置分类',
  effect:'特效质量',quality:['1 · 极简','2 · 流畅','3 · 标准','4 · 精细','5 · 极致'],
  detail:['无拖尾和粒子，保留清晰画面。','柔和边缘光效，无拖尾。','手机推荐：短墨尾、少量墨粒与柔光。','推荐电脑：流体墨尾、适量粒子。','完整流体墨尾及粒子。'],
  fullscreen:'全屏游玩',fullscreenDetail:'浏览器支持时，进入或继续游戏自动尝试全屏；暂停或返回目录可恢复浏览器界面。iPhone 若无法全屏，请通过 Safari「添加到主屏幕」并以网页 App 打开。',
  resetSettingsQuestion:'确定恢复默认设置？',resetSettingsWarning:'将所有设置恢复为当前设备的默认值，游戏记录会保留。',resetSettingsConfirm:'确认恢复',
  resolution:'渲染精度',resolutionDetail:'按设备推荐像素密度缩放整个画面；100% 为推荐，较高精度更清晰但耗费更多性能。',cameraHeight:'摄像机位置',cameraHeightDetail:'100% 为默认高度，数值越高视野越远。成长自动抬升和手动查看地图仍独立生效。',fps:'帧率上限',unlimited:'无上限',rim:'显示自身体型圈',opacity:'体型圈透明度',
  controlsGuide:["点击＋摇杆模式下，轻点前往，双击加速。长按后拖动可转向，松手即停。隐藏摇杆也能操作。","点击模式下，松手后会游到最后指向的位置。摇杆模式下，拖得越远游得越快。也可用 WASD 或方向键移动。","按住 Shift、空格或右下角按钮喷墨。化身为鱼或龙时，同一按键改为向前吐泡。","点右下角道具或按数字键 1、2、3 使用。化身鲤鱼时，把摇杆拉出外圈或连按两次同一方向键并按住，即可冲刺。"],
  cameraGuide:["点击或拖动小地图，查看池中其他位置。","双击或连续轻点两下小地图，让镜头重新跟随自己。","允许手动缩放时，滚轮或在水面双指捏合可调节视野。放大时镜头会回到自己。"],
  method:'移动方式',moves:['点击＋摇杆','点击','摇杆'],showStick:'显示摇杆',layout:'界面布局',
  mode:'镜头模式',modes:['连续自动','分档自动'],manual:'允许手动缩放',hint:'连续自动使墨球在屏幕上的大小保持稳定；分档自动按成长阶段调整视野。',
  resetSettings:'重置设置',resetData:'重置记录',resetQuestion:'确定重置游戏记录？',resetWarning:'清除通关记录，并恢复为从第一幅逐关开启。游戏设置会保留。',resetConfirm:'确认重置',noMusic:'不播放',musicCredits:'音乐来源及许可：Charlie Huang / PeriTune'
 },
 ja:{
  tabs:['一般','音と音楽','画面品質','操作','カメラ'],tabList:'設定の分類',
  effect:'エフェクト品質',quality:['1 · 最軽量','2 · 軽量','3 · 標準','4 · 高品質','5 · 最高品質'],
  detail:['軌跡・粒子エフェクトなし。画面の鮮明さは維持。','柔らかな輪郭、軌跡なし。','スマートフォン向け。短い墨の軌跡に、淡い光と細かな墨の粒が残ります。','PC推奨：流体の墨と適度な粒子。','すべての墨・粒子エフェクト。'],
  fullscreen:'全画面プレイ',fullscreenDetail:'ブラウザが対応している場合、開始・再開時に全画面に切り替わります。一時停止や一覧に戻ると解除されます。iPhoneで非対応の場合、Safariで「ホーム画面に追加」し、Webアプリとして開いてください。',
  resetSettingsQuestion:'設定を初期化しますか？',resetSettingsWarning:'端末に合った初期設定に戻ります。プレイ記録は維持されます。',resetSettingsConfirm:'初期化する',
  resolution:'レンダリング精度',resolutionDetail:'端末の推奨ピクセル密度を基準に、画面全体の描画精度を調整します。100%が推奨値です。',cameraHeight:'カメラの高さ',cameraHeightDetail:'100%が標準。数値を上げると視野が広がります。成長による自動ズームやミニマップ操作はそのまま使えます。',fps:'最大フレームレート',unlimited:'無制限',rim:'自分の大きさの輪を表示',opacity:'輪の不透明度',
  controlsGuide:["「タップ＋スティック」では、タップで移動、ダブルタップでダッシュ。長押ししたまま指を動かすと向きが変わり、指を離すと止まります。スティックは非表示でも使えます。","「タップ」では指を離した場所まで泳ぎます。「スティック」では大きく倒すほど速く泳げます。WASDキーや矢印キーでも移動できます。","Shiftキー、スペースキー、または右下のボタンを長押しすると墨を吐きます。コイや龍の姿では、同じ操作で前方に泡を吐きます。","右下のアイテムをタップするか、数字キーの1〜3で使えます。コイの姿では、スティックを外まで引くか、同じ方向キーを2回押してそのまま押し続けるとダッシュできます。"],
  cameraGuide:["ミニマップをタップしたり、押したまま動かしたりすると、その場所を見渡せます。","ミニマップをダブルクリック、またはすばやく2回タップすると、カメラが自分を追いかけます。","手動ズームをオンにすると、ホイールや水面でのピンチ操作で拡大・縮小できます。拡大すると自分の位置に戻ります。"],
  method:'移動方法',moves:['タップ＋スティック','タップ','スティック'],showStick:'スティックを表示',layout:'画面レイアウト',
  mode:'カメラの動き',modes:['連続自動ズーム','段階的な自動ズーム'],manual:'手動ズームを許可',hint:'連続ズームは墨の画面上の大きさを保ちます。段階ズームは成長に合わせて視野を変えます。',
  resetSettings:'設定を初期化',resetData:'記録を消去',resetQuestion:'プレイ記録を消去しますか？',resetWarning:'クリア記録を消去し、ステージを最初から順に解放する設定に戻します。ゲーム設定は引き継がれます。',resetConfirm:'消去する',noMusic:'再生しない',musicCredits:'音楽クレジット：Charlie Huang / PeriTune'
 },
 en:{
  tabs:['General','Audio','Display','Controls','Camera'],tabList:'Settings categories',
  effect:'Effects quality',quality:['1 · Minimal','2 · Smooth','3 · Standard','4 · Detail','5 · Ultra'],
  detail:['No trails or particles. Retains crisp artwork.','Soft glow, no trail.','Recommended for phones: short fluid trails, sparse ink particles and a soft glow.','Recommended for PCs: fluid trail and moderate particles.','Full fluid trail and particle effects.'],
  fullscreen:'Fullscreen play',fullscreenDetail:'When supported by your browser, the game attempts fullscreen on entry or resume. Pause or return to the level list to restore browser controls. If fullscreen is unavailable on iPhone, use Safari’s Add to Home Screen and open as a web app.',
  resetSettingsQuestion:'Restore default settings?',resetSettingsWarning:'Restore all settings to the defaults for this device. Your game records will be kept.',resetSettingsConfirm:'Restore defaults',
  resolution:'Render precision',resolutionDetail:'Scale the full scene relative to the recommended device pixel density. 100% is recommended; higher values need more performance.',cameraHeight:'Camera height',cameraHeightDetail:'100% is the default; higher values show more of the pond. Growth zoom and manual map inspection remain independent.',fps:'Frame rate limit',unlimited:'Unlimited',rim:'Show player size ring',opacity:'Ring opacity',
  controlsGuide:["In Tap + joystick, tap to swim, double-tap to dash, or hold and drag to steer. Release a hold to stop. The joystick works even when hidden.","In Tap mode, swim to the point where you release. In Joystick mode, drag farther to swim faster. WASD and arrow keys work in all modes.","Hold Shift, Space or the lower-right button to jet ink. As a carp or dragon, the same control blows bubbles ahead.","Tap an item at the bottom right or press 1, 2 or 3 to use it. As a carp, drag past the joystick rim or tap a direction key twice and hold the second press to dash."],
  cameraGuide:["Click, tap or drag on the minimap to inspect the pond.","Double-click or double-tap the minimap to follow your swimmer again.","With manual zoom enabled, scroll or pinch on the water to change the view. Zoom in to return to your swimmer."],
  method:'Movement',moves:['Tap + joystick','Tap','Joystick'],showStick:'Show joystick',layout:'Interface layout',
  mode:'Camera mode',modes:['Continuous auto','Stepped auto'],manual:'Allow manual zoom',hint:'Continuous auto keeps your ink a steady size on screen. Stepped auto adjusts the view at growth milestones.',
  resetSettings:'Reset settings',resetData:'Reset records',resetQuestion:'Reset your game records?',resetWarning:'Clears completion records and restores stage-by-stage unlocking from painting 01. Your settings are kept.',resetConfirm:'Reset records',noMusic:'No music',musicCredits:'Music credits: Charlie Huang / PeriTune'
 }
};
const touchGuide={
 zh:['轻点目的地，双击加速。长按先游向指尖，滑动转向，松手即停。隐藏摇杆也能操作。',
     '单独用点击模式时，松手后会游到最后指向的位置。单独用摇杆时，拖得越远游得越快。',
     '按住右下角大圆喷墨。化身鲤鱼或墨龙后，按住可向前吐泡。',
     '轻点任一道具即可使用。空位从左侧补齐。化身鲤鱼后，还可把摇杆拉出外圈冲刺。'],
 ja:['タップで移動、ダブルタップでダッシュ。長押しで指先へ泳ぎ、指を動かすと方向転換、離すと停止します。スティックは非表示でも使えます。',
     'タップ操作では指を離した場所まで泳ぎます。スティック操作では大きく倒すほど速く泳げます。',
     '右下の大きなボタンを長押しして墨を吐きます。コイや龍の姿では前方に泡を吐きます。',
     '好きなアイテムをタップして使います。残りは左から順に詰まります。コイの姿ではスティックを外まで引いてダッシュできます。'],
 en:['Tap a destination or double-tap to dash. Hold to swim toward your finger, drag to steer and lift to stop. The joystick also works when hidden.',
     'In Tap mode, lift to keep swimming to the last point. In Joystick mode, drag farther to swim faster.',
     'Hold the large circle at the bottom right to jet ink. As a carp or dragon, hold it to blow bubbles ahead.',
     'Tap any item to use it. The rest slide toward the left slot. As a carp, drag beyond the joystick rim to dash.']
};
function extraPrefs(){
 const l=extraWords[getLanguage()]||extraWords.zh;
 settingsTabs.forEach((tab,i)=>tab.textContent=l.tabs[i]);$('settings-tabs').setAttribute('aria-label',l.tabList);
 for(const [id,values] of [['quality',l.quality],['movement',l.moves],['camera-mode',l.modes]])Array.from($(id).options).forEach((o,i)=>o.textContent=values[i]);
 $('quality-detail').textContent=l.detail[cfg.quality-1];
 for(const [id,key] of [
   ['quality-label','effect'],['resolution-label','resolution'],['resolution-detail','resolutionDetail'],['camera-height-label','cameraHeight'],['camera-height-detail','cameraHeightDetail'],['fps-label','fps'],['fps-unlimited','unlimited'],
   ['fullscreen-label','fullscreen'],['fullscreen-detail','fullscreenDetail'],['reset-settings-title','resetSettingsQuestion'],
   ['reset-settings-warning','resetSettingsWarning'],['confirmResetSettings','resetSettingsConfirm'],
   ['rim-label','rim'],['rim-opacity-label','opacity'],['movement-label','method'],['show-stick-label','showStick'],['layout-label','layout'],
   ['camera-label','mode'],['manual-label','manual'],['camera-detail','hint'],['resetSettings','resetSettings'],['resetData','resetData'],['music-credits','musicCredits']
 ])$(id).textContent=l[key];
 const controls=touchHints(cfg.controls)?touchGuide[getLanguage()]||touchGuide.zh:l.controlsGuide;
 for(const [id,lines] of [['controls-guide',controls],['camera-guide',l.cameraGuide]]){
   $(id).replaceChildren(...lines.map(line=>{const item=document.createElement('li');item.textContent=line;return item;}));
 }
 const silent=$('bgmTrack').querySelector('option[value=none]');if(silent)silent.textContent=l.noMusic;
 const confirm=$('resetConfirm');
 for(const [key,value] of [['resetQuestion',l.resetQuestion],['resetWarning',l.resetWarning],['resetConfirm',l.resetConfirm]])confirm.querySelector('[data-i18n="'+key+'"]').textContent=value;
 $('movement').value=cfg.movement;$('camera-mode').value=cfg.cameraMode;$('manual-zoom').checked=cfg.manualZoom;
 $('show-stick-row').hidden=cfg.movement==='tap';
 $('show-stick').checked=cfg.movement==='stick'?cfg.showStick:cfg.showHybridStick;
 $('resolution').value=cfg.resolution;$('fps').value=cfg.fps;$('show-rim').checked=cfg.showRim;
 $('camera-height').value=cfg.cameraHeight;$('camera-height-value').textContent=cfg.cameraHeight+'%';
 $('fullscreen').checked=cfg.fullscreen;
 $('rim-opacity').value=Math.round(cfg.rimOpacity*100);$('rim-opacity').disabled=!cfg.showRim;
 $('rim-opacity-value').textContent=$('rim-opacity').value+'%';
 $('resetData').hidden=settingsOnly;
 const unlock=$('unlockPaintings');
 unlock.hidden=settingsOnly;
 unlock.disabled=Boolean(action('all-paintings-open'));
 unlock.textContent=unlockLabels[getLanguage()][Number(unlock.disabled)];
  selects.sync();
}
$('movement').onchange=e=>{cfg.movement=e.target.value;extraPrefs();persist();};
$('show-stick').onchange=e=>{cfg[cfg.movement==='stick'?'showStick':'showHybridStick']=e.target.checked;persist();};
$('camera-mode').onchange=e=>{cfg.cameraMode=e.target.value;persist();};
$('camera-height').oninput=e=>{cfg.cameraHeight=Number(e.target.value);$('camera-height-value').textContent=cfg.cameraHeight+'%';persist();};
$('manual-zoom').onchange=e=>{cfg.manualZoom=e.target.checked;persist();};
$('controls').onchange=e=>{cfg.controls=e.target.value;extraPrefs();persist();};
for(const id of ['resolution','fps'])$(id).onchange=e=>{cfg[id]=Number(e.target.value);persist();};
$('fullscreen').onchange=e=>{cfg.fullscreen=e.target.checked;persist();};
$('show-rim').onchange=e=>{cfg.showRim=e.target.checked;extraPrefs();persist();};
$('rim-opacity').oninput=e=>{cfg.rimOpacity=Number(e.target.value)/100;$('rim-opacity-value').textContent=e.target.value+'%';persist();};
$('resetSettings').onclick=()=>$('resetSettingsConfirm').showModal();
$('cancelResetSettings').onclick=()=>$('resetSettingsConfirm').close();
$('confirmResetSettings').onclick=()=>{
 $('resetSettingsConfirm').close();
 const defaults=defaultPreferences();
 for(const key of Object.keys(cfg))delete cfg[key];
 Object.assign(cfg,defaults);
 localize(defaults.language,true);
 chooseBackground().then(startBackgroundLoop);
};
document.addEventListener('pointerdown',()=>action('unmute'),{passive:true});
function persist(){cfg.language=getLanguage();updateSettings(cfg);action('preferences',{...cfg});}
function displayPrefs(){
 $('language').value=getLanguage();$('bgmVolume').value=Math.round(cfg.bgmVolume*100);$('bgmValue').textContent=$('bgmVolume').value+'%';
 $('sfxVolume').value=Math.round(cfg.volume*100);$('sfxValue').textContent=$('sfxVolume').value+'%';
 $('sfxStyle').value=cfg.sfxStyle;
 for(const channel of ['bgm','sfx'])$(channel+'Mute').setAttribute('aria-pressed',String(cfg[channel+'Muted']));
 $('controls').value=cfg.controls;$('backgroundPolicy').value=cfg.backgroundPolicy;$('quality').value=cfg.quality;extraPrefs();$('homeVisual').value=cfg.homeVisual;$('bgmTrack').value=cfg.bgmTrack;
 $('backgroundCaption').textContent=cfg.homeVisual==='painting'&&picture?artTitle(picture):'';
 selects.sync();
}
const japaneseSettings={
 bgmVolume:'BGMの音量',bgmTrack:'BGMの選択',sfxVolume:'効果音の音量',sfxStyle:'効果音の種類',controls:'操作方法',
 homeVisual:'タイトル画面',background:'背景の切り替え',paperHome:'和紙',paintingHome:'絵を表示',
 fixed:'固定',random:'ランダム',rotate:'順番に切り替える',unlockedPool:'解放した絵から選ぶ',
 auto:'自動',pc:'マウス・キーボード',mobile:'タッチ操作',reset:'セーブデータを消去',
 resetQuestion:'プレイ記録を消去しますか？',resetWarning:'クリアしたステージの記録を消去します。設定は維持されます。',
 resetConfirm:'消去する',loading:'水墨画を準備しています…'
};
function refreshLanguage(){
 applyTranslations();
 if(getLanguage()==='ja')for(const el of document.querySelectorAll('[data-i18n]')){
   const native=japaneseSettings[el.dataset.i18n];if(native)el.textContent=native;
 }
}
function localize(lang,notify=false){
 if(!['zh','ja','en'].includes(lang))return;
 if(lang!==getLanguage())setLanguage(lang);refreshLanguage();
 for(const option of $('bgmTrack').options)if(option.dataset.titles){
   const titles=JSON.parse(option.dataset.titles);option.textContent=titles[lang]||titles.zh||titles.en||option.value;
 }
 displayPrefs();if(notify){action('language',lang);persist();}
}
$('language').onchange=e=>localize(e.target.value,true);
for(const [id,key] of [['bgmVolume','bgmVolume'],['sfxVolume','volume']])$(id).oninput=e=>{
 cfg[key]=Number(e.target.value)/100;
 cfg[key==='volume'?'sfxMuted':'bgmMuted']=cfg[key]===0;displayPrefs();persist();
};
$('quality').onchange=e=>{cfg.quality=Number(e.target.value);if(cfg.homeVisual==='painting')background(picture?.id||cfg.backgroundId).then(startBackgroundLoop);extraPrefs();persist();};
$('bgmTrack').onchange=e=>{cfg.bgmTrack=e.target.value;persist();};
$('sfxStyle').onchange=()=>{cfg.sfxStyle='water';persist();};
for(const channel of ['sfx','bgm'])$(channel+'Mute').onclick=()=>{cfg[channel+'Muted']=!cfg[channel+'Muted'];displayPrefs();persist();};
let revision=0;
async function background(id){
 const current=++revision;
 if(cfg.homeVisual!=='painting'){ink?.dispose();ink=null;document.body.dataset.homeVisual='paper';displayPrefs();return;}
 const entry=art.find(a=>a.id===id)||defaultPainting;
 const image=new Image();image.src=entry.src;
 try{await image.decode();if(revision!==current)return;document.body.dataset.homeVisual='painting';
   if(cfg.quality>=4){$('homeFluid').style.backgroundImage='none';ink??=new HomeArtwork($('homeFluid'),homeQuality(cfg.quality));if(ink.fluid.quality!==homeQuality(cfg.quality))ink.setQuality(homeQuality(cfg.quality));else ink.resize();ink.setBackground(image);}
    else {ink?.dispose();ink=null;$('homeFluid').style.backgroundImage='url('+image.src+')';$('homeFluid').style.backgroundSize='cover';$('homeFluid').style.backgroundPosition='center';}
    picture=entry;
   cfg.backgroundId=entry.id;displayPrefs();
 }catch{if(current===revision){cfg.homeVisual='paper';document.body.dataset.homeVisual='paper';displayPrefs();}}
}
// V5's fixed, random, rotating and unlocked pools use the paintings won in this campaign.
let rotationAge=0;
function chooseBackground(next=false){
 const cleared=unlockedArtworks();
 let pool=art.filter(entry=>cleared.has(entry.id)||(cfg.backgroundPolicy!=='unlocked'&&(entry===art[0]||entry===defaultPainting)));
 if(!pool.length)pool=[defaultPainting];
 let chosen;
 if(cfg.backgroundPolicy==='random'||cfg.backgroundPolicy==='unlocked'){
   const alternatives=pool.filter(entry=>entry!==picture);
   const choices=alternatives.length?alternatives:pool;chosen=choices[Math.floor(Math.random()*choices.length)];
 }else if(next||cfg.backgroundPolicy==='rotate'){
   chosen=pool[(pool.indexOf(picture)+1)%pool.length];
 }else chosen=pool.find(entry=>entry.id===cfg.backgroundId)||defaultPainting;
 rotationAge=0;return background(chosen.id);
}
$('backgroundPolicy').onchange=e=>{cfg.backgroundPolicy=e.target.value;chooseBackground().then(persist);};
$('homeVisual').onchange=e=>{cfg.homeVisual=e.target.value;chooseBackground().then(()=>{persist();startBackgroundLoop();});};
$('nextBackground').onclick=()=>chooseBackground(true).then(persist);
for(const ev of ['pointerdown','pointermove'])$('stage').addEventListener(ev,e=>{
 if(!ink||!visible||e.target.closest('button,dialog')||(ev==='pointermove'&&e.timeStamp-pointerTime<65))return;
 pointerTime=e.timeStamp;ink.interact(e.clientX,e.clientY,ev==='pointerdown');
});
let frame=0;
function startBackgroundLoop(){if(!visible||!ink||frame)return;lastFrame=0;
 const draw=now=>{frame=0;if(!visible||!ink)return;const dt=lastFrame?Math.min(.1,(now-lastFrame)/1000):0;
   if(!document.querySelector('dialog[open]')){ink.draw(dt);if(cfg.backgroundPolicy==='rotate'&&(rotationAge+=dt)>=35)chooseBackground(true).then(persist);}
   lastFrame=now;frame=requestAnimationFrame(draw);};
 frame=requestAnimationFrame(draw);
}
$('stage').addEventListener('pointermove',startBackgroundLoop,{passive:true});
addEventListener('resize',()=>ink?.resize());
function setVisible(value){
 visible=!!value;if(!visible){cancelAnimationFrame(frame);frame=0;for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();}
 else{album?.refresh();if(done)$('grindBtn').focus({preventScroll:true});startBackgroundLoop();}
}
album=createGallery(art,{
  onBackground(id){cfg.homeVisual='painting';cfg.backgroundPolicy='fixed';background(id).then(()=>{persist();startBackgroundLoop();});},
  onSelect(index){action('gallery',index);}
});
const menuAssets=loader.track('menu',chooseBackground().then(startBackgroundLoop),{required:true});
menuAssets.catch(fail);
localize(getLanguage());
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==parent||e.data?.scope!=='boku-v6-cover')return;
 const q=e.data;
 if(q.type==='init'){if(!host){host=true;const tracks=[{id:'shuffle',label:'bgmShuffle'},{id:'none',label:'none'},...(q.tracks||[]).filter(tr=>!['shuffle','none'].includes(tr.id))];
   for(const tr of tracks){
     const o=document.createElement('option');o.value=tr.id;
     if(tr.titles)o.dataset.titles=JSON.stringify(tr.titles);
     else if(tr.id!=='none')o.dataset.i18n=tr.label||tr.id;
     $('bgmTrack').append(o);
   }
   if(!tracks.some(tr=>tr.id===cfg.bgmTrack))cfg.bgmTrack='shuffle';
   action('preferences',{...cfg});
 }localize(action('current-language'));}
 else if(q.type==='state'){state=q.value;updateBoot();}
 else if(q.type==='error')fail(q.message);
 else if(q.type==='language')localize(action('current-language'));
 else if(q.type==='settings'){
   document.documentElement.dataset.settingsOnly='true';$('stage').inert=true;
   openPreferences(true);
 }else if(q.type==='visibility'){
   delete document.documentElement.dataset.settingsOnly;$('stage').inert=false;setVisible(q.open);
 }
});
parent.postMessage({scope:'boku-v6-cover',type:'hello'},location.origin);action('hello');
setTimeout(()=>{if(!host)fail(({zh:'无法连接游戏',ja:'ゲームに接続できませんでした。',en:'Could not connect to the game.'})[getLanguage()]);},25000);
