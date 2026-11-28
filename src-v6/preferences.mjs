export const QUALITY_LEVELS={
  1:{dpr:1,fps:30,fluid:null,trail:0,aura:0,paint:768},
  2:{dpr:1,fps:30,fluid:null,trail:0,aura:1,paint:1024},
  3:{dpr:1.25,fps:45,fluid:null,trail:1,aura:1,paint:1280},
  4:{dpr:1.5,fps:60,fluid:'performance',trail:2,aura:2,paint:1792},
  5:{dpr:2,fps:60,fluid:'high',trail:2,aura:3,paint:2560}
};
export const isTouchDevice=()=>matchMedia('(pointer:coarse)').matches;
export function defaultQuality(){
  if(!isTouchDevice())return 4;
  // iOS omits deviceMemory; default conservatively without guessing a model.
  return navigator.deviceMemory>=6&&navigator.hardwareConcurrency>=8?3:2;
}
export const qualityLevel=value=>QUALITY_LEVELS[Number(value)]?Number(value):defaultQuality();
export const profile=value=>QUALITY_LEVELS[qualityLevel(value)];
export const homeQuality=value=>Number(value)>=5?'high':Number(value)>=4?'balanced':'performance';
