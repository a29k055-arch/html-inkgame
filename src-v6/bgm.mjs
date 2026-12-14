import {audioDefaults} from './preferences.mjs';
const recordings = [
  {id:'liushui', titles:{zh:'流水 · 古琴',ja:'流水・古琴',en:'Liu Shui (Flowing Water) — guqin'}, author:'Charlie Huang'},
  {id:'kongzi', titles:{zh:'孔子读易 · 古琴',ja:'孔子読易・古琴',en:'Kongzi Duyi — guqin'}, author:'Charlie Huang'},
  {id:'jiukuang', titles:{zh:'酒狂 · 古琴',ja:'酒狂・古琴',en:'Jiu Kuang — guqin'}, author:'Charlie Huang'},
  {id:'wuxia2', titles:{zh:'Wuxia2 · 古筝与琵琶',ja:'Wuxia2・古筝と琵琶',en:'Wuxia2 — guzheng & pipa'}, author:'PeriTune'}
];

export const BGM_TRACKS = Object.freeze(recordings.map(track=>Object.freeze({
  ...track, label:track.titles.zh,
  src:new URL('./art/audio/'+track.id+'.mp3',import.meta.url).href
})));

const clampVolume = value => Math.max(0,Math.min(1,Number(value)||0));

// Use the full recordings directly: the browser streams only the chosen track.
// A single media element avoids a synth loop and loading/decoding the entire playlist.
export class BgmAudio {
  constructor(){
    this.audio=null;this.volume=audioDefaults.bgmVolume;this.muted=audioDefaults.bgmMuted;this.unlocked=false;
    this.selection='shuffle';this.currentId=null;this.context=null;this.gain=null;
  }
  choose(){
    if(this.selection==='none')return null;
    if(this.selection!=='shuffle')return BGM_TRACKS.find(track=>track.id===this.selection);
    const pool=BGM_TRACKS.filter(track=>track.id!==this.currentId);
    return pool[Math.floor(Math.random()*pool.length)]||BGM_TRACKS[0];
  }
  prepare(){
    if(this.audio)return;
    const audio=this.audio=new Audio();
    audio.preload='none';
    audio.addEventListener('ended',()=>{
      if(this.selection!=='shuffle')return;
      this.loadTrack(this.choose());
      this.sync();
    });
    // Mobile Safari ignores element volume; use a lightweight gain stage when
    // Web Audio is available. The media source still streams through the element.
    const Context=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(Context){
      try{
        this.context=new Context();
        const input=this.context.createMediaElementSource(audio);
        this.gain=this.context.createGain();
        input.connect(this.gain);this.gain.connect(this.context.destination);
      }catch{
        this.context?.close().catch(()=>{});
        this.context=null;this.gain=null;
      }
    }
    this.applyVolume();
  }
  applyVolume(){
    if(!this.audio)return;
    if(this.gain&&this.context){
      this.gain.gain.setTargetAtTime(this.volume,this.context.currentTime,.035);
    }else this.audio.volume=this.volume;
  }
  loadTrack(track){
    const audio=this.audio;
    if(!audio||!track)return;
    audio.pause();
    this.currentId=track.id;
    audio.src=track.src;
    audio.loop=this.selection!=='shuffle';
  }
  sync(){
    if(!this.audio&&(!this.unlocked||this.muted||!this.volume||this.selection==='none'))return;
    if(!this.unlocked||this.muted||!this.volume||this.selection==='none'){
      this.audio?.pause();
      return;
    }
    this.prepare();
    if(!this.currentId)this.loadTrack(this.choose());
    this.applyVolume();
    if(this.context?.state==='suspended')this.context.resume().catch(()=>{});
    if(this.audio.paused)this.audio.play()?.catch(()=>{});
  }
  unlock(volume=this.volume){
    this.volume=clampVolume(volume);
    this.unlocked=true;
    this.sync();
  }
  setVolume(value){this.volume=clampVolume(value);this.sync();}
  setMuted(value){this.muted=!!value;this.sync();}
  setSelection(id){
    const next=(id==='none'||id==='shuffle'||BGM_TRACKS.some(track=>track.id===id))?id:'shuffle';
    if(next===this.selection)return;
    this.selection=next;
    if(this.audio){
      this.audio.pause();
      this.currentId=null;
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.sync();
  }
  dispose(){
    if(this.audio){
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.context?.close().catch(()=>{});
    this.audio=null;this.context=null;this.gain=null;this.unlocked=false;this.currentId=null;
  }
}
