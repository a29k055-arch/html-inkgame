export const QUALITY_LEVELS={
  1:{dpr:1,fps:60,fluid:null,trail:0,aura:0,paint:768},
  2:{dpr:1,fps:60,fluid:null,trail:0,aura:1,paint:1024},
  3:{dpr:1.25,fps:60,fluid:'performance',trail:1,aura:1,paint:1280},
  4:{dpr:1.5,fps:60,fluid:'performance',trail:2,aura:2,paint:1792},
  5:{dpr:2,fps:60,fluid:'high',trail:2,aura:3,paint:2560}
};
export const isTouchDevice=()=>Boolean(globalThis.matchMedia?.('(pointer:coarse)')?.matches);
// A mouse can change the primary pointer on a phone; a touchscreen alone
// should not force a desktop browser into fullscreen.
export function defaultFullscreen(device=globalThis.navigator,coarse=isTouchDevice()){
  const ua=device?.userAgent||'';
  if(device?.userAgentData?.mobile||/iPhone|iPad|iPod|Android|Mobile/i.test(ua)||
     (device?.platform==='MacIntel'&&device.maxTouchPoints>1))return true;
  if(/Windows NT|Macintosh|X11|CrOS/i.test(ua))return false;
  return coarse;
}
// A phone or tablet may report a fine primary pointer with a mouse attached.
export const touchHints=layout=>layout==='mobile'||isTouchDevice()||
  /iPhone|iPad|iPod|Android/i.test(globalThis.navigator?.userAgent||'')||
  (globalThis.navigator?.platform==='MacIntel'&&globalThis.navigator?.maxTouchPoints>1);
export function defaultQuality(){
  return touchHints('auto')?3:4;
}
export const renderPrecision=value=>[50,75,100,125].includes(Number(value))?Number(value):Number(value)===720?75:100;
export const renderDensity=(value,dpr=globalThis.devicePixelRatio||1)=>Math.min(3,Math.max(.5,Math.min(2,Math.max(1,dpr))*renderPrecision(value)/100));
export const cameraHeight=value=>Number.isFinite(Number(value))&&value!==null?Math.max(70,Math.min(160,Math.round(Number(value)/5)*5)):100;
export const qualityLevel=value=>QUALITY_LEVELS[Number(value)]?Number(value):defaultQuality();
export const profile=value=>QUALITY_LEVELS[qualityLevel(value)];
export const homeQuality=value=>Number(value)>=5?'high':Number(value)>=4?'balanced':'performance';

export function defaultLanguage(){
  for(const tag of globalThis.navigator?.languages??[]){
    const language=String(tag).toLowerCase().split('-')[0];
    if(['zh','ja','en'].includes(language))return language;
  }
  return 'zh';
}
export const audioDefaults=Object.freeze({bgmVolume:.28,volume:.3,bgmMuted:true,sfxMuted:false,bgmTrack:'shuffle',sfxStyle:'water'});
export function defaultPreferences(){
  return {
    ...audioDefaults,
    quality:defaultQuality(),resolution:100,fps:60,showRim:true,rimOpacity:1,fullscreen:defaultFullscreen(),
    movement:'hybrid',showHybridStick:false,showStick:true,cameraMode:'auto',cameraHeight:100,manualZoom:true,controls:'auto',
    homeVisual:'paper',backgroundPolicy:'fixed',language:defaultLanguage(),migratedMute:true
  };
}
export function normalizePreferences(initial={}){
  const defaults=defaultPreferences(),cfg={...defaults,...initial};
  const clamp=(value,fallback)=>Number.isFinite(Number(value))&&value!==null?Math.max(0,Math.min(1,Number(value))):fallback;
  cfg.quality=qualityLevel(cfg.quality);
  cfg.resolution=renderPrecision(cfg.resolution);
  cfg.cameraHeight=cameraHeight(cfg.cameraHeight);
  cfg.fps=[0,30,45,60].includes(Number(cfg.fps))&&cfg.fps!==null?Number(cfg.fps):60;
  cfg.showRim=cfg.showRim!==false;
  cfg.rimOpacity=clamp(cfg.rimOpacity,1);
  cfg.bgmVolume=clamp(cfg.bgmVolume,defaults.bgmVolume);cfg.volume=clamp(cfg.volume,defaults.volume);
  cfg.sfxStyle='water';
  if(!['hybrid','tap','stick'].includes(cfg.movement))cfg.movement='hybrid';
  cfg.showHybridStick=cfg.showHybridStick===true;
  cfg.showStick=cfg.showStick!==false;
  if(!['auto','staged'].includes(cfg.cameraMode))cfg.cameraMode='auto';
  cfg.manualZoom=cfg.manualZoom!==false;
  for(const key of ['fullscreen','bgmMuted','sfxMuted'])if(typeof cfg[key]!=='boolean')cfg[key]=defaults[key];
  if(!['auto','pc','mobile'].includes(cfg.controls))cfg.controls='auto';
  return cfg;
}
