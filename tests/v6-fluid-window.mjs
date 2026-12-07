import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync,createReadStream} from 'node:fs';
import {mkdtemp,readFile,stat,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import http from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';

const root=path.resolve(process.argv[2]||'.');
const chrome=[process.env.CHROME_BIN,'/usr/bin/google-chrome','/usr/bin/chromium',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f=>f&&existsSync(f));
if(!chrome)throw Error('Chromium required');
const srv=http.createServer(async(req,res)=>{try{
  if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><meta charset=utf-8><body></body>');return;}
  const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);
  if(!file.startsWith(root+path.sep)||!(await stat(file)).isFile())throw Error('missing');
  res.writeHead(200,{'content-type':'text/javascript'});createReadStream(file).pipe(res);
}catch{res.writeHead(404);res.end();}});
await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
const port=srv.address().port,profile=await mkdtemp(path.join(tmpdir(),'boku-v6-fluid-'));
const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--no-first-run',
  // CI runners may have no physical GPU; the edge regression tests WebGL2
  // math, not driver speed. Explicitly allow Chromium's software backend.
  ...(process.platform==='linux'?['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']:[]),
  '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket;
try{
  let debuggerPort;
  for(let tries=0;tries<600;tries++){try{debuggerPort=Number((await readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);break;}catch{await delay(100);}}
  const endpoint='http://127.0.0.1:'+debuggerPort;
  const target=await (await fetch(endpoint+'/json/new?about:blank',{method:'PUT'})).json();
  socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  const pending=new Map();let seq=0;
  socket.onmessage=e=>{const r=JSON.parse(e.data);if(r.id){const cb=pending.get(r.id);pending.delete(r.id);r.error?cb?.reject(Error(r.error.message)):cb?.resolve(r.result);}};
  const rpc=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  await rpc('Emulation.setDeviceMetricsOverride',{width:740,height:480,deviceScaleFactor:1,mobile:false});
  await rpc('Page.navigate',{url:'http://127.0.0.1:'+port+'/'});
  await delay(450);
  const result=await rpc('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
    const {createRevealRenderer}=await import('/src-v5/reveal/renderer.js');
    const {CometTrail}=await import('/src-v5/reveal/trail.js');
    const {installPondDisplay}=await import('/src-v6/fluid-window.mjs');
    const {createPondInk}=await import('/src-v6/pond-ink.mjs');
    const c=document.createElement('canvas');document.body.append(c);
    const p={x:1000,y:1000,r:35,vx:120,vy:0,effects:{},form:null};
    const world={player:p,speed:120,width:5000,height:5000,time:0};
    const native=createRevealRenderer(c,'performance',{world,ground:{},npcPainter:{},TrailClass:CometTrail,collisionOutline:{enabled:false}});
    if(native.fallback)throw Error('Native GPU renderer unavailable');
    const f=native.fluid,g=f.gl;
    function fillDensity(){g.bindFramebuffer(g.FRAMEBUFFER,f.d.read.f);g.clearColor(0,0,2,0);g.clear(g.COLOR_BUFFER_BIT);g.bindFramebuffer(g.FRAMEBUFFER,null);}
    function sample(x,y){let pixel=new Uint8Array(4);g.readPixels(x,y,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);return pixel[3];}
    fillDensity();f.draw();
    const original={edge:sample(0,Math.floor(f.canvas.height/2)),center:sample(Math.floor(f.canvas.width/2),Math.floor(f.canvas.height/2))};
    installPondDisplay(f,false);
    f.solidCore={point:[.5,.5],radius:.07};
    f.draw();
    const edge=[sample(0,100),sample(f.canvas.width-1,100),sample(100,0),sample(100,f.canvas.height-1)];
    const center=sample(Math.floor(f.canvas.width/2),Math.floor(f.canvas.height/2));
    // Reprojection of saturated old dye must taper, not produce a second hard
    // rectangle inside the new viewport; sample the shifted old right edge.
    fillDensity();f.reproject(1,[.3,0]);f.draw();
    const shifted=[.62,.65,.68,.7,.73].map(x=>sample(Math.floor(f.canvas.width*x),Math.floor(f.canvas.height/2)));
    const gpuErrors=g.getError(); native.npcs=null;native.dispose();
    const standard=createRevealRenderer(c,'performance',{world,ground:{},npcPainter:{},TrailClass:CometTrail,collisionOutline:{enabled:false}});
    if(standard.fallback)throw Error('Standard GPU renderer unavailable');
    const sf=standard.fluid,sg=sf.gl;
    installPondDisplay(sf,true);sf.clear();
    sf.solidCore={point:[.5,.5],radius:.07};sf.draw();
    const readStandard=(x,y)=>{const pixel=new Uint8Array(4);sg.readPixels(x,y,1,1,sg.RGBA,sg.UNSIGNED_BYTE,pixel);return Array.from(pixel);};
    const midX=Math.floor(sf.canvas.width/2),midY=Math.floor(sf.canvas.height/2);
    const inkCore=readStandard(midX,midY),outsideCore=readStandard(midX,midY+Math.ceil(sf.canvas.height*.1));
      // The free flank expands slightly without translating the drop centre.
    const flankX=midX+Math.round(sf.canvas.height*.07*.76);
    const normalFlank=readStandard(flankX,midY)[3];
      sf.bankSqueeze={bulge:1.065,shift:[0,0]};sf.draw();
    const squeezedFlank=readStandard(flankX,midY)[3];
    sf.bankSqueeze=null;
    sf.livingForm='fish';sf.draw();const fishCore=readStandard(midX,midY);
    standard.npcs=null;standard.dispose();
    const ink=createPondInk(c,world,{}, {},'performance');
    ink.updateView({x:1000,y:1000,scale:.25});
    let updates=0;const r=ink.renderer,step=r.step.bind(r);r.step=(...args)=>{updates++;return step(...args);};
    for(let i=0;i<20;i++){world.time+=(1/60);p.x+=p.vx/60;ink.step(1/60,p);}
    const nativeErrors=r.fluid.gl?.getError();r.npcs=null;r.dispose();
    return {original,edge,center,shifted,gpuErrors,nativeErrors,updates,inkCore,outsideCore,fishCore,normalFlank,squeezedFlank};
  })()`});
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  const out=result.result.value;console.log(JSON.stringify(out,null,2));
  assert.ok(out.original.edge>50,'baseline material is saturated at the old edge');
  assert.ok(out.edge.every(a=>a<=2),'every real solver edge is transparent');
  assert.ok(out.center>100,'core is not diluted into invisibility');
  assert.ok(out.inkCore[3]>=240&&out.inkCore[0]<35,'Standard ink body is dark and nearly opaque on a fresh field');
    assert.ok(out.normalFlank>75&&out.squeezedFlank>=out.normalFlank,'GPU pigment expands away from a pressed bank without a centre offset');
  assert.ok(out.outsideCore[3]<=2&&out.fishCore[3]<=2,'Body pigment stays inside the ink drop and clears for animal forms');
  assert.ok(out.shifted[0]>out.shifted[2]&&out.shifted.at(-1)<3,'old window reprojection must fade');
  assert.equal(out.gpuErrors,0);
  assert.equal(out.nativeErrors,0);
  assert.equal(out.updates,20,'far zoom must update the living visible material on each rendered frame');
  if(process.env.INK_WAKE_QA_IMAGE){
    const capture=await rpc('Runtime.evaluate',{awaitPromise:true,returnByValue:true,expression:`(async()=>{
      const {createPondInk}=await import('/src-v6/pond-ink.mjs');
      const canvas=document.createElement('canvas');canvas.style.cssText='display:block;width:100vw;height:100vh';document.body.replaceChildren(canvas);
      document.body.style.cssText='margin:0;background:#e7dfcc;overflow:hidden';
      const p={x:2400,y:2300,r:35,vx:-150,vy:-85,effects:{},form:null,emitting:false};
      const w={player:p,speed:180,width:5000,height:5000,time:0};
      const ink=createPondInk(canvas,w,{}, {},'high');
      if(ink.renderer.fallback)throw Error('High-quality renderer unavailable');
      const intervals=[],r=ink.renderer;
      let last=0;
      for(let i=0;i<144;i++){
        const now=await new Promise(requestAnimationFrame);if(last&&i>20)intervals.push(now-last);last=now;
        w.time+=1/60;p.x+=p.vx/60;p.y+=p.vy/60;
        ink.updateView({x:p.x+125,y:p.y+80,scale:1.2});ink.step(1/60,p);
        const c=r.ctx,cam=r.camera;c.save();c.fillStyle='#e7dfcc';c.fillRect(0,0,r.viewW,r.viewH);
        c.translate(-cam.x*cam.scale,-cam.y*cam.scale);c.scale(cam.scale,cam.scale);r.drawWorldInk(c);
        c.beginPath();c.arc(p.x,p.y,p.r,0,Math.PI*2);c.strokeStyle='#bfa46e';c.lineWidth=1/cam.scale;c.stroke();c.restore();
      }
      intervals.sort((a,b)=>a-b);window.__qaInk=ink;
      return {high:true,frames:intervals.length,p50:intervals[Math.floor(intervals.length*.5)],p95:intervals[Math.floor(intervals.length*.95)],glError:r.fluid.gl.getError()};
    })()`});
    if(capture.exceptionDetails)throw Error(capture.exceptionDetails.exception?.description||capture.exceptionDetails.text);
    console.log(JSON.stringify(capture.result.value,null,2));
    const shot=await rpc('Page.captureScreenshot',{format:'png'});
    await writeFile(process.env.INK_WAKE_QA_IMAGE,Buffer.from(shot.data,'base64'));
  }
}finally{
  socket?.close();proc.kill();
  await delay(500);await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  srv.close();
}
