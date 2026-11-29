const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createInput({canvas, actionButton, joystick, stick, active, zoom, targetAt, getPlayer}) {
  const pointers = new Map();
  const keys = new Set();
  const directions = {ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0],
    KeyW:[0,-1],KeyS:[0,1],KeyA:[-1,0],KeyD:[1,0]};
  let origin = null, axisX = 0, axisY = 0, actionPointer = null;
  let keyboard=false, mode='stick', destination=null, aimPointer=null;
  let pinchDistance = 0, pinching = false, actionBlocked = false;
  const held = () => actionPointer !== null || keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space');
  function hideStick() {
    origin = null;
    axisX = axisY = 0;
    joystick.hidden = true;
    joystick.classList.remove('active');
    stick.style.transform = '';
  }
  function reset() {
    keyboard=false;destination=aimPointer=null;
    pointers.clear();
    keys.clear();
    actionPointer = null;
    pinchDistance = 0;
    pinching = actionBlocked = false;
    hideStick();
  }
  function centerAndDistance() {
    const [a,b] = [...pointers.values()];
    return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, d:Math.hypot(a.x-b.x,a.y-b.y)};
  }
  const field=canvas.closest?.('#field')||canvas;
  for(const type of ['contextmenu','selectstart','dragstart']){
    field.addEventListener(type,event=>event.preventDefault());
  }
  function destinationAt(point){
    return targetAt?.(point.x,point.y)||null;
  }
  canvas.addEventListener('pointerdown', e => {
    if (!active() || e.button !== 0) return;
    e.preventDefault();
    keyboard=false;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (pointers.size === 1 && mode==='tap'){
      aimPointer=e.pointerId;
      destination=destinationAt(pointers.get(aimPointer));
    }else if (pointers.size === 1) {
      origin = {id:e.pointerId, x:e.clientX, y:e.clientY};
      joystick.style.left = e.clientX+'px'; joystick.style.top = e.clientY+'px';
      joystick.hidden = false;
      joystick.classList.add('active');
      origin.reach=Math.max(35,joystick.getBoundingClientRect().width/2 || 64);
    } else {
      hideStick(); aimPointer=destination=null;pinching = true;
      pinchDistance = centerAndDistance().d;
    }
  });
  function moveWorld(e) {
    if (!pointers.has(e.pointerId) || !active()) return;
    // A mouse released outside the window may re-enter without a pointerup.
    if(e.pointerType==='mouse' && (e.buttons&1)===0){releaseWorld(e);return;}
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (pinching) {
      if (pointers.size === 2) {
        const {x,y,d} = centerAndDistance();
        if (pinchDistance > 4 && d > 4) zoom(clamp(d/pinchDistance, .75, 1.35),x,y);
        pinchDistance = d;
      }
      return;
    }
    if (origin?.id !== e.pointerId) return;
    const dx=e.clientX-origin.x, dy=e.clientY-origin.y, distance=Math.hypot(dx,dy);
    const reach=origin.reach;
    const travel=clamp((distance-1.5)/(reach-1.5),0,1);
    // A light drag meters speed; the outer part of the disc is a full stroke.
    const throttle=travel*(.23+.77*travel**.85);
    const nx=distance?dx/distance:0,ny=distance?dy/distance:0;
    axisX=nx*throttle;axisY=ny*throttle;
    const knobTravel=travel*(reach-17);
    stick.style.transform='translate(-50%,-50%) translate('+nx*knobTravel+'px,'+ny*knobTravel+'px)';
  }
  canvas.addEventListener('pointermove',moveWorld);
  function releaseWorld(e) {
    const point=pointers.get(e.pointerId);
    if(!point)return;
    // A right-button release during a left drag cannot complete that drag.
    if(e.type==='pointerup'&&e.button!==0)return;
    pointers.delete(e.pointerId);
    if (origin?.id===e.pointerId) hideStick();
    if(aimPointer===e.pointerId){
      destination=e.type==='pointerup'&&active()?destinationAt({x:e.clientX,y:e.clientY}):null;
      aimPointer=null;
    }
    if (pointers.size===0) {pinching=false; pinchDistance=0;}
    else if (pinching && pointers.size===2) pinchDistance=centerAndDistance().d;
  }
  for (const event of ['pointerup','pointercancel']) canvas.addEventListener(event,releaseWorld);
  canvas.addEventListener('lostpointercapture',e=>{
    // Chromium can revoke native capture while the primary mouse button is
    // still pressed. The drag continues to belong to its original water point.
    if(e.pointerType==='mouse' && (e.buttons&1))return;
    releaseWorld(e);
  });
  window.addEventListener('pointermove',e=>{
    if(e.pointerType==='mouse' && e.target!==canvas)moveWorld(e);
  });
  window.addEventListener('pointerup',releaseWorld);
  window.addEventListener('pointercancel',releaseWorld);
  canvas.addEventListener('wheel',e=>{
    if (!active()) return;
    e.preventDefault();
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1);
    zoom(Math.exp(-clamp(delta,-360,360)*.0016),e.clientX,e.clientY);
  },{passive:false});
  actionButton.addEventListener('pointerdown',e=>{
    if (!active() || actionPointer!==null || e.button!==0) return;
    e.preventDefault(); actionButton.setPointerCapture(e.pointerId); actionPointer=e.pointerId;
  });
  function releaseAction(e) {
    if (actionPointer===e.pointerId) actionPointer=null;
    if (!held()) actionBlocked=false;
  }
  for (const event of ['pointerup','pointercancel','lostpointercapture']) actionButton.addEventListener(event,releaseAction);
  window.addEventListener('keydown',e=>{
    if (!active() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code==='Space' && e.target instanceof HTMLButtonElement && e.target!==actionButton) return;
    if (directions[e.code] || ['ShiftLeft','ShiftRight','Space'].includes(e.code)) {
      if(directions[e.code]){keyboard=true;aimPointer=destination=null;}
      e.preventDefault(); keys.add(e.code);
    }
  });
  window.addEventListener('keyup',e=>{keys.delete(e.code);if(!held())actionBlocked=false;});
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset();});
  hideStick();
  return {reset,setMode(next){if(mode!==next){reset();mode=next;}},blockAction(){actionBlocked=held();},read(){
    let x=axisX,y=axisY;
    const p=getPlayer?.();
    // Keeping the pointer down steers continuously even while the camera
    // follows the player under a stationary fingertip. Release pins the aim
    // to the final point on the painting.
    if(aimPointer!==null)destination=destinationAt(pointers.get(aimPointer));
    if(mode==='tap'&&destination&&p){
      const dx=destination.x-p.x,dy=destination.y-p.y,d=Math.hypot(dx,dy);
      // Ease thrust before arrival to let existing water drag stop the body.
      if(d<=1.5)destination=null;
      else {
        const throttle=Math.min(1,d/Math.max(48,Math.min(105,p.r*1.2)));
        x=dx/d*throttle;y=dy/d*throttle;
      }
    }
    for(const key of keys) if(directions[key]){x+=directions[key][0];y+=directions[key][1];}
    const scale=Math.max(1,Math.hypot(x,y));
    const intent={x:x/scale,y:y/scale,action:held()&&!actionBlocked};
    if(keyboard)intent.keyboard=true;
    return intent;
  }};
}
