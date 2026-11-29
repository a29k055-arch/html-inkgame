// The V5 album presents the paintings completed in the V6 campaign.
const progressKey='boku.v6.pond.progress.1',settingsKey='boku.v6.cover.settings.1';
export const galleryIDs=['ink-06','ink-01','ink-07','ink-08','ink-12','ink-13','ink-11'];
function read(key){try{return JSON.parse(localStorage.getItem(key)||'{}')||{};}catch{return {};}}
export function coverSettings(){
 const prefs=read(settingsKey);
 if(!prefs.migratedMute && read(progressKey).sound===false){
   Object.assign(prefs,{bgmMuted:true,sfxMuted:true,migratedMute:true});updateSettings(prefs);
 }
 return prefs;
}
export function updateSettings(settings){try{localStorage.setItem(settingsKey,JSON.stringify(settings));}catch{}}
export function getSave(){
 const progress=read(progressKey),completed=Array.isArray(progress.levels)?progress.levels:[];
 const revealArtworks=Object.fromEntries(galleryIDs.map((id,i)=>{
   const earned=id==='ink-11'?progress.trial===true:completed.includes(i);
   return [id,{completed:earned,bestProgress:earned?1:0}];
 }));
 return {settings:{...coverSettings(),language:progress.lang||coverSettings().language||'zh'},progress:{revealArtworks}};
}
export function unlockedArtworks(){return new Set(galleryIDs.filter(id=>getSave().progress.revealArtworks[id].completed));}
export function fragmentIds(){return [];}
export function restoreArtwork(){return false;}

export function resetPondSave(){
 // Preserve every user preference including language and sound-mute migration.
 try{
   const progress=read(progressKey), retained={};
   for(const key of ['lang','sound'])if(Object.prototype.hasOwnProperty.call(progress,key))retained[key]=progress[key];
   localStorage.setItem(progressKey,JSON.stringify(retained));
 }catch{}
}
