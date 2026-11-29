import { WaterPickupAudio } from '../src-v5/reveal/pickup-audio.js';
import { BgmAudio } from './bgm.mjs';

const intervals={food:240,enemy:210,item:300,drop:360};
const priority={food:0,enemy:3,item:2,drop:1};
const cueType=event=>{
  if(event.type==='eat')return event.target==='drop'?'food':'enemy';
  if(event.type==='pickup'||event.type==='form')return 'item';
  if(event.type==='flower'||event.type==='win')return 'drop';
  return null;
};

export function createInkSound() {
  const water = new WaterPickupAudio(), music = new BgmAudio();
  let prefs = {volume:.3,bgmVolume:.28,bgmTrack:'shuffle',bgmMuted:false,sfxMuted:false};
  let enabled = true;
  let lastPlayed=-Infinity;
  const lastByType={food:-Infinity,enemy:-Infinity,item:-Infinity,drop:-Infinity};
  function levels() {
    const muted=!enabled||document.hidden;
    water.setVolume(prefs.volume);
    water.setMuted(muted||prefs.sfxMuted);
    music.setMuted(muted||prefs.bgmMuted);
    music.setVolume(prefs.bgmVolume);
  }
  function configure(next={}) {
    for(const key of Object.keys(prefs))if(next[key]!=null)prefs[key]=next[key];
    music.setSelection(prefs.bgmTrack);
    levels();
  }
  function unlock() {
    if(!enabled||document.hidden)return;
    if(!prefs.sfxMuted)water.unlock(prefs.volume);
    music.unlock(prefs.bgmVolume);
  }
  function events(list,player) {
    if(!enabled||document.hidden||prefs.sfxMuted||!prefs.volume||!list.length)return;
    const now=performance.now();
    // No queued sounds: busy collisions should still sound like quiet drops.
    // Reserve a single cue each 180ms, favouring meaningful pickups and enemies.
    if(now-lastPlayed<180)return;
    let chosen=null,type=null;
    for(const event of list){
      const kind=cueType(event);
      if(!kind||now-lastByType[kind]<intervals[kind])continue;
      if(!chosen||priority[kind]>priority[type]||
         (kind==='enemy'&&type==='enemy'&&event.mass>chosen.mass)){
        chosen=event;type=kind;
      }
    }
    if(!chosen)return;
    const detail=type==='enemy'?{sizeRatio:Math.sqrt(chosen.mass/Math.max(1,player.mass-chosen.mass))}:{};
    if(water.play(type,prefs.volume,detail)){
      lastPlayed=now;
      lastByType[type]=now;
    }
  }
  document.addEventListener('visibilitychange',levels);
  window.addEventListener('pagehide',e=>{if(!e.persisted){water.dispose();music.dispose();}});
  return {configure,unlock,events,setEnabled(value){enabled=value;levels();}};
}
