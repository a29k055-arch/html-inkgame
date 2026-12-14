import {coverSettings} from './opening-save.mjs';

// Fullscreen is requested only from a player gesture. Some iPhone/browser
// combinations do not implement document fullscreen; play remains available.
export function createFullscreen(doc=document){
  const active=()=>Boolean(doc.fullscreenElement||doc.webkitFullscreenElement);
  let wanted=false,requesting=false;
  function leave(){
    wanted=false;
    if(!active())return;
    const exit=doc.exitFullscreen||doc.webkitExitFullscreen;
    try{Promise.resolve(exit?.call(doc)).catch(()=>{});}catch{}
  }
  function enter(enabled){
    if(!enabled)return;
    wanted=true;
    if(active()||requesting)return;
    const el=doc.documentElement,request=el.requestFullscreen||el.webkitRequestFullscreen;
    if(!request)return;
    requesting=true;
    try{
      const result=el.requestFullscreen?el.requestFullscreen({navigationUI:'hide'}):el.webkitRequestFullscreen();
      Promise.resolve(result).catch(()=>{}).finally(()=>{
        requesting=false;
        if(!wanted&&active())leave();
      });
    }catch{requesting=false;}
  }
  return {enter,leave,active};
}
export function needsHomeGuide(ua,standalone){
  return !standalone&&/iPhone/.test(ua)&&/Version\/.*Safari\//.test(ua)
    &&!/(CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\/|MicroMessenger|FBAN|Instagram|Line\/|YaBrowser)/i.test(ua);
}
export function showHomeScreenGuide(lang){
  if(!needsHomeGuide(navigator.userAgent,navigator.standalone||matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches))return;
  if(coverSettings().fullscreen===false)return;
  const supported=['zh','ja','en'];
  if(!lang){
    try{lang=JSON.parse(localStorage.getItem('boku.v6.pond.progress.1')||'{}')?.lang;}catch{}
    if(!supported.includes(lang))lang=(navigator.languages||[navigator.language]).map(s=>s?.split('-')[0]).find(s=>supported.includes(s))||'zh';
  }
  const words={
    zh:['全屏游玩《墨域》','轻点 Safari 的「分享」，选择「添加到主屏幕」。开启「作为网页 App 打开」，再轻点「添加」。','从主屏幕打开，画面更开阔。','轻点任意位置继续'],
    ja:['全画面で遊ぶには','Safari の「共有」から「ホーム画面に追加」を選びます。「Webアプリとして開く」が表示されたら、オンにしてください。','ホーム画面のアイコンから起動すると、画面を広く使えます。','どこでもタップして続ける'],
    en:['Play in full screen','In Safari, tap Share, then Add to Home Screen. Leave Open as Web App on if shown.','Launch from your Home Screen for a wider view.','Tap anywhere to continue']
  };
  const cover=document.getElementById('v6-opening'),guide=document.getElementById('home-guide');
  guide.lang=lang;
  guide.querySelectorAll('[data-copy]').forEach((node,i)=>node.textContent=(words[lang]||words.zh)[i]);
  const close=()=>{guide.remove();cover.inert=false;};
  cover.inert=true;guide.hidden=false;guide.focus({preventScroll:true});
  guide.addEventListener('click',close,{once:true});
  guide.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
}
