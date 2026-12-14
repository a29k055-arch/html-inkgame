import {createFullscreen,needsHomeGuide} from '../src-v6/fullscreen.mjs';
import {createCamera,createMinimap} from '../src-v6/view.mjs';
// Deterministic pointer ownership regression. The browser/device UI pass is reported separately.
import assert from 'node:assert/strict';
import {createInput,bindSkillSlot} from '../src-v6/input.mjs';
import {defaultFullscreen,defaultPreferences,normalizePreferences,renderDensity} from '../src-v6/preferences.mjs';
import {coverSettings,updateSettings,resetPondSave} from '../src-v6/opening-save.mjs';
import {BgmAudio} from '../src-v6/bgm.mjs';
import {makeLevel} from '../src-v6/levels.mjs';
import {createWorld,stepWorld,useItem} from '../src-v6/sim.mjs';

{
  for(const userAgent of ['iPhone','Android','iPad'])assert.equal(defaultFullscreen({userAgent},false),true);
  assert.equal(defaultFullscreen({userAgent:'Macintosh',platform:'MacIntel',maxTouchPoints:5},false),true);
  for(const userAgent of ['Windows NT','Macintosh','X11'])assert.equal(defaultFullscreen({userAgent},true),false);
  assert.equal(defaultFullscreen({userAgentData:{mobile:true}},false),true);
  const defaults=defaultPreferences();
  assert.equal(defaults.bgmMuted,true);
  assert.equal(defaults.sfxMuted,false);
  const music=new BgmAudio();
  music.unlock();assert.equal(music.audio,null,'First gesture must not stream the muted BGM');
  const storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),data=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)}});
  try{
    const read=()=>normalizePreferences(coverSettings());
    assert.deepEqual(read(),defaults);
    updateSettings({bgmMuted:null,sfxMuted:'false',fullscreen:0});
    assert.deepEqual(read(),defaults);
    data.set('boku.v6.pond.progress.1','{"sound":false}');
    assert.ok(read().bgmMuted&&read().sfxMuted,'Honor old global mute');
    updateSettings({bgmMuted:false,fullscreen:!defaults.fullscreen});
    const prefs=read();
    assert.equal(prefs.bgmMuted,false);assert.equal(prefs.sfxMuted,true);
    assert.equal(prefs.fullscreen,!defaults.fullscreen);
    updateSettings({...prefs,sfxMuted:false});
    resetPondSave();
    assert.deepEqual(read(),{...prefs,sfxMuted:false},'Clearing progress must preserve audio and fullscreen choices');
  }finally{
    if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage;
  }
}

{
  const ua='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
  assert.equal(needsHomeGuide(ua,false),true);
  assert.equal(needsHomeGuide(ua,true),false);
  for(const other of ['iPad','Macintosh','Linux'])assert.equal(needsHomeGuide(ua.replaceAll('iPhone',other),false),false);
  for(const app of ['CriOS','FxiOS','EdgiOS','MicroMessenger','GSA'])assert.equal(needsHomeGuide(ua+' '+app+'/1',false),false);
  const lens=createCamera({clientWidth:390,clientHeight:844});
  const w={width:6000,height:6000,player:{x:3000,y:3000,r:2*Math.sqrt(216),mass:216},largest:500};
  const projection=()=>lens.update(w).scale*w.player.r;
  lens.reset(w);const initial=projection();
  assert.ok(Math.abs(initial*2/390-4*Math.sqrt(216)/414*Math.exp(.384))<1e-8);
  w.player.mass=432;w.player.r=2*Math.sqrt(432);
  for(let i=0;i<200;i++)lens.update(w,1/60);
  assert.ok(Math.abs(projection()/initial-1)<.001);
  w.largest=400;
  for(let i=0;i<200;i++)lens.update(w,1/60);
  assert.ok(Math.abs(projection()/initial-.90)<.001);
}

{
  assert.equal(defaultPreferences().fps,60);
  assert.equal(normalizePreferences({resolution:720}).resolution,75);
  assert.equal(normalizePreferences({resolution:1080}).resolution,100);
  assert.deepEqual([50,75,100,125].map(v=>renderDensity(v,2)),[1,1.5,2,2.5]);
  const lens=createCamera({clientWidth:390,clientHeight:844});
  const w={width:6000,height:6000,player:{x:3000,y:3000,mass:216,r:2*Math.sqrt(216)},largest:500};
  const defaultScale=lens.reset(w).scale;
  lens.configure('auto',true,125);
  for(let i=0;i<60;i++)lens.update(w,1/60);
  assert.ok(Math.abs(lens.update(w).scale/defaultScale-.8)<.001);
  const start=lens.update(w).scale;
  w.player.mass*=2;w.player.r*=Math.sqrt(2);
  for(let i=0;i<200;i++)lens.update(w,1/60);
  assert.ok(Math.abs(lens.update(w).scale/start-1/Math.sqrt(2))<.001);
  lens.inspect(w,4500,4500);for(let i=0;i<60;i++)lens.update(w,1/60);
  const inspectScale=lens.update(w).scale;
  lens.configure('auto',true,80);for(let i=0;i<60;i++)lens.update(w,1/60);
  assert.equal(lens.update(w).scale,inspectScale);assert.equal(lens.update(w).x,4500);
  lens.follow();for(let i=0;i<60;i++)lens.update(w,1/60);
  assert.ok(lens.update(w).scale>inspectScale);
}
class Surface extends EventTarget {
  style = {};
  classList = {add(){}, remove(){}};
  setPointerCapture(){}
  getBoundingClientRect(){ return {width:128}; }
}
globalThis.window = new EventTarget();
globalThis.document = new EventTarget();
globalThis.HTMLButtonElement = Surface;
const canvas = new Surface(), actionButton = new Surface(), joystick = new Surface(), stick = new Surface();
const mapWrap=new Surface();
canvas.querySelector=selector=>selector==='#mapWrap'?mapWrap:null;
const zooms = [];
let playing = true;
const input = createInput({canvas,actionButton,joystick,stick,active:()=>playing,
  zoom:(factor,x,y)=>zooms.push({factor,x,y})});
const send = (surface,type,fields={}) => {
  const evt = Object.assign(new Event(type,{cancelable:true}),fields);
  surface.dispatchEvent(evt);
};
const finger = (id,x,y) => ({pointerType:'touch',pointerId:id,button:0,clientX:x,clientY:y});
const rest = {x:0,y:0,action:false};
input.setMode('stick');

// Secondary touch must use the skill on press without touching movement or
// producing a second activation on the compatibility click.
{
  const el=new Surface();let uses=0;bindSkillSlot(el,()=>uses++);
  send(canvas,'pointerdown',finger(1,100,200));send(canvas,'pointermove',finger(1,170,200));
  const moving=input.read();assert.ok(moving.x>.9);
  send(el,'pointerdown',finger(2,330,700));assert.equal(uses,1);
  send(el,'click',{detail:1,pointerType:'touch'});assert.equal(uses,1);
  assert.deepEqual(input.read(),moving);
  send(el,'click',{detail:0,pointerType:''});assert.equal(uses,2);
  el.disabled=true;send(el,'pointerdown',finger(2,330,700));assert.equal(uses,2);
  send(canvas,'pointerup',finger(1,170,200));assert.deepEqual(input.read(),rest);
}

for(const surface of [canvas,actionButton,mapWrap]){
  assert.equal(surface.dispatchEvent(new Event('touchstart',{cancelable:true})),false,
    'Owned press cancels native touch defaults before the long-press timer');
}
send(canvas,'pointerdown',finger(1,100,200));
send(canvas,'pointermove',finger(1,101,200));
assert.deepEqual(input.read(),rest,'A resting thumb tolerates a pixel of drift');
send(canvas,'pointermove',finger(1,116,200));
assert.ok(input.read().x>.09 && input.read().x<.12,'A quarter drag should creep');
send(canvas,'pointermove',finger(1,132,200));
assert.ok(input.read().x>.30 && input.read().x<.34,'A half drag stays below half speed');
send(canvas,'pointermove',finger(1,148,200));
assert.ok(input.read().x>.60 && input.read().x<.65);
send(canvas,'pointermove',finger(1,164,200));
assert.equal(input.read().x,1);
send(actionButton,'pointerdown',finger(2,350,500));
assert.deepEqual(input.read(),{x:1,y:0,action:true});
assert.equal(zooms.length,0);
input.blockAction();
assert.equal(input.read().action,false);
send(actionButton,'lostpointercapture',finger(2,350,500));
send(actionButton,'pointerdown',finger(3,350,500));
assert.equal(input.read().action,true);
send(actionButton,'pointerup',finger(3,350,500));
send(canvas,'pointerdown',finger(4,200,200));
assert.deepEqual(input.read(),rest);
send(canvas,'pointermove',finger(4,260,200));
assert.ok(zooms.at(-1).factor>1);
send(canvas,'pointerup',finger(4,260,200));
send(canvas,'pointermove',finger(1,180,200));
assert.deepEqual(input.read(),rest);
send(canvas,'pointerup',finger(1,180,200));
send(canvas,'pointerdown',finger(5,220,260));
send(canvas,'pointermove',finger(5,224,260));
assert.ok(input.read().x>0 && input.read().x<.25);
send(canvas,'pointercancel',finger(5,224,260));
assert.deepEqual(input.read(),rest);
send(canvas,'wheel',{deltaY:-120,deltaMode:0,clientX:130,clientY:140});
assert.ok(zooms.at(-1).factor>1);
assert.equal(zooms.at(-1).x,130);
send(window,'keydown',{code:'KeyW'});
send(window,'keydown',{code:'ShiftLeft'});
assert.deepEqual(input.read(),{x:0,y:-1,action:true,keyboard:true});
send(window,'blur');
assert.deepEqual(input.read(),rest);
// A composited canvas can lose pointer capture on the first mouse movement
// while buttons still indicates a held drag. Continue until the real release.
const mouse={pointerType:'mouse',pointerId:20,button:0,buttons:1,clientX:100,clientY:120};
send(canvas,'pointerdown',mouse);
send(canvas,'lostpointercapture',mouse);
send(window,'pointermove',{...mouse,clientX:164});
assert.equal(input.read().x,1);
send(window,'pointerup',{...mouse,buttons:0});
assert.deepEqual(input.read(),rest);
// The keyboard and arrow bindings must describe a full turn at normal speed,
// including the changing body radius and actual prey in the open pond.
for(const keys of [['KeyD','KeyS','KeyA','KeyW'],['ArrowRight','ArrowUp','ArrowLeft','ArrowDown']]){
  const pond=makeLevel('trial',343);
  // Verify the steering curve in open water. A collision with a seeded shoal
  // intentionally changes the trajectory and belongs in the physics tests.
  pond.enemies=pond.enemies.filter(e=>Math.hypot(e.x-pond.player.x,e.y-pond.player.y)>350);
  const world=createWorld(pond),p=world.player,points=[];
  send(window,'keydown',{code:keys[0]});
  // Steer in the opening water before reaching the newly populated crossing.
  for(let f=0;f<25;f++)stepWorld(world,input.read(),1/60);
  const start={x:p.x,y:p.y};
  for(let quarter=0;quarter<4;quarter++){
    send(window,'keyup',{code:keys[quarter]});
    send(window,'keydown',{code:keys[(quarter+1)%4]});
    for(let f=0;f<20;f++){
      stepWorld(world,input.read(),1/60);
      points.push({x:p.x,y:p.y});
    }
  }
  const cx=points.reduce((sum,b)=>sum+b.x,0)/points.length,cy=points.reduce((sum,b)=>sum+b.y,0)/points.length;
  const radii=points.map(b=>Math.hypot(b.x-cx,b.y-cy));
  assert.ok(Math.max(...radii)/Math.min(...radii)<1.05);
  assert.ok(Math.hypot(p.x-start.x,p.y-start.y)<1);
  send(window,'blur');
}
playing=false;
assert.equal(canvas.dispatchEvent(new Event('touchstart',{cancelable:true})),true);
send(canvas,'pointerdown',finger(5,0,0));
send(canvas,'pointermove',finger(5,100,0));
send(actionButton,'pointerdown',finger(6,20,20));
assert.deepEqual(input.read(),rest);
console.log('V6 input event regression passed (desktop axes, buttons, touch ownership, pinch, wheel, cancellation and blur).');

// The camera centre is also used by the fluid, the player ring and the minimap.
for(const [width,height,barBottom] of [[1440,900,53],[390,844,43],[844,390,53]]){
  const view={clientWidth:width,clientHeight:height,getBoundingClientRect:()=>({left:0,top:0})};
  const world={width:2500,height:1450,player:{x:520,y:710,r:20,vx:0,vy:0}};
  const camera=createCamera(view,{getBoundingClientRect:()=>({bottom:barBottom})});
  const base=camera.reset(world).scale;
  assert.ok(Math.abs(base/(Math.min(width,height)/414)-Math.exp(.384))<1e-8,'Default follows two 120-unit wheel notches closer');
  let screen=camera.introduce(world,3);
  assert.ok(screen.scale>base*3 && screen.x===world.player.x && screen.y===world.player.y);
  let prior=screen.scale;
  for(let i=0;i<181;i++){
    screen=camera.update(world,1/60);
    assert.ok(screen.scale<=prior+1e-8);prior=screen.scale;
  }
  assert.ok(Math.abs(screen.scale-base)<1e-7);
  camera.zoom(world,.001,width/2,height/2);
  screen=camera.inspect(world,0,0);
  assert.equal(screen.scale,base,'Wheel and map clicks must not teleport the camera');
  const startX=screen.x;
  for(let i=0;i<8;i++)screen=camera.update(world,1/60);
  assert.ok(screen.scale<base && screen.x!==startX);
  for(let i=0;i<30;i++)screen=camera.update(world,1/60);
  const y0=height/2-screen.y*screen.scale;
  assert.ok(y0>=barBottom+10,'Map frame crosses the mass bar');
  assert.ok(y0+world.height*screen.scale<=height-8,'Bottom of the pond clipped');
}

{
  const view={clientWidth:1200,clientHeight:800,getBoundingClientRect:()=>({left:0,top:0})};
  const world={width:4000,height:2800,player:{x:1500,y:1100,r:18,vx:0,vy:0,form:'ink'}};
  const camera=createCamera(view);
  const base=camera.reset(world).scale;
  world.player.form='dragon';
  const first=camera.update(world,1/60).scale;
  assert.ok(first<base && first>base*.99);
  for(let i=0;i<60;i++)camera.update(world,1/60);
  assert.ok(Math.abs(camera.update(world).scale/base-.74)<1e-6);
  camera.inspect(world,2800,1900);
  for(let i=0;i<30;i++)camera.update(world,1/60);
  assert.equal(camera.update(world).x,2800);
  camera.zoom(world,1.2,1180,740);
  for(let i=0;i<20;i++)camera.update(world,1/60);
  assert.equal(camera.update(world).x,world.player.x,'Zooming in from an inspected point follows the player');
  world.player.y+=100;
  assert.equal(camera.update(world).y,world.player.y);
  world.player.form='ink';
  for(let i=0;i<60;i++)camera.update(world,1/60);
  assert.ok(Math.abs(camera.update(world).scale/base-1.2)<1e-6,'Manual zoom is preserved on leaving dragon form');
}

for(const [width,height,hz] of [[1100,800,60],[390,844,30],[412,915,45],[844,390,60]]){
  const canvas={clientWidth:width,clientHeight:height,getBoundingClientRect:()=>({left:0,top:0})};
  const w={width:9000,height:12000,player:{x:4500,y:6000,r:25,mass:156,form:'ink'}};
  const lens=createCamera(canvas),base=lens.reset(w).scale;
  const settle=()=>{for(let i=0;i<hz*4;i++)lens.update(w,1/hz);return lens.update(w).scale;};
  for(const mass of [624,2496]){
    w.player.mass=mass;
    assert.ok(Math.abs(settle()*Math.sqrt(mass/156)-base)<.0001,'Growth keeps the on-screen diameter');
  }
  lens.zoom(w,1.6,width/2,height/2);
  const manual=settle();
  assert.ok(Math.abs(manual-base*.4)<.0001,'Manual inspection holds while mass is stable');
  for(const mass of [1000,250,1500]){
    w.player.mass=mass;
    assert.ok(Math.abs(settle()*Math.sqrt(mass/156)-base)<.0001,'Reacquire scale on both loss and gain');
  }
}

{
  const surface=new Surface(),p={x:0,y:0,r:25,vx:0,vy:0};
  let scrollY=0;
  const tap=createInput({canvas:surface,actionButton:new Surface(),joystick:new Surface(),stick:new Surface(),active:()=>true,
    zoom:()=>{},targetAt:(x,y)=>({x,y:y+scrollY}),getPlayer:()=>p});
  tap.setMode('tap');
  send(surface,'pointerdown',finger(70,100,0));assert.equal(tap.read().x,1);
  send(surface,'pointermove',finger(70,0,100));
  assert.equal(tap.read().y,1,'The target follows an ongoing drag before release');
  scrollY=-250;
  assert.equal(tap.read().y,-1,'While held, the point follows the camera under the finger');
  scrollY=0;
  send(surface,'pointerup',finger(70,100,0));
  assert.equal(tap.read().x,1); assert.equal(tap.read().x,1);
  scrollY=250;
  assert.equal(tap.read().y,0,'After release, camera movement cannot change the world target');
  p.x=100;assert.equal(tap.read().x,0);
  send(surface,'pointerdown',finger(71,100,100));send(surface,'pointerdown',finger(72,120,100));
  send(surface,'pointerup',finger(72,120,100));send(surface,'pointerup',finger(71,100,100));
  assert.deepEqual(tap.read(),rest,'Pinch must not set a destination');
  send(surface,'pointerdown',{...mouse,button:2,buttons:2});
  assert.deepEqual(tap.read(),rest);
  assert.equal(surface.dispatchEvent(new Event('contextmenu',{cancelable:true})),false);
  assert.equal(surface.dispatchEvent(new Event('selectstart',{cancelable:true})),false);
  send(surface,'pointerdown',finger(73,150,100));send(surface,'pointercancel',finger(73,150,100));
  assert.deepEqual(tap.read(),rest,'A cancelled gesture leaves no target');
  p.form='fish';p.x=0;scrollY=0;
  send(surface,'pointerdown',finger(74,100,0));send(surface,'pointerup',finger(74,100,0));
  assert.equal(tap.read().fishSprint,undefined,'One tap selects cruising speed');
  assert.equal(tap.read().waypointDistance,100,'Tap guidance uses painting coordinates');
  send(surface,'pointerdown',finger(75,102,0));send(surface,'pointerup',finger(75,102,0));
  assert.equal(tap.read().fishSprint,1,'A double tap dashes to the chosen point');
  p.x=102;assert.deepEqual(tap.read(),rest);
  tap.setMode('stick');send(surface,'pointerdown',finger(76,0,0));
  send(surface,'pointermove',finger(76,64,0));assert.equal(tap.read().fishSprint,undefined);
  assert.equal(tap.read().waypointDistance,undefined,'A stick is not a waypoint');
  send(surface,'pointermove',finger(76,80,0));assert.equal(tap.read().fishSprint,.5);
  send(surface,'pointermove',finger(76,96,0));assert.equal(tap.read().fishSprint,1);
  send(surface,'pointerup',finger(76,96,0));assert.deepEqual(tap.read(),rest);
  send(window,'keydown',{code:'KeyD'});send(window,'keydown',{code:'KeyD',repeat:true});
  assert.equal(tap.read().fishSprint,undefined,'OS key repeat cannot trigger a dash');
  assert.equal(tap.read().waypointDistance,undefined,'Keyboard turns are free strokes');
  send(window,'keyup',{code:'KeyD'});send(window,'keydown',{code:'KeyD'});
  assert.equal(tap.read().fishSprint,1);
  send(window,'keyup',{code:'KeyD'});assert.equal(tap.read().fishSprint,undefined);
}

{
  const prefs=defaultPreferences();
  assert.equal(prefs.movement,'hybrid');
  assert.equal(prefs.showHybridStick,false);
  assert.equal(prefs.showStick,true);
  assert.equal(normalizePreferences({movement:'tap'}).movement,'tap');
  assert.equal(normalizePreferences({movement:'stick',showStick:false}).showStick,false);
  assert.equal(normalizePreferences({movement:'hybrid',showHybridStick:true}).showHybridStick,true);
  const surface=new Surface(),disc=new Surface(),w=createWorld({tutorial:true,spawnItems:false,
    width:2400,height:1800,player:{x:550,y:810,mass:216},speed:132});
  const hybrid=createInput({canvas:surface,actionButton:new Surface(),joystick:disc,stick:new Surface(),
    active:()=>true,zoom:()=>{},targetAt:(x,y)=>({x,y}),getPlayer:()=>w.player});
  const press=(type,id,x=1030,y=810)=>send(surface,type,finger(id,x,y));
  const swim=frames=>{for(let i=0;i<frames;i++)stepWorld(w,hybrid.read(),1/60);};
  press('pointerdown',80);
  assert.equal(hybrid.read().x,1,'Start toward the target without waiting for the gesture threshold');
  press('pointerup',80);
  assert.equal(hybrid.read().x,1,'Short tap persists after release');
  press('pointerdown',81);press('pointerup',81);
  assert.equal(hybrid.read().tapSprint,true,'Ink form can double tap to dash');
  swim(24);assert.ok(w.player.vx>165);
  press('pointerdown',82);swim(20);
  assert.ok(disc.hidden&&w.player.vx>90,'Stationary hold steers toward the press with an invisible stick');
  press('pointermove',82,1030,900);swim(24);
  assert.ok(w.player.vy>90&&Math.abs(w.player.vx)<1);
  press('pointerup',82,1030,900);swim(1);
  assert.equal(Math.hypot(w.player.vx,w.player.vy),0,'Release brakes in a single tick');
  hybrid.setMode('hybrid',true);
  press('pointerdown',83);swim(20);assert.equal(disc.hidden,false);
  press('pointercancel',83);swim(1);assert.equal(disc.hidden,true);
  assert.equal(Math.hypot(w.player.vx,w.player.vy),0);
  press('pointerdown',84);press('pointerup',84);
  const blocked=Array.from({length:30},()=>hybrid.read());
  assert.equal(blocked.filter(i=>i.brake).length,1,'A motionless released target cancels once');
  assert.deepEqual(blocked.at(-1),rest);
  w.player.vx=600;w.player.vy=0;
  press('pointerdown',88,w.player.x+8,w.player.y);press('pointerup',88,w.player.x+8,w.player.y);
  swim(1);assert.equal(w.player.vx,0,'A swift dash cannot overshoot and orbit a nearby waypoint');
  press('pointerdown',85);
  for(let i=0;i<60;i++)assert.ok(hybrid.read().x>0,'Contact must not cancel an actively held stroke');
  press('pointerdown',86,900,800);press('pointerup',86,900,800);press('pointerup',85);
  swim(1);assert.deepEqual(hybrid.read(),rest,'A pinch cannot issue a tap');
  hybrid.setMode('stick',false);press('pointerdown',87);press('pointermove',87,1094,810);
  assert.ok(disc.hidden&&hybrid.read().x===1,'The dedicated stick can also be hidden');
  press('pointerup',87,1094,810);
}

{
  const surface=new Surface(),disc=new Surface();
  const w=createWorld({tutorial:true,width:2400,height:1800,player:{x:550,y:810,mass:216}});
  const controls=createInput({canvas:surface,actionButton:new Surface(),joystick:disc,stick:new Surface(),
    active:()=>true,zoom:()=>{},targetAt:(x,y)=>({x,y}),getPlayer:()=>w.player});
  const press=(type,id)=>send(surface,type,finger(id,1550,810));
  const swim=n=>{for(let i=0;i<n;i++)stepWorld(w,controls.read());};
  press('pointerdown',91);press('pointerup',91);press('pointerdown',92);
  assert.equal(controls.read().tapSprint,undefined,'A second press must not dash until it qualifies as a tap');
  swim(20);assert.ok(w.player.vx>0);
  send(window,'blur');swim(1);
  assert.equal(w.player.vx,0,'Losing focus while steering brakes immediately');
  send(surface,'pointerdown',{...mouse,clientX:940,clientY:810});swim(22);
  send(surface,'pointermove',{...mouse,clientX:-5,clientY:810});swim(1);
  assert.equal(w.player.vx,0,'A captured drag leaving the viewport cannot keep swimming');
  for(const form of ['ink','shrimp','turtle','dragon','fish']){
    controls.reset();w.player.form=form;w.player.formTime=10;w.player.x=550;w.player.vx=0;
    press('pointerdown',93);press('pointerup',93);swim(30);
    const cruise=w.player.vx;
    press('pointerdown',94);press('pointerup',94);swim(30);
    assert.ok(w.player.vx>cruise*1.35,form+' accelerates on two taps');
  }
}

// Close taps behind a transformed player used to send its centre around the
// target in a wide orbit. Check the whole route, not just its end position.
{
  const surface=new Surface();let w;
  const controls=createInput({canvas:surface,actionButton:new Surface(),joystick:new Surface(),stick:new Surface(),
    active:()=>true,zoom:()=>{},targetAt:(x,y)=>({x,y}),getPlayer:()=>w.player});
  for(const mode of ['tap','hybrid'])for(const [type,mass,d] of [['fish',216,30],['dragon',10000,80]]){
    w=createWorld({tutorial:true,width:4000,height:4000,player:{x:2000,y:2000,mass,angle:0}});
    const p=w.player;p.inventory.push({type});assert.ok(useItem(w,0));
    controls.reset();controls.setMode(mode);
    for(const event of ['pointerdown','pointerup'])send(surface,event,finger(99,p.x-d,p.y));
    let travelled=0;
    for(let i=0;i<180;i++){
      const {x,y}=p;stepWorld(w,controls.read());
      travelled+=Math.hypot(p.x-x,p.y-y);
    }
    assert.ok(Math.hypot(p.x-(2000-d),p.y-2000)<2,type+' reaches a close waypoint');
    assert.ok(travelled<d*1.6,type+' should not orbit a nearby point');
    assert.deepEqual(controls.read(),rest);
  }
}

for(const mode of ['tap','hybrid']){
  const surface=new Surface(),w=createWorld({tutorial:true,width:7000,height:4200,
    player:{x:1000,y:2100,mass:40000},enemies:[{x:2100,y:2100,mass:100000,type:'spike'}]});
  const controls=createInput({canvas:surface,actionButton:new Surface(),joystick:new Surface(),stick:new Surface(),
    active:()=>true,zoom:()=>{},targetAt:(x,y)=>({x,y}),getPlayer:()=>w.player});
  controls.setMode(mode);
  const press=type=>send(surface,type,finger(97,3500,2100));
  press('pointerdown');press('pointerup');
  let stopped=false;
  for(let i=0;i<120;i++){
    const intent=controls.read();stepWorld(w,intent);
    if(intent.brake){stopped=true;break;}
  }
  assert.ok(w.enemies[0].x>2100,'The larger rival gives way without opening the route');
  assert.ok(stopped&&w.player.vx===0,mode+' cancels even though the blocker moves a little');
  assert.deepEqual(controls.read(),rest);
  press('pointerdown');
  for(let i=0;i<35;i++){
    const intent=controls.read();assert.ok(intent.x>0&&!intent.brake,'Held steering stays in control');
    stepWorld(w,intent);
  }
  press('pointerup');
}

{
  // Drive the normal fixed-step pond with a held stroke and a released target.
  const surface=new Surface();
  const w=createWorld({tutorial:true,spawnItems:false,width:2400,height:1800,
    player:{x:550,y:810,mass:216},speed:132});
  const tap=createInput({canvas:surface,actionButton:new Surface(),joystick:new Surface(),stick:new Surface(),
    active:()=>true,zoom:()=>{},targetAt:(x,y)=>({x,y}),getPlayer:()=>w.player});
  tap.setMode('tap');
  const swim=frames=>{for(let i=0;i<frames;i++)stepWorld(w,tap.read(),1/60);};
  send(surface,'pointerdown',{...mouse,clientX:1030,clientY:810});swim(35);
  assert.ok(w.player.x>575&&w.player.y===810);
  send(surface,'pointermove',{...mouse,clientX:600,clientY:1200});swim(35);
  assert.ok(w.player.vy>80&&w.player.vx<15);
  send(surface,'pointerup',{...mouse,buttons:0,clientX:620,clientY:1100});swim(420);
  assert.ok(Math.hypot(w.player.x-620,w.player.y-1100)<4,'World target reached after release');
  assert.ok(Math.hypot(w.player.vx,w.player.vy)<.2);
}

{
  const canvas={clientWidth:1100,clientHeight:800,getBoundingClientRect:()=>({left:0,top:0})};
  const w={width:4000,height:6000,player:{x:2000,y:3000,r:25,mass:156,form:'ink'}};
  const camera=createCamera(canvas);
  camera.configure('staged',false);const base=camera.reset(w).scale;
  w.player.mass=900;
  for(let i=0;i<180;i++)camera.update(w,1/60);
  assert.equal(camera.update(w).scale,base);
  camera.zoom(w,.5,550,400);assert.equal(camera.update(w).scale,base);
  w.player.mass=10000;
  for(let i=0;i<90;i++)camera.update(w,1/60);
  const staged=camera.update(w).scale;
  assert.ok(staged>base*.30&&staged<base*.65);
  camera.configure('auto',true);
  for(let i=0;i<180;i++)camera.update(w,1/60);
  assert.ok(Math.abs(camera.update(w).scale/base-Math.sqrt(156/10000))<.001);
  w.player.mass=250000;
  for(let i=0;i<600;i++)camera.update(w,1/60);
  const fullMap=(800-12-9)/w.height;
  assert.ok(Math.abs(camera.update(w).scale-1.12*fullMap)<.0001);
}

{
  let enters=0,exits=0;
  const doc={fullscreenElement:null,documentElement:{requestFullscreen(options){assert.equal(options.navigationUI,'hide');enters++;doc.fullscreenElement=this;return Promise.resolve();}},exitFullscreen(){exits++;doc.fullscreenElement=null;return Promise.resolve();}};
  const fullscreen=createFullscreen(doc);
  fullscreen.enter(false);assert.equal(enters,0);
  fullscreen.enter(true);await Promise.resolve();await Promise.resolve();
  assert.ok(fullscreen.active());
  fullscreen.leave();assert.equal(exits,1);assert.ok(!fullscreen.active());
  const unsupported=createFullscreen({documentElement:{}});unsupported.enter(true);unsupported.leave();assert.equal(unsupported.active(),false);
}

{
  const surface=new Surface(), positions=[];
  const context=new Proxy({}, {get:(obj,key)=>obj[key]??(()=>{})});
  const map={parentElement:surface,clientWidth:120,clientHeight:120,
    getContext:()=>context,getBoundingClientRect:()=>({left:0,top:0})};
  const terrainContext=new Proxy({}, {get:(obj,key)=>obj[key]??(()=>{})});
  document.createElement=()=>({getContext:()=>terrainContext});
  let follows=0;
  const draw=createMinimap(map,(x,y)=>positions.push([x,y]),()=>{follows++;});
  draw({width:1000,height:1000,time:0,leaves:[],enemies:[],player:{x:500,y:500}},
    {scale:1,x:500,y:500},{clientWidth:450,clientHeight:450});
  function gesture(type,id,x,y,motion=0){
    const event={pointerType:type,pointerId:id,button:0,clientX:x,clientY:y};
    send(surface,'pointerdown',event);
    if(motion)send(surface,'pointermove',{...event,clientX:x+motion});
    send(surface,'pointerup',{...event,clientX:x+motion});
  }
  for(const type of ['touch','mouse']){
    const start=follows;
    gesture(type,1,30,40);
    assert.equal(follows,start);
    assert.ok(positions.at(-1)[0]<500&&positions.at(-1)[1]<500);
    gesture(type,2,31,40);
    assert.equal(follows,start+1,'A double tap/click resumes following the player');
    gesture(type,3,30,40,50);
    assert.ok(positions.at(-1)[0]>500,'Dragging inspects the far side of the map');
    gesture(type,4,80,40);
    assert.equal(follows,start+1,'A drag cannot become the first tap of a double tap');
  }
  // The trial painting on a narrow phone used to lose its viewport outline
  // after subtracting 1px from a roughly 0.94px-wide projection.
  map.clientWidth=map.clientHeight=54;
  const widths=[];
  context.strokeRect=(_x,_y,width)=>widths.push(width);
  const pond={width:8800,height:13574,time:0,leaves:[],enemies:[],player:{x:2112,y:6244,mass:216,r:2*Math.sqrt(216)}};
  const view={clientWidth:390,clientHeight:844,getBoundingClientRect:()=>({left:0,top:0})};
  const lens=createCamera(view);
  draw(pond,lens.reset(pond),view);
  lens.zoom(pond,1.35,195,422);
  draw(pond,lens.update(pond,.3),view);
  assert.ok(widths[0]>0&&widths[0]<1&&widths[1]>0);
  assert.ok(Math.abs(widths[0]/widths[1]-1.35)<1e-6);
  // A small flake can arrive between a pinch and a press on the map.
  lens.zoom(pond,1.1,195,422);
  lens.update(pond,.07);
  pond.player.mass+=1;
  lens.inspect(pond,7000,6500);
  for(let i=0;i<60;i++)lens.update(pond,1/60);
  assert.equal(lens.update(pond).x,7000,'Growing while inspecting must not snap the view back');
  lens.follow();
  for(let i=0;i<90;i++)lens.update(pond,1/60);
  assert.equal(lens.update(pond).x,pond.player.x);
}
