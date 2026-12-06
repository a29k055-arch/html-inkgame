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
