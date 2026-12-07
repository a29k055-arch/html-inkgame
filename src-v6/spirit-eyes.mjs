// The pair of warm paper-white ovals is taken from the face in the title mark.
// The paper is viewed from overhead. Project the face onto the ink sphere.
const between=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const blinkTimes=[2.9,7.75,8.08,13.6,19.45];
let eyeLight;

// Normal displacement and tangential bulge are in units of the physical
// radius. Keep the same transform for the ink field, the outline and the eyes.
// Never move the simulation centre or the material left behind on the paper.
function pressure(distance,r) {
  const t=between((1.18-distance/r)/.18,0,1);
  return t*t*(3-2*t);
}
function easePressure(value,target,dt){
  return value+(target-value)*(-Math.expm1(-dt*(Math.abs(target)>Math.abs(value)?22:10)));
}
export function updateBankSqueeze(hero,world,dt){
  const {r,x,y}=hero,{width,height}=world;
  if(hero.form||hero.dead||!(r>0)){hero.squeeze=null;return;}
  const weight=between(r/84,.36,1);
  const tx=(pressure(width-x,r)-pressure(x,r))*weight;
  const ty=(pressure(height-y,r)-pressure(y,r))*weight;
  if(!tx&&!ty&&!hero.squeeze)return;
  const s=hero.squeeze??={x:0,y:0,scale:[1,1],shift:[0,0]};
  s.x=easePressure(s.x,tx,dt);
  s.y=easePressure(s.y,ty,dt);
  const ax=Math.abs(s.x),ay=Math.abs(s.y);
  if(!tx&&!ty&&ax+ay<.0005){hero.squeeze=null;return;}
  s.scale[0]=1-.17*ax+.14*ay;
  s.scale[1]=1-.17*ay+.14*ax;
  // A single pressed edge stays tangent. In a corner the player already
  // reaches into both banks, so allow the ink to spread into that junction.
  s.shift[0]=.17*s.x*(1-.84*ay);
  s.shift[1]=-.17*s.y*(1-.84*ax); // WebGL has upward-positive y.
  s.clearanceX=(Math.min(x,width-x)/r-Math.abs(s.shift[0]))/s.scale[0];
  s.clearanceY=(Math.min(y,height-y)/r-Math.abs(s.shift[1]))/s.scale[1];
}
export function applyBankSqueeze(c,hero){
  const {x,y,r,squeeze:s}=hero;
  c.translate(x+r*s.shift[0],y-r*s.shift[1]);
  c.scale(s.scale[0],s.scale[1]);
  c.translate(-x,-y);
}

// Keep both lit eye ovals inside the painting even on the first frame of a
// fast diagonal impact, before the wet body has had time to settle.
export function eyeReach(hero){
  const s=hero.squeeze;
  const reach=.78*Math.sin(hero.facePitch);
  if(!s)return reach;
  const x=Math.abs(Math.cos(hero.faceBearing)),y=Math.abs(Math.sin(hero.faceBearing));
  const height=.182*Math.cos(hero.facePitch);
  const safeX=(s.clearanceX-.315*y-.03)/Math.max(.001,x)-height;
  const safeY=(s.clearanceY-.315*x-.03)/Math.max(.001,y)-height;
  return Math.max(0,Math.min(reach*(1-.26*Math.max(Math.abs(s.x)*x,Math.abs(s.y)*y)),safeX,safeY));
}

function glow(){
  if(eyeLight)return eyeLight;
  eyeLight=document.createElement('canvas');
  eyeLight.width=eyeLight.height=48;
  const brush=eyeLight.getContext('2d');
  const falloff=brush.createRadialGradient(24,24,0,24,24,24);
  falloff.addColorStop(0,'rgba(244,250,216,.63)');
  falloff.addColorStop(.34,'rgba(203,233,203,.24)');
  falloff.addColorStop(1,'rgba(187,227,205,0)');
  brush.fillStyle=falloff;brush.fillRect(0,0,48,48);
  return eyeLight;
}

function updateGaze(hero,time){
  const dt=between(time-(hero.gazeTime??time),0,.15);
  const speed=Math.hypot(hero.vx,hero.vy);
  const swim=between((speed-2)/18,0,1);
  const pitch=swim*swim*(3-2*swim)*1.22;
  hero.facePitch=(hero.facePitch??0)+(pitch-(hero.facePitch??0))*(-Math.expm1(-dt*(swim>.25?9:3.8)));
  // Centre the face before rolling the eyes upright to look at the viewer.
  const bearing=speed>2?Math.atan2(hero.vy,hero.vx):Math.PI/2;
  const heading=hero.faceBearing??(speed>2?bearing:Math.PI/2);
  const error=Math.atan2(Math.sin(bearing-heading),Math.cos(bearing-heading));
  hero.faceBearing=heading+error*(-Math.expm1(-dt*(speed>2?11:3)));
  hero.gazeTime=time;
}

export function drawSpiritEyes(c,hero,time){
  updateGaze(hero,time);
  const phase=time%22.6;
  let open=1;
  for(const start of blinkTimes){
    const u=(phase-start)/.21;
    if(u>=0&&u<1)open=1-.94*Math.sin(Math.PI*u)**2;
  }
  const radius=hero.r;
  const cosPitch=Math.cos(hero.facePitch);
  const forward=radius*eyeReach(hero);
  const height=radius*.182*cosPitch*open,width=radius*.105;
  c.save();
  c.translate(hero.x,hero.y);
  c.rotate(hero.faceBearing-Math.PI/2);
  for(const side of [-1,1]){
    const x=side*radius*.21;
    c.drawImage(glow(),x-width*2.8,forward-height*2.25,width*5.6,height*4.5);
    c.beginPath();c.ellipse(x,forward,width,height,0,0,Math.PI*2);
    c.fillStyle='#fbf9e8';c.fill();
  }
  c.restore();
}
