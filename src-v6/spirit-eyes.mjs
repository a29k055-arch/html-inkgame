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
  const cx=hero.x+radius*hero.lookX*.29;
  const cy=hero.y+radius*(hero.lookY*.24-.08);
  c.save();
  for(const side of [-1,1]){
    const x=cx+side*radius*(.205-.025*Math.abs(hero.lookX));
    const y=cy+side*radius*.025*hero.lookX;
    const width=radius*.099*(1+side*hero.lookX*.1),height=radius*.182*open;
    c.drawImage(glow(),x-width*2.8,y-height*2.25,width*5.6,height*4.5);
    c.beginPath();c.ellipse(x,y,width,height,hero.lookX*.07,0,Math.PI*2);
    c.fillStyle='#fbf9e8';c.fill();
  }
  c.restore();
}
