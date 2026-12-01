// The pair of warm paper-white ovals is taken from the face in the title mark.
// The paper is viewed from overhead. Project the face onto the ink sphere.
const between=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const blinkTimes=[2.9,7.75,8.08,13.6,19.45];
let eyeLight;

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
  const sinPitch=Math.sin(hero.facePitch),cosPitch=Math.cos(hero.facePitch);
  const forward=radius*.78*sinPitch;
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
