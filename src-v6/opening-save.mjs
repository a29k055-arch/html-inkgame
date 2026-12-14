// The V5 album presents the paintings completed in the V6 campaign.
import {POND_ARTWORKS} from './artworks.mjs';
const progressKey='boku.v6.pond.progress.1',settingsKey='boku.v6.cover.settings.1';
export const galleryIDs=POND_ARTWORKS.map(a=>a.galleryId);
function read(key){
 try{
   const data=JSON.parse(localStorage.getItem(key)||'{}');
   if(data&&typeof data==='object'&&!Array.isArray(data))return data;
 }catch{}
 return {};
}
export function coverSettings(){
 const prefs=read(settingsKey);
 if(!prefs.migratedMute && read(progressKey).sound===false){
   for(const key of ['bgmMuted','sfxMuted'])if(typeof prefs[key]!=='boolean')prefs[key]=true;
   prefs.migratedMute=true;updateSettings(prefs);
 }
 return prefs;
}
export function updateSettings(settings){try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch{}}
export function stageOpen(progress,index){return progress.paintingAccess!=='sequential'||index===0||(Array.isArray(progress.levels)&&progress.levels.includes(index-1));}
export function getSave(){
 const progress=read(progressKey),completed=Array.isArray(progress.levels)?progress.levels:[];
 const trialPaintings=Array.isArray(progress.trialPaintings)?progress.trialPaintings:(progress.trial===true?[5]:[]);
 const revealArtworks=Object.fromEntries(galleryIDs.map((id,i)=>{
   const earned=completed.includes(i)||trialPaintings.includes(POND_ARTWORKS[i].id);
   return [id,{completed:earned,playable:stageOpen(progress,i),bestProgress:earned?1:0}];
 }));
 return {settings:{...coverSettings(),language:progress.lang||coverSettings().language||'zh'},progress:{revealArtworks}};
}
export function unlockedArtworks(){return new Set(Object.entries(getSave().progress.revealArtworks).filter(([,art])=>art.completed).map(([id])=>id));}
export function fragmentIds(){return [];}
export function restoreArtwork(){return false;}

export function resetPondSave(){
 // Preserve every user preference including language and sound-mute migration.
 try{
   const progress=read(progressKey), retained={paintingAccess:'sequential'};
   for(const key of ['lang','sound'])if(Object.prototype.hasOwnProperty.call(progress,key))retained[key]=progress[key];
   localStorage.setItem(progressKey,JSON.stringify(retained));
 }catch{}
}
