export const QUALITY_LEVELS={
  1:{dpr:1,fps:60,fluid:null,trail:0,aura:0,paint:768},
  2:{dpr:1,fps:60,fluid:null,trail:0,aura:1,paint:1024},
  3:{dpr:1.25,fps:60,fluid:'performance',trail:1,aura:1,paint:1280},
  4:{dpr:1.5,fps:60,fluid:'performance',trail:2,aura:2,paint:1792},
  5:{dpr:2,fps:60,fluid:'high',trail:2,aura:3,paint:2560}
};
export const isTouchDevice=()=>Boolean(globalThis.matchMedia?.('(pointer:coarse)')?.matches);
export function defaultQuality(){
  if(!isTouchDevice())return 4;
  // iOS omits deviceMemory; default conservatively without guessing a model.
  return globalThis.navigator?.deviceMemory>=6&&globalThis.navigator?.hardwareConcurrency>=8?3:2;
}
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
export function defaultPreferences(){
  return {
    bgmVolume:.28,volume:.3,bgmMuted:false,sfxMuted:false,bgmTrack:'shuffle',sfxStyle:'water',
    quality:defaultQuality(),resolution:1080,fps:60,showRim:true,rimOpacity:1,fullscreen:isTouchDevice(),
    movement:isTouchDevice()?'tap':'stick',cameraMode:'auto',manualZoom:true,controls:'auto',
    homeVisual:'paper',backgroundPolicy:'fixed',language:defaultLanguage(),migratedMute:true
  };
}
export function normalizePreferences(initial={}){
  const cfg={...defaultPreferences(),...initial};
  const clamp=(value,fallback)=>Number.isFinite(Number(value))&&value!==null?Math.max(0,Math.min(1,Number(value))):fallback;
  cfg.quality=qualityLevel(cfg.quality);
  cfg.resolution=[720,1080].includes(Number(cfg.resolution))?Number(cfg.resolution):1080;
  cfg.fps=[0,30,45,60].includes(Number(cfg.fps))&&cfg.fps!==null?Number(cfg.fps):60;
  cfg.showRim=cfg.showRim!==false;
  cfg.rimOpacity=clamp(cfg.rimOpacity,1);
  cfg.bgmVolume=clamp(cfg.bgmVolume,.28);cfg.volume=clamp(cfg.volume,.3);
  cfg.sfxStyle='water';
  if(!['tap','stick'].includes(cfg.movement))cfg.movement=defaultPreferences().movement;
  if(!['auto','staged'].includes(cfg.cameraMode))cfg.cameraMode='auto';
  cfg.manualZoom=cfg.manualZoom!==false;
  if(typeof cfg.fullscreen!=='boolean')cfg.fullscreen=isTouchDevice();
  if(!['auto','pc','mobile'].includes(cfg.controls))cfg.controls='auto';
  return cfg;
}
