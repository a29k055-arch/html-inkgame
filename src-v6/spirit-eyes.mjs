// The pair of warm paper-white ovals is taken from the face in the title mark.
// Keep the eye axes upright while the pair looks into the direction of travel.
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

export function drawSpiritEyes(c,hero,time){
  const dt=between(time-(hero.gazeTime??time),0,.15);
  const speed=Math.hypot(hero.vx,hero.vy);
  const blend=1-Math.exp(-dt*(speed>4?7:2));
  const lookX=speed>4?hero.vx/speed:.12*Math.sin(time*.91);
  const lookY=speed>4?hero.vy/speed:.06*Math.cos(time*.73);
  hero.lookX=(hero.lookX??0)+(lookX-(hero.lookX??0))*blend;
  hero.lookY=(hero.lookY??0)+(lookY-(hero.lookY??0))*blend;
  hero.gazeTime=time;
  const phase=time%22.6;
  let open=1;
  for(const start of blinkTimes){
    const u=(phase-start)/.21;
    if(u>=0&&u<1)open=1-.94*Math.sin(Math.PI*u)**2;
  }
  const radius=hero.r;
  // Project each eye from the curved surface. At full side view the far
  // eye crosses the silhouette, while looking up or down keeps both visible.
  const yaw=hero.lookX*1.36;
  const pitch=hero.lookY*.70-.09;
  const sinPitch=Math.sin(pitch),cosPitch=Math.cos(pitch);
  const alpha=c.globalAlpha;
  c.save();
  for(const side of [-1,1]){
    const longitude=yaw+side*.285;
    const facing=Math.cos(longitude);
    if(facing<=0)continue;
    const x=hero.x+radius*.76*Math.sin(longitude);
    const y=hero.y+radius*.76*sinPitch*facing;
    const width=radius*.105*facing;
    const height=radius*.182*cosPitch*open;
    c.globalAlpha=alpha*between(facing/.23,0,1);
    c.drawImage(glow(),x-width*2.8,y-height*2.25,width*5.6,height*4.5);
    c.beginPath();c.ellipse(x,y,width,height,hero.lookX*.07,0,Math.PI*2);
    c.fillStyle='#fbf9e8';c.fill();
  }
  c.restore();
}
