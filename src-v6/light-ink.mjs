import {getRigIcon} from './rig-icons.mjs';
const sprites=new Map();
const TAU=Math.PI*2;
export function simpleAnimals(art,quality){
  function image(id){
    if(!sprites.has(id)){const im=new Image();im.decoding='async';im.src=getRigIcon(id);sprites.set(id,im);}
    return sprites.get(id);
  }
  function animal(c,e,species,id){
    const im=image(id);if(!im.complete||!im.naturalWidth)return;
    const length=e.r*(species==='dragon'?9:species==='shrimp'?3.3:3.1);
    const h=length*im.naturalHeight/im.naturalWidth;
    c.save();c.globalAlpha*=e.opacity??e.formOpacity??1;c.translate(e.x,e.y);
    const angle=Math.atan2(e.aim.y,e.aim.x);
    c.rotate(angle+Math.sin((this?.pond?.time||0)*4)*.035);
    if(species==='shrimp'&&Math.cos(angle)<0)c.scale(1,-1);
    c.drawImage(im,-length*.8,-h/2,length,h);c.restore();
  }
  return {metrics:{mode:'sprite'},pond:null,camera:null,
    visualPadding(e){return e.type?e.r*1.39:e.r*10;},
    update(dt,arena,camera){this.camera=camera;},
    draw(c,e){if(e.type)return art.draw(c,e,this.pond.time,this.camera.scale,e.mass<this.pond.player.mass,quality.aura);
      if(e.morphGhost)return;animal.call(this,c,e,e.species,e.rigId);},
    drawPlayer(c,e){if(e.form)animal.call(this,c,e,e.form.species,e.form.rigId);}
  };
}
export function lightInk(canvas,world,ground,settings){
  const c=canvas.getContext('2d'),trail=[];
  const renderer={ctx:c,ground,fallback:true,light:true,fluid:{},camera:{x:0,y:0,scale:1},
    resize(){this.viewW=canvas.clientWidth||innerWidth;this.viewH=canvas.clientHeight||innerHeight;
      const d=Math.min(devicePixelRatio||1,settings.dpr);canvas.width=Math.round(this.viewW*d);canvas.height=Math.round(this.viewH*d);c.setTransform(d,0,0,d,0,0);},
    visible(e,r){const cam=this.camera;return e.x+r>=cam.x&&e.x-r<=cam.x+this.viewW/cam.scale&&e.y+r>=cam.y&&e.y-r<=cam.y+this.viewH/cam.scale;},
    beginWorldClip(){const cam=this.camera;c.save();c.beginPath();c.rect(-cam.x*cam.scale,-cam.y*cam.scale,world.width*cam.scale,world.height*cam.scale);c.clip();},
    endWorldClip(){c.restore();},dispose(){},
    trail:{presetKey:'light',draw(ctx){if(!settings.trail)return;
      for(const q of trail){const life=Math.max(0,1-(world.time-q.t)/.55);ctx.fillStyle='rgba(26,33,29,'+life*.13+')';ctx.beginPath();ctx.arc(q.x,q.y,q.r*(.4+.35*life),0,TAU);ctx.fill();}}},
    drawWorldInk(ctx){const p=world.player;if(p.form!=='ink')return;ctx.beginPath();
      if(settings.aura){const g=ctx.createRadialGradient(p.x,p.y,p.r*.75,p.x,p.y,p.r*1.08);g.addColorStop(0,'#191e1a');g.addColorStop(.72,'#222a24');g.addColorStop(1,'rgba(34,42,36,0)');ctx.fillStyle=g;}
      else ctx.fillStyle='#202722';
      ctx.arc(p.x,p.y,p.r*(settings.aura?1.08:1),0,TAU);ctx.fill();}
  };
  renderer.resize();
  return {renderer,updateView(view){const cam=renderer.camera;Object.assign(cam,{x:view.x-renderer.viewW/(2*view.scale),y:view.y-renderer.viewH/(2*view.scale),scale:view.scale});return true;},
    step(dt,hero){if(!settings.trail)return;while(trail.length&&world.time-trail[0].t>.55)trail.shift();
      const q=trail.at(-1);if(!q||Math.hypot(hero.x-q.x,hero.y-q.y)>Math.max(3,hero.r*.2)){trail.push({x:hero.x,y:hero.y,r:hero.r,t:world.time});if(trail.length>24)trail.shift();}}
  };
}
