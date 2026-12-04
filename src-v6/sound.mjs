import { WaterPickupAudio, waterDrop } from '../src-v5/reveal/pickup-audio.js';
import { BgmAudio } from './bgm.mjs';

const intervals={food:240,enemy:210,item:300,drop:360,damage:850,win:1500};
const priority={food:0,enemy:3,item:2,drop:1,damage:4,win:5};
const cueType=event=>{
  if(event.type==='eat')return event.target==='drop'?'food':'enemy';
  if(event.type==='pickup'||event.type==='form')return 'item';
  if(event.type==='flower')return 'drop';
  if(event.type==='damage'||event.type==='win')return event.type;
  return null;
};

export function createInkSound() {
  const water = new WaterPickupAudio(), music = new BgmAudio();
  let prefs = {volume:.3,bgmVolume:.28,bgmTrack:'shuffle',bgmMuted:false,sfxMuted:false};
  let enabled = true;
  let lastPlayed=-Infinity;
  const lastByType=Object.fromEntries(Object.keys(intervals).map(type=>[type,-Infinity]));
  function accent(type){
    const c=water.context;
    if(c?.state!=='running'||!water.output)return false;
    const now=c.currentTime;
    if(type==='win'){
      for(const [i,pitch] of [.58,.73,.87].entries())
        waterDrop(c,water.output.input,{time:now+i*.115,pitch,level:.15,dur:.3});
    }else{
      // Falling, hollow knock stands apart from the rising pickup droplets.
      const tone=c.createOscillator(),gain=c.createGain();
      tone.type='triangle';
      tone.frequency.setValueAtTime(340,now);
      tone.frequency.exponentialRampToValueAtTime(118,now+.18);
      gain.gain.setValueAtTime(.0001,now);
      gain.gain.exponentialRampToValueAtTime(.25,now+.009);
      gain.gain.exponentialRampToValueAtTime(.0001,now+.21);
      tone.connect(gain);gain.connect(water.output.input);
      tone.onended=()=>{tone.disconnect();gain.disconnect();};
      tone.start(now);tone.stop(now+.22);
    }
    return true;
  }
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
    let chosen=null,type=null;
    for(const event of list){
      const kind=cueType(event);
      if(!kind||now-lastByType[kind]<intervals[kind])continue;
      if(priority[kind]<priority.damage&&now-lastPlayed<180)continue;
      if(!chosen||priority[kind]>priority[type]||
         (kind==='enemy'&&type==='enemy'&&event.mass>chosen.mass)){
        chosen=event;type=kind;
      }
    }
    if(!chosen)return;
    const detail=type==='enemy'?{sizeRatio:Math.sqrt(chosen.mass/Math.max(1,player.mass-chosen.mass))}:{};
    if(type==='damage'||type==='win'?accent(type):water.play(type,prefs.volume,detail)){
      lastPlayed=now;
      lastByType[type]=now;
    }
  }
  document.addEventListener('visibilitychange',levels);
  window.addEventListener('pagehide',e=>{if(!e.persisted){water.dispose();music.dispose();}});
  return {configure,unlock,events,setEnabled(value){enabled=value;levels();}};
}
