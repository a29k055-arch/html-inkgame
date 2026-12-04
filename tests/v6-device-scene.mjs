// Runs inside a Chrome tab against the actual packaged modules. Frame intervals
// include browser scheduling and rasterisation; CPU time only covers JS submission.
export async function prepareDeviceScene(quality,rendererPrefix='') {
  const [{createRenderer},{makeLevel},{createWorld,stepWorld,useItem}]=await Promise.all([
    import(new URL(rendererPrefix+'src-v6/render.mjs',document.baseURI)),
    import(new URL('src-v6/levels.mjs',document.baseURI)),
    import(new URL('src-v6/sim.mjs',document.baseURI))
  ]);
  const renderer=createRenderer(document.querySelector('canvas'));
  renderer.setDisplay({quality,resolution:1080});
  await renderer.prepare();
  window.measureDeviceScene=async scene=>{
    const cfg=makeLevel('trial',1);
    const overview=scene==='giants';
    if(overview) {
      cfg.player={x:cfg.width/2,y:cfg.height/2,mass:250000};
      cfg.enemies=[[.22,.24,72000],[.8,.23,135000],[.23,.76,250000],[.78,.75,470000]]
        .map(([u,v,mass],i)=>({x:cfg.width*u,y:cfg.height*v,mass,type:i%2?'hole':'spike'}));
    }
    const world=createWorld(cfg);
    if(scene==='dragon'){
      world.player.inventory.push({type:'dragon',rigId:'dragon_04',id:'qa-dragon'});
      useItem(world,0);
    }
    const scale=overview?Math.min(innerWidth/world.width,innerHeight/world.height)*1.12:1.45;
    const camera={x:world.player.x,y:world.player.y,scale};
    const art={artwork:new URL('src-v6/art/paintings/1.webp',document.baseURI).href};
    const intervals=[],submission=[],simulation=[];
    let heading=world.player.angle,turnRadians=0;
    let previous;
    for(let i=0;i<96;i++){
      const now=await new Promise(requestAnimationFrame);
      const tick=performance.now();
      stepWorld(world,{x:Math.cos(i*.035),y:Math.sin(i*.035)},1/60);
      const afterSimulation=performance.now();
      const delta=world.player.angle-heading;
      turnRadians+=Math.abs(Math.atan2(Math.sin(delta),Math.cos(delta)));
      heading=world.player.angle;
      camera.x=world.player.x;camera.y=world.player.y;
      renderer.render(world,camera,art);
      if(i>=24){intervals.push(now-previous);submission.push(performance.now()-tick);simulation.push(afterSimulation-tick);}
      previous=now;
    }
    const quantiles=values=>{
      values.sort((a,b)=>a-b);
      return [.5,.95].map(q=>Number(values[Math.ceil(q*values.length)-1].toFixed(1)));
    };
    return {scene,form:world.player.form,enemies:world.enemies.length,frameMs:quantiles(intervals),
      submissionMs:quantiles(submission),simulationMs:quantiles(simulation),samples:intervals.length,
      over50ms:intervals.filter(ms=>ms>50).length,turnRadians:Number(turnRadians.toFixed(3)),
      pigmentMarks:window.bokuMetrics.pigmentMarks,inkBudget:window.bokuMetrics.inkBudget,
      endPosition:[world.player.x,world.player.y].map(v=>Number(v.toFixed(2))),backend:window.bokuMetrics.backend};
  };
}
