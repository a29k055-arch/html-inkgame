// Packaged-site smoke against a real Chrome. Run with Node 22+ and CHROME_BIN if needed.
import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createReadStream, existsSync} from 'node:fs';
import {mkdtemp,mkdir,readFile,stat,rm,writeFile} from 'node:fs/promises';
import http from 'node:http';
import {rivalMass} from '../src-v6/levels-scale.mjs';
import {LEVELS,makeLevel} from '../src-v6/levels.mjs';
import {prepareDeviceScene} from './v6-device-scene.mjs';
const slatCount=LEVELS.length+2;
import {tmpdir} from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';

const rootFlag=process.argv.indexOf('--site-root');
const root=path.resolve(rootFlag<0?'dist-pages':process.argv[rootFlag+1]);
const sourceMode=process.argv.includes('--source');
const touchOnly=process.argv.includes('--touch-only');
const chrome=[process.env.CHROME_BIN,'/usr/bin/google-chrome','/usr/bin/chromium',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find(f=>f && existsSync(f));
if(!chrome) throw new Error('Install a Chromium browser or set CHROME_BIN.');
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json',
  png:'image/png',jpg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',woff2:'font/woff2',
  wav:'audio/wav',ogg:'audio/ogg',mp3:'audio/mpeg',webm:'video/webm',mp4:'video/mp4'};
const prefix='/html-inkgame/';
const renderBaseline='b70d844d1bf564f65a872eb0a51b6f5872df2736',historicalModules=new Map();
const srv=http.createServer(async (req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(!url.pathname.startsWith(prefix)) throw new Error('wrong deployment root');
    if(url.pathname.startsWith(prefix+'__render_baseline__/')){
      const asset=url.pathname.slice((prefix+'__render_baseline__/').length);
      if(/^src-v6\/[A-Za-z0-9_/-]+\.mjs$/.test(asset)){
        if(!historicalModules.has(asset))historicalModules.set(asset,
          execFileSync('git',['show',renderBaseline+':'+asset],{maxBuffer:4*1024*1024}));
        res.writeHead(200,{'content-type':'text/javascript'});
        res.end(historicalModules.get(asset));return;
      }
      url.pathname=prefix+asset;
    }
    if(url.pathname===prefix+'__qa__/device.html'){
      res.writeHead(200,{'content-type':'text/html'});
      res.end('<meta name="viewport" content="width=device-width, initial-scale=1"><base href="../"><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas>');return;
    }
    // Keep the victory fixture entirely on this ephemeral test server. The
    // production entry, physics tick, reveal, UI, storage and next level run normally.
    if(url.pathname===prefix+'__qa__/finish.html') {
      const html=await readFile(path.join(root,'v6.html'),'utf8');
      const map=JSON.stringify({imports:{'./src-v6/levels.mjs':'./__qa__/levels.mjs','./src-v6/sim.mjs':'./__qa__/sim.mjs'}});
      res.writeHead(200,{'content-type':'text/html'});
      res.end(html.replace('<head>','<head><base href="../"><script type="importmap">'+map+'</script>'));return;
    }
    if(url.pathname===prefix+'__qa__/sim.mjs') {
      res.writeHead(200,{'content-type':'text/javascript'});
      res.end(`export * from '../src-v6/sim.mjs?original';
        import {createWorld as create} from '../src-v6/sim.mjs?original';
        export function createWorld(cfg){
          const world=create(cfg);
          if(cfg.finalRivalFixture)world.painting.fill(.78);
          return world;
        }`);return;
    }
    if(url.pathname===prefix+'__qa__/levels.mjs') {
      res.writeHead(200,{'content-type':'text/javascript'});
      res.end(`export * from '../src-v6/levels.mjs?original';
        import {makeLevel as make} from '../src-v6/levels.mjs?original';
        export function makeLevel(id,seed) {
          const cfg=make(id,seed);
          if(id==='level-1' || id==='trial') {
            Object.assign(cfg,{width:220,height:170,finalRivalFixture:true,foodSpacing:0,spawnItems:false,leaves:[],items:[],drops:[]});
            Object.assign(cfg.player,{x:110,y:85,mass:900});
            cfg.enemies=[{type:'hole',mass:625,x:120,y:85,major:true}];
          }
          return cfg;
        }`);return;
    }
    if(sourceMode && url.pathname===prefix+'v6/'){
      const html=await readFile(path.join(root,'v6.html'),'utf8');
      res.writeHead(200,{'content-type':'text/html'});
      res.end(html.replace('<head>','<head><base href="../">'));return;
    }
    let file=path.resolve(root,decodeURIComponent(url.pathname.slice(prefix.length)));
    if(file!==root && !file.startsWith(root+path.sep)) throw new Error('outside site');
    if((await stat(file)).isDirectory()) file=path.join(file,'index.html');
    const info=await stat(file);
    res.writeHead(200,{'content-type':types[path.extname(file).slice(1)]||'application/octet-stream',
      'content-length':info.size});
    createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch{res.writeHead(404);res.end();}
});
await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+srv.address().port+prefix;
async function until(fn,description,timeout=12000) {
  const end=Date.now()+timeout;
  let last;
  while(Date.now()<end){
    try { const value=await fn(); if(value) return value; } catch(err) {
      if(err.fatal)throw err;
      last=err;
    }
    await delay(90);
  }
  throw new Error('Timed out: '+description+(last?' ('+last.message+')':''));
}
let chromeVersion;
async function withBrowser(task) {
  const profile=await mkdtemp(path.join(tmpdir(),'boku-v6-qa-'));
  const proc=spawn(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
    '--disable-sync','--no-first-run','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=localhost;127.0.0.1',
    '--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
    {stdio:['ignore','ignore','pipe'],windowsHide:true});
  let startupLog='';
  proc.stderr.setEncoding('utf8').on('data',chunk=>{startupLog=(startupLog+chunk).slice(-2400);});
  let chromeError=null,browserSocketUrl;
  proc.on('error',error=>{chromeError=error;});
  try {
    const port=await until(async()=>{
      if(chromeError || (proc.exitCode!==null && proc.exitCode!==0) || proc.signalCode) throw Object.assign(new Error('Chrome exited: '+(chromeError?.message??proc.exitCode??proc.signalCode)+' '+startupLog),{fatal:true});
      const active=await readFile(path.join(profile,'DevToolsActivePort'),'utf8');
      return Number(active.split('\n')[0]);
    },'Chrome startup',60000).catch(error=>{throw new Error(error.message+' '+startupLog);});
    const endpoint='http://127.0.0.1:'+port;
    const version=await (await fetch(endpoint+'/json/version',{signal:AbortSignal.timeout(15000)})).json();
    chromeVersion??=version.Browser;
    browserSocketUrl=version.webSocketDebuggerUrl;
    return await task(endpoint);
  } finally {
    // Windows can start a separate browser and return 0 from its launcher.
    // Close the browser for this unique test profile before removing its files.
    if(browserSocketUrl)await new Promise(resolve=>{
      const ws=new WebSocket(browserSocketUrl);
      const timer=setTimeout(()=>{ws.close();resolve();},2000);
      ws.onopen=()=>ws.send(JSON.stringify({id:1,method:'Browser.close'}));
      ws.onclose=ws.onerror=()=>{clearTimeout(timer);resolve();};
    });
    proc.kill();
    await until(()=>proc.exitCode!==null || proc.signalCode!==null || chromeError,'Chrome exit',3500).catch(()=>{});
    await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
  }
}
async function session(endpoint) {
  const target=await (await fetch(endpoint+'/json/new?about:blank',{method:'PUT',signal:AbortSignal.timeout(15000)})).json();
  const socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Timed out opening Chrome debugger socket')),15000);
    socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});
    socket.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('Chrome debugger socket failed to open'));},{once:true});
    socket.addEventListener('close',()=>{clearTimeout(timer);reject(new Error('Chrome debugger socket closed'));},{once:true});
  });
  const pending=new Map(), problems=[], loaded=new Set();
  let seq=0;
  function disconnected(){
    for(const {timer,reject,method} of pending.values()){
      clearTimeout(timer);
      reject(Object.assign(new Error('Chrome disconnected during '+method),{fatal:true}));
    }
    pending.clear();
  }
  socket.addEventListener('close',disconnected);
  socket.addEventListener('error',disconnected);
  socket.addEventListener('message',msg=>{
    const r=JSON.parse(msg.data);
    if(r.id){
      const cb=pending.get(r.id);
      if(cb){ clearTimeout(cb.timer); pending.delete(r.id); if(r.error) cb.reject(new Error(r.error.message)); else cb.resolve(r.result); }
    }else if(r.method==='Runtime.exceptionThrown'){
      problems.push(r.params.exceptionDetails.exception?.description||r.params.exceptionDetails.text);
    }else if(r.method==='Network.responseReceived'){
      const {url,status}=r.params.response;
      if(status>=200 && status<400)loaded.add(new URL(url).pathname);
      if(status>=400 && !url.endsWith('/favicon.ico')) problems.push(status+' '+url);
    }
  });
  function rpc(method,params={},timeout=30000){
    const id=++seq;
    return new Promise((resolve,reject)=>{
      if(socket.readyState!==WebSocket.OPEN){
        reject(Object.assign(new Error('Chrome disconnected before '+method),{fatal:true}));return;
      }
      const timer=setTimeout(()=>{
        pending.delete(id);
        reject(Object.assign(new Error('Chrome did not answer '+method+' within '+timeout+'ms'),{fatal:true}));
      },timeout);
      pending.set(id,{resolve,reject,timer,method});
      try{socket.send(JSON.stringify({id,method,params}));}
      catch(error){clearTimeout(timer);pending.delete(id);reject(Object.assign(error,{fatal:true}));}
    });
  }
  async function js(expression,timeout){
    const r=await rpc('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeout);
    if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  }
  const q=selector=>'document.querySelector('+JSON.stringify(selector)+')';
  let touchScreen=false;
  async function click(selector,insideOpening=false){
    const point=await until(()=>js(`(()=>{
      const frame=${insideOpening} && document.querySelector('#v6-opening');
      const doc=frame?frame.contentDocument:document;
      const el=doc?.querySelector(${JSON.stringify(selector)});
      if(!el || el.disabled || el.closest('[inert]') || !el.getClientRects().length)return null;
      el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      const r=el.getBoundingClientRect(), x=r.x+r.width/2,y=r.y+r.height/2;
      if(!el.contains(doc.elementFromPoint(x,y)))return null;
      const offset=frame && frame.getBoundingClientRect();
      const position={x:x+(offset?.x||0),y:y+(offset?.y||0)};
      if(frame && document.elementFromPoint(position.x,position.y)!==frame)return null;
      return position;
    })()`),'interactive '+selector,45000);
    if(touchScreen){
      await rpc('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{...point,id:1}]});
      await rpc('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{
      await rpc('Input.dispatchMouseEvent',{type:'mousePressed',...point,button:'left',clickCount:1});
      await rpc('Input.dispatchMouseEvent',{type:'mouseReleased',...point,button:'left',clickCount:1});
    }
  }
  await Promise.all(['Runtime.enable','Network.enable','Page.enable'].map(method=>rpc(method)));
  await rpc('Page.bringToFront');
  // withBrowser gives each device its own fresh profile and empty origin storage.
  return {rpc,js,q,click,problems,loaded,setTouch(value){touchScreen=value;},async close(){
    socket.close();
  }};
}
// Record the visible loading interface while the real V5 artwork and pond resources stream.
// A fast cached load must not make the test sample only the final, hidden panel.
async function watchLoading(rpc) {
  await rpc('Page.addScriptToEvaluateOnNewDocument',{source:`(()=>{
    // Network prefetch alone is insufficient. Observe the paintings being
    // sent to Canvas while the pond is visible; remove the hook immediately.
    window.__pondPainted={};
    const proto=CanvasRenderingContext2D.prototype, original=proto.drawImage;
    proto.drawImage=function(source,...args){
      const result=original.call(this,source,...args);
      const imageSource=source?.currentSrc || source?.dataset?.inkPainting;
      const url=imageSource && new URL(imageSource,document.baseURI).pathname;
      if(!url || !document.querySelector('#field')?.getClientRects().length)return result;
      if(url.endsWith('/urchin-breath.webp')||url.endsWith('/urchin-ink.webp'))window.__pondPainted.spike=true;
      if(url.endsWith('/vortex-ink.webp'))window.__pondPainted.hole=true;
      if(window.__pondPainted.spike && window.__pondPainted.hole)proto.drawImage=original;
      return result;
    };
  })()`});
}
async function enterCatalogue(s,{capture,checkLoad=false}={}) {
  const {js,click}=s;
  const frame='document.querySelector("#v6-opening")';
  const doc=frame+'?.contentDocument';
  const fromCover=selector=>doc+'?.querySelector('+JSON.stringify(selector)+')';
  await until(()=>js('Boolean('+fromCover('#grindBtn')+')'),'original cover DOM',55000);
  const blocked=await js('Boolean(document.querySelector("#pond-app")?.inert || document.querySelector("#library")?.hidden)');
  assert.equal(blocked,true,'Gallery must be unavailable before PLAY.');
  if(checkLoad){
    assert.equal(await js(doc+'.querySelectorAll("#homeScroll .scroll-panel").length'),0);
    assert.equal(await js('getComputedStyle('+fromCover('.loading-panel')+').opacity'),'1','The real progress panel is visible during the whole load.');
    await js(`(()=>{
      const d=${doc},arr=window.__acceptanceLoad=[];
      const rollSamples=window.__acceptanceRoll=[];
      const sample=()=>{
        if(d.querySelector('#loading')?.hidden)return;
        const amount=d.querySelector('#loadingResources')?.textContent||'';
        const name=d.querySelector('#loadingCurrent')?.textContent?.trim()||'';
        const progress=Number(d.querySelector('#bamboo-load')?.getAttribute('aria-valuenow')||0);
        const roll=d.querySelector('#bamboo-load.bamboo-loading-canvas');
        if(roll && !rollSamples.some(s=>s.bucket===Math.floor(progress/10))){
          const box=roll.getBoundingClientRect(),caption=d.querySelector('.loading-caption').getBoundingClientRect(),detail=d.querySelector('#loadingCurrent').getBoundingClientRect();
          const pixels=roll.getContext('2d').getImageData(0,0,roll.width,1).data;
          rollSamples.push({bucket:Math.floor(progress/10),captionGap:box.top-caption.bottom,detailGap:detail.top-box.bottom,inkAtTop:pixels.some((v,i)=>i%4===3&&v>8)});
        }
        const last=arr.at(-1);
        if(!last||last.amount!==amount||last.name!==name||last.progress!==progress)arr.push({amount,name,progress});
      };
      new MutationObserver(sample).observe(d,{subtree:true,childList:true,characterData:true,attributes:true});sample();
    })()`);
  }
  if(checkLoad && capture){
    await until(()=>js(`Number(${fromCover('#bamboo-load')}?.getAttribute('aria-valuenow'))>=8`),'bamboo progress started',55000);
    if(await js(`Number(${fromCover('#bamboo-load')}.getAttribute('aria-valuenow'))<74`))await capture('loading-early');
    await until(()=>js(`Number(${fromCover('#bamboo-load')}?.getAttribute('aria-valuenow'))>=86 && ${fromCover('#loadingResources')}?.textContent.includes('MB')`),'visible bamboo loader and MB counts',55000);
    if(await js('Boolean('+fromCover('#loading')+' && !'+fromCover('#loading')+'.hidden)'))await capture('loading');
  }
  await until(async()=>{
    const failure=await js(`${fromCover('#loading')}?.classList.contains('load-failed') && ${fromCover('#loadingCurrent')}?.textContent`);
    if(failure || s.problems.length)throw Object.assign(new Error('Opening could not run: '+(failure||s.problems.join(' | '))),{fatal:true});
    return js(`${frame}?.contentWindow?.loadingMetrics?.resourcesReady && ${fromCover('#loading')}?.hidden && ${fromCover('#grindBtn')}?.getClientRects().length`);
  },'PLAY available after the real load',120000);
  const cover=await js(`(()=>{
    const f=${frame},w=f.contentWindow,d=f.contentDocument,mark=d.querySelector('.title-mark img');
    return {title:mark?.getAttribute('src'),titleDecoded:mark?.naturalWidth||0,
      primary:d.querySelector('#grindBtn').textContent.trim(),resources:window.__acceptanceLoad||[]};
  })()`);
  assert.match(cover.title,/art\/brand\/moyu-flat\.webp$/);
  assert.ok(cover.titleDecoded>0 && cover.primary.length,'Ink Realm signature and PLAY must be painted.');
  let receivedMb=null,resourceExample=null;
  if(checkLoad){
    const rollSamples=await js('window.__acceptanceRoll');
    assert.ok(rollSamples.length,'Observe the painted bamboo loader during startup.');
    for(const sample of rollSamples)assert.ok(sample.captionGap>=3 && sample.detailGap>=3 && !sample.inkAtTop,'Loader clearance: '+JSON.stringify(sample));
    const transfers=cover.resources.map(r=>{
      const m=r.amount.match(/([\d.]+)\s*\/\s*([\d.]+)\s*MB/i);
      return m?{loaded:Number(m[1]),total:Number(m[2]),name:r.name}:null;
    }).filter(Boolean);
    // The smaller V6 phone bundle can finish before the cover's first
    // progress sample. In that case verify the completed byte total.
    const fast=transfers.length>0&&transfers.every(t=>t.total>0&&t.loaded===t.total);
    assert.ok(fast||transfers.some(t=>t.total>0 && t.loaded<t.total),'Missing valid byte counts. '+
      JSON.stringify({count:cover.resources.length,start:cover.resources.slice(0,3),end:cover.resources.slice(-2)}));
    const progress=cover.resources.map(step=>step.progress);
    assert.ok(progress.some(n=>n>0&&n<100) && progress.includes(100),'Total progress must reach 100.');
    assert.ok(progress.every((n,i)=>i===0||n>=progress[i-1]),'Loading progress moved backwards.');
    receivedMb=Math.max(...transfers.map(t=>t.loaded));assert.ok(receivedMb>0,'Never saw downloaded data.');
    resourceExample=transfers.find(t=>/\.(png|webp|svg|json|jpe?g)/i.test(t.name))?.name;
    assert.ok(resourceExample||fast,'No resource name displayed during startup.');
  }
  if(capture)await capture('cover');
  await click('#grindBtn',true);
  await until(()=>js(`!document.querySelector('#pond-app')?.inert && Boolean(document.querySelector('#library')?.getClientRects().length) && (document.querySelector('#v6-opening')?.hidden || !document.querySelector('#v6-opening')?.getClientRects().length)`),'PLAY entered the bamboo catalogue',45000);
  return {title:cover.title,menu:cover.primary,receivedMb,resourceExample};
}
async function exercise(endpoint,mobile,skillFixture=false) {
  const s=await session(endpoint);
  const {rpc,js,q,click,problems,close,loaded}=s;
  s.setTouch(mobile);
  const width=mobile?390:1440,height=mobile?844:900;
  const visible=selector=>js('Boolean('+q(selector)+'?.getClientRects().length)');
  const waitVisible=s=>until(()=>visible(s),s);
  const text=s=>js(q(s)+'?.textContent?.trim()');
  const waitText=s=>until(()=>text(s),s+' text');
  const touch=(type,touchPoints)=>rpc('Input.dispatchTouchEvent',{type,touchPoints});
  async function steerRight(stroke=70){
    const x=Math.round(width*.22),y=Math.round(height*.42);
    await until(()=>js('!document.querySelector("#field").inert && document.querySelector("#ink-wipe").hidden'),'pond accepts input after the ink transition');
    await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
    assert.equal(await js('document.elementFromPoint('+x+','+y+')?.id'),'world','Water input intercepted.');
    const engaged=await until(async()=>{
      if(!mobile)await rpc('Input.dispatchMouseEvent',{type:'mouseMoved',x,y,buttons:0});
      if(mobile){
        await touch('touchStart',[{x,y,id:1}]);await touch('touchMove',[{x:x+stroke,y,id:1}]);
        // Let the compositor deliver the drag before deciding to lift and retry.
        await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      }else{
        await rpc('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
        await rpc('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+stroke,y,buttons:1});
      }
      if(await js('!document.querySelector("#joystick").hidden'))return true;
      await stopSteering();
      return false;
    },'visible joystick responding to a real drag',18000);
    assert.ok(engaged);
  }
  async function stopSteering(){
    if(mobile)await touch('touchEnd',[]);
    else await rpc('Input.dispatchMouseEvent',{type:'mouseReleased',x:Math.round(width*.22)+70,
      y:Math.round(height*.42),button:'left',buttons:0,clickCount:1});
  }
  async function capture(view){
    if(!process.env.V6_QA_SCREENSHOTS)return;
    const dir=path.resolve(process.env.V6_QA_SCREENSHOTS);
    await mkdir(dir,{recursive:true});
    const {data}=await rpc('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
    await writeFile(path.join(dir,(mobile?'mobile':'desktop')+'-'+view+'.png'),Buffer.from(data,'base64'));
  }
  try{
    await rpc('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:mobile?2:1,mobile});
    if(mobile){
      await rpc('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
      // This exercises Safari detection and real touch dismissal in Chromium.
      // It does not claim to emulate the WebKit rendering engine.
      await rpc('Emulation.setUserAgentOverride',{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
    }
    if(mobile&&skillFixture){
      // Real secondary pointer, not a scripted click. Use production input,
      // skill binding and inventory alongside the normal packaged-game test.
      await rpc('Page.navigate',{url:base+'__qa__/device.html'});
      await until(()=>js("location.pathname.endsWith('device.html') && !!document.querySelector('canvas')"),'multitouch fixture');
      await js(`(async()=>{
        const {createInput,bindSkillSlot}=await import(new URL('src-v6/input.mjs',document.baseURI));
        const {createWorld,useItem,stepWorld}=await import(new URL('src-v6/sim.mjs',document.baseURI));
        document.body.innerHTML='<div id="field" style="touch-action:none"><canvas style="position:fixed;inset:0;width:100vw;height:100vh;touch-action:none"></canvas><button id="action" style="position:fixed;right:12px;bottom:12px">Jet</button><div id="inventory" style="position:fixed;right:20px;bottom:100px"><button id="slot" style="width:65px;height:65px;touch-action:none">Skill</button></div><div id="joystick" hidden><i id="stick"></i></div></div>';
        const w=createWorld({tutorial:true,spawnItems:false,player:{x:500,y:500,mass:216}});
        w.player.inventory.push({type:'fish'},{type:'dragon'});
        const q=id=>document.getElementById(id);Object.assign(q('joystick').style,{position:'fixed',width:'128px',height:'128px',pointerEvents:'none'});
        const input=createInput({canvas:document.querySelector('canvas'),actionButton:q('action'),joystick:q('joystick'),stick:q('stick'),active:()=>true,zoom:()=>{},getPlayer:()=>w.player});
        input.setMode('stick');bindSkillSlot(q('slot'),()=>{useItem(w,0);input.blockAction();});
        window.__skillTouch=()=>({control:input.read(),form:w.player.form,items:w.player.inventory.length});
        window.__hybrid=()=>input.setMode('hybrid',false);
        window.__advance=seconds=>{for(let i=0;i<seconds*60;i++)stepWorld(w,{},1/60)};
      })()`);
      const point={x:70,y:320,id:1},moving={x:147,y:320,id:1},skill={x:338,y:711,id:2};
      await touch('touchStart',[point]);await touch('touchMove',[moving]);
      assert.ok((await js('window.__skillTouch()')).control.x>.9);
      await touch('touchStart',[moving,skill]);
      const during=await js('window.__skillTouch()');
      assert.equal(during.form,'fish','Second finger activates the skill before either finger is released');
      assert.equal(during.items,1);assert.ok(during.control.x>.9,'Steering finger retains ownership');
      await touch('touchEnd',[]);
      const ended=await js('window.__skillTouch()');assert.equal(ended.items,1,'No compatibility click consumes a second item');
      assert.equal(ended.control.x,0);
      await js('window.__hybrid()');await touch('touchStart',[point]);await touch('touchMove',[moving]);
      await touch('touchStart',[moving,skill]);const locked=await js('window.__skillTouch()');
      assert.equal(locked.form,'fish');assert.equal(locked.items,1);assert.ok(locked.control.x>.9);
      await touch('touchEnd',[]);await js('window.__advance(2)');
      await touch('touchStart',[point]);await touch('touchMove',[moving]);
      await touch('touchStart',[moving,skill]);const hybrid=await js('window.__skillTouch()');
      assert.equal(hybrid.form,'dragon');assert.equal(hybrid.items,0);assert.ok(hybrid.control.x>.9,'Hybrid control keeps its steering finger too');
      await touch('touchEnd',[]);console.log('Real two-finger skill and independent steering passed in stick and hybrid modes.');
      assert.deepEqual(problems,[]);return {multitouch:'passed'};
    }
    await watchLoading(rpc);
    await rpc('Page.navigate',{url:base+(mobile?'v6/':'v6.html')});
    if(mobile){
      await until(()=>visible('#home-guide'),'iPhone Safari guide during startup',45000);
      assert.ok(await js('document.querySelector("#v6-opening").inert'));
      await capture('home-guide');
      await touch('touchStart',[{x:14,y:44,id:1}]);await touch('touchEnd',[]);
      await until(()=>js('!document.querySelector("#home-guide") && !document.querySelector("#v6-opening").inert'),'guide dismisses at the edge');
    }
    const opening=await enterCatalogue(s,{capture,checkLoad:true});
    assert.equal(await js('document.querySelectorAll("#slips [data-kind=tutorial]").length'),1);
    assert.equal(await js('document.querySelectorAll("#slips [data-kind=trial]").length'),1);
    assert.equal(await js('document.querySelectorAll("#slips [data-kind=level]").length'),LEVELS.length);
    assert.equal(await js('document.documentElement.scrollWidth<=innerWidth+2'),true);
    assert.equal(await js('getComputedStyle(document.querySelector("#slips .bamboo-level-name")).writingMode'),'vertical-rl');
    const slipImage=await js('document.querySelector("#slips .bamboo-level")?.getBoundingClientRect().height');
    assert.ok(slipImage>40,'Actual playable slip must have a touch-sized target.');
    await capture('catalogue');
    assert.equal(await visible('#settings-open'),false);
    await click('#back-cover');
    await click('#settingsBtn',true);
    const coverDoc='document.querySelector("#v6-opening").contentDocument';
    await until(()=>js(coverDoc+'.querySelector("#settings").open'),'original V5 settings opened');
    assert.equal(await js(coverDoc+'.querySelectorAll("[role=tab]").length'),5);
    await click('#settings-tab-display',true);
    assert.equal(await js(coverDoc+'.querySelector("#fps").value'),'60');
     assert.equal(await js(coverDoc+'.querySelector("#resolution").value'),'100');
    assert.equal(await js(coverDoc+'.querySelector("#show-rim").checked'),true);
    await click('#settings-tab-camera',true);
    assert.equal(await js(coverDoc+'.querySelector("#camera-mode").value'),'auto');
    assert.equal(await js(coverDoc+'.querySelectorAll("#camera-mode option").length'),2);
    await click('#settings-tab-audio',true);
    assert.ok(await js(coverDoc+'.querySelector("#bgmTrack option[value=none]")!==null'));
    assert.equal(await js(coverDoc+'.querySelector("#bgmMute").getAttribute("aria-pressed")'),'true');
    assert.equal(await js(coverDoc+'.querySelector("#sfxMute").getAttribute("aria-pressed")'),'false');
    assert.equal(await js(coverDoc+'.querySelector("#fullscreen").checked'),mobile);
    await click('#settings-tab-general',true);
    await click('#select-trigger-language',true);
    assert.equal(await js(coverDoc+'.querySelector("#select-trigger-language").getAttribute("aria-expanded")'),'true');
    assert.ok(await js(`(()=>{const p=${coverDoc}.querySelector('#setting-select-choices'),c=p.ownerDocument.defaultView.getComputedStyle(p);return parseFloat(c.borderTopLeftRadius)>0&&['Top','Right','Bottom','Left'].every(side=>parseFloat(c['border'+side+'Width'])>0)})()`),'Rounded, fully framed setting popup');
    await click('#setting-select-choice-2',true);
    await until(()=>js(coverDoc+'.querySelector("#language").value==="en"'),'custom settings choice selected');
    for(const lang of ['en','ja','zh']){
      // The native select commits on different keys on Linux and Windows.
      // Select the real option, then exercise the same public DOM events on both.
      await js(`(()=>{
        const field=${coverDoc}.querySelector('#language');
        const option=Array.from(field.options).find(item=>item.value===${JSON.stringify(lang)});
        if(!option)throw new Error('Missing language option');
        field.focus();
        field.selectedIndex=option.index;
        field.dispatchEvent(new Event('input',{bubbles:true}));
        field.dispatchEvent(new Event('change',{bubbles:true}));
      })()`);
      await until(async()=>{
        const observed=await js(`[document.documentElement.lang,${coverDoc}.documentElement.lang,
          ${coverDoc}.querySelector('#language').value]`);
        if(observed.every(value=>value.split('-')[0]===lang))return true;
        throw new Error('Pond, cover and settings show '+JSON.stringify(observed));
      },lang+' selected');
      if(lang==='ja'){
        // A queued cover initialization may arrive after the player changes
        // language. Wait for that exact message to be processed by the cover.
        const languageAfterInit=await js(`new Promise(resolve=>{
          const cover=document.querySelector('#v6-opening').contentWindow;
          const observed=event=>{
            if(event.data?.probe!=='language-order')return;
            cover.removeEventListener('message',observed);
            resolve([document.documentElement.lang,cover.document.documentElement.lang,
              cover.document.querySelector('#language').value]);
          };
          cover.addEventListener('message',observed);
          cover.postMessage({scope:'boku-v6-cover',type:'init',lang:'en',probe:'language-order'},location.origin);
        })`);
        assert.deepEqual(languageAfterInit,['ja','ja','ja']);
      }
    }
    assert.equal(await js(coverDoc+'.querySelector("#movement").value'),'hybrid');
    assert.equal(await js(coverDoc+'.querySelector("#show-stick").checked'),false);
    if(!mobile){
      await js(`(()=>{const e=${coverDoc}.querySelector('#show-stick');e.checked=true;e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    }else{
      assert.equal(Number(await js(coverDoc+'.querySelector("#quality").value')),3);
      await js(`(()=>{const e=${coverDoc}.querySelector('#movement');e.value='stick';e.dispatchEvent(new Event('change',{bubbles:true}));const q=${coverDoc}.querySelector('#quality');q.value='2';q.dispatchEvent(new Event('change',{bubbles:true}));})()`);
      assert.equal(await js(coverDoc+'.querySelector("#show-stick").checked'),true,'Stick-only mode displays the joystick');
    }
    await click('#closeSettings',true);
    await click('#grindBtn',true);
    await waitVisible('#library');
    assert.equal(await js('document.querySelectorAll("#slips .bamboo-level").length'),slatCount);
    assert.equal(await js('document.querySelectorAll("#slips .slip-arena, #slips [data-complete=false] .slip-completion:not([hidden])").length'),0);
    assert.equal(await js('document.querySelectorAll("#library .catalog-roller").length'),0);
    const glyphRows=await js(`['tutorial','trial'].map(kind=>Array.from(document.querySelectorAll(
      '#slips [data-kind='+kind+'] .slip-glyphs > span'),cell=>{
        const rect=cell.getBoundingClientRect();return [rect.top,rect.height];
      }))`);
    assert.equal(glyphRows[0].length,4);assert.equal(glyphRows[1].length,4);
    for(let i=0;i<4;i++)for(let d=0;d<2;d++){
      assert.ok(Math.abs(glyphRows[0][i][d]-glyphRows[1][i][d])<.1,'Teaching and trial glyph cells must align.');
    }
    await click('#slips [data-kind=level][data-index="1"]');
    await waitVisible('#catalog-preview');
    assert.ok(await visible('#start') && !await js('document.querySelector("#start").disabled'),'A fresh player can open the second painting');
    assert.match(await text('#orientation-note'),/竖屏/);
    assert.equal(await js('getComputedStyle(document.querySelector("#slips [aria-pressed=true]"),"::after").content'),'none');

    assert.equal(await visible('#field'),false);
    await click('#preview-back');
    await click('#slips [data-kind=level][data-index="4"]');
    assert.match(await text('#orientation-note'),/横屏/);
    await click('#preview-back');
    await click('#slips [data-kind=tutorial][data-index="0"]');
    await waitVisible('#catalog-preview');
    await js('Promise.all(document.querySelector("#catalog-preview").getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))');
    await capture('preview');
    assert.equal(await visible('#field'),false);
    await click('#start');
    await waitText('#lesson-line');
    await until(()=>js('!document.querySelector("#ink-wipe").getClientRects().length'),'input enabled');
    const lessonOne=await text('#pond-name');
    assert.match(await text('#lesson-title'),/1\s*\/\s*4/);
    assert.match(await text('#lesson-line'),/你/);
    await until(()=>js('document.querySelector("#lesson-veil").hidden'),'lesson entrance fade finished');
    await capture('lesson-opening');
    const amountBefore=Number(await text('#mass-value'));
    assert.ok(amountBefore>0);
    // Reach the first edible creature through the actual input path.
    await until(()=>js('document.querySelector("#lesson").dataset.phase==="active"'),'player introduction ends',30000);
    await steerRight(46);
    // The five introductory flecks together grant ten ink. Keep swimming
    // until there has also been a real transfer from the first blue rival.
    await until(async()=>Number(await text('#mass-value'))>amountBefore+10 || await text('#pond-name')!==lessonOne,'first rival uptake',22000);
    await stopSteering();
    await until(()=>js('document.querySelector("#lesson").dataset.lesson==="2" && document.querySelector("#lesson").dataset.phase==="active"'),'second tutorial after its introduction',45000);
    await until(()=>js('!document.querySelector("#ink-wipe").getClientRects().length'),'transition cleared');
    // The lesson resets both bodies before the well. Check that the player's loss reaches it.
    const initialWell=rivalMass(177);
    await steerRight();
    const blackHole=await until(()=>js(`(()=>{
      const player=Number(document.querySelector('#mass-value').textContent);
      const rival=Number(document.querySelector('#rival-value').textContent);
      return player<=${amountBefore-4} && player>0 && rival>=${initialWell+4} && Math.abs(player+rival-${amountBefore+initialWell})<=1 ? {player,rival}:null;
    })()`),'red well gains the ink the real player loses',45000);
    await capture('black-hole-contact');
    await stopSteering();
    const timerGap=await js('document.querySelector("#timer").getBoundingClientRect().left - document.querySelector("#pause").getBoundingClientRect().right');
    if(!mobile)assert.ok(timerGap>=10,'The timer must be separated from Pause.');
    await click('#pause');await waitVisible('#options');
    assert.equal(await text('#options-title'),'暂停');assert.equal(await text('#exit-run'),'返回目录');
    await click('#resume');
    for(const lesson of ['3','4']){
      await click('#skip-step');
      await until(()=>js('document.querySelector("#lesson").dataset.lesson==="'+lesson+'" && document.querySelector("#lesson-veil").hidden'),'skip advances one lesson');
    }
    await click('#skip-step');await waitVisible('#ending');
    await click('#end-home');await waitVisible('#library');
    await until(()=>js('!document.querySelector("#ink-wipe").getClientRects().length'),'catalogue ready');
    // The standalone experience is available before finishing the tutorial or a painting.
    await click('#slips [data-kind=trial][data-index="0"]');
    await waitVisible('#art-note');assert.match(await text('#art-note'),/唐炗|鱼藻图/);
    await click('#start');
    await waitVisible('#field');await until(()=>js('!document.querySelector("#ink-wipe").getClientRects().length'),'pond ready');
    assert.equal(await visible('#lesson'),false);
    await until(async()=>Number(await text('#rival-value'))>Number(await text('#mass-value')),'competing masses');
    await waitVisible('#major-count');
    await waitVisible('#pond-objective');
    assert.ok((await text('#pond-objective')).trim().length>0,'The trial shows the current objective');
    if(mobile){
      await until(()=>js('document.querySelector("#pond-toast").textContent.includes("竖屏")'),'Portrait hint for the trial');
      for(const [w,h,inset] of [[844,325,47],[915,360,32],[568,280,0],[320,568,0],[412,915,0],[390,844,0]]){
        await rpc('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:2,mobile:true});
        const geometry=await js(`(async()=>{
          const hud=document.querySelector('#hud');
          for(const side of ['left','right']){
            const property='--hud-'+side;
            if(${inset})hud.style.setProperty(property,'${inset}px');
            else hud.style.removeProperty(property);
          }
          await new Promise(requestAnimationFrame);
          const rect=id=>document.getElementById(id).getBoundingClientRect();
          const pause=rect('pause'),clock=rect('timer'),meter=rect('revealMeter'),map=rect('mapWrap');
          return {left:pause.left,right:innerWidth-map.right,gap:meter.left-clock.right,
            mapGap:map.left-meter.right,height:meter.height,clock:clock.width,
            overflow:document.querySelector('#revealMeter header').scrollWidth>meter.width};
        })()`);
        console.log('HUD',w,h,geometry);
        assert.ok(geometry.left>=inset && geometry.right>=inset && geometry.gap>=5 &&
          geometry.mapGap>=5 && geometry.clock>0 && !geometry.overflow,JSON.stringify(geometry));
        if(w>h)assert.ok(geometry.height<=54,'Keep the landscape meter compact');
        if(w===844)await capture('landscape-hud');
      }
    }
    assert.match(await text('#major-count'),new RegExp(String(makeLevel('trial',1).enemies.filter(e=>e.major||e.cornerBoss).length)));
    await until(()=>js('window.__pondPainted?.spike && window.__pondPainted?.hole'),'both enemy illustrations really drawn');
    await until(()=>js('Number(document.querySelector("#timer").textContent.split(":")[1])>=4'),'trial camera has pulled back',30000);
    if(!mobile){
      await click('#pause');await waitVisible('#options');
      assert.equal(await text('#restart'),'重新开始');
      // Capture the first HUD reset before live physics can collect a nearby
      // floating ink speck while the entry transition finishes.
      await js(`(()=>{
        window.__restartMass=null;
        const timer=document.querySelector('#timer');
        const observer=new MutationObserver(()=>{
          if(timer.textContent==='0:00'){
            window.__restartMass=Number(document.querySelector('#mass-value').textContent);
            observer.disconnect();
          }
        });
        observer.observe(timer,{childList:true,characterData:true,subtree:true});
      })()`);
      await click('#restart');
      await until(()=>js('!document.querySelector("#options").open && !document.querySelector("#ink-wipe").getClientRects().length && window.__restartMass!==null'),'restart same pond');
      assert.equal(await js('window.__restartMass'),amountBefore);
      await until(()=>js('Number(document.querySelector("#timer").textContent.split(":")[1])>=3'),'restart camera pulls back',30000);
    }
    await capture('pond');
    const inkRenderer=await until(()=>js(`(()=>{
      const m=window.bokuMetrics;
      return m?.heroTrailMode && {trail:m.heroTrailMode,preset:m.heroPreset,backend:m.backend,livingInk:m.livingInk};
    })()`),'running pond renderer');
    if(mobile){assert.equal(inkRenderer.backend,'Light Canvas');assert.equal(inkRenderer.trail,'none');}
    const frames=await js(`new Promise(resolve=>{
      const times=[];let previous;
      function sample(now){
        if(previous!==undefined) times.push(now-previous);
        previous=now;
        if(times.length===60){
          const sorted=times.sort((a,b)=>a-b);
          resolve({frames:times.length,medianMs:+sorted[29].toFixed(1),p95Ms:+sorted[56].toFixed(1)});
        }else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    })`);
    // This rectangle is the visible camera bounds, drawn by the production minimap.
    // Watch one draw call so a delivered but ignored gesture cannot satisfy the test.
    await js(`(()=>{
      const c=document.querySelector('#minimap').getContext('2d'),fn=c.strokeRect;
      c.strokeRect=function(x,y,w,h){window.__cameraBox={x,y,w,h};return fn.call(this,x,y,w,h);};
    })()`);
    const beforeZoom=await until(()=>js('window.__cameraBox?.w'),'minimap viewport before zoom');
    if(mobile){
      await js("window.addEventListener('touchstart',e=>window.__heldTouchCancelled=e.defaultPrevented,{once:true})");
      await touch('touchStart',[{x:100,y:360,id:1}]);
      await delay(900);
      await touch('touchMove',[{x:100,y:418,id:1}]);
      assert.equal(await js("window.__heldTouchCancelled && !document.querySelector('#joystick').hidden && getSelection().isCollapsed"),true,
        'A long hold can still steer downward without selecting the page');
      await touch('touchEnd',[]);
      await touch('touchStart',[{x:100,y:480,id:1},{x:210,y:480,id:2}]);
      await touch('touchMove',[{x:75,y:480,id:1},{x:235,y:480,id:2}]);
      await touch('touchEnd',[]);
    }else await rpc('Input.dispatchMouseEvent',{type:'mouseWheel',x:580,y:480,deltaX:0,deltaY:-300});
    const afterZoom=await until(()=>js('window.__cameraBox?.w<'+(beforeZoom*.98)+' && window.__cameraBox.w'),'zoom changes the actual minimap bounds');
    const beforeMap=await js('window.__cameraBox.x');
    const mapPoint=await js(`(()=>{const r=document.querySelector('#minimap').getBoundingClientRect();
      return {x:r.left+r.width*.78,y:r.top+r.height*.5};})()`);
    if(mobile)await touch('touchStart',[{...mapPoint,id:1}]);
    else await rpc('Input.dispatchMouseEvent',{type:'mousePressed',...mapPoint,button:'left',buttons:1,clickCount:1});
    assert.equal(await js('document.querySelector("#joystick").hidden'),true,'Map press intercepted by joystick.');
    await until(()=>js('Math.abs(window.__cameraBox.x-'+beforeMap+')>1'),'map press moves the actual camera frame');
    if(mobile)await touch('touchEnd',[]);
    else await rpc('Input.dispatchMouseEvent',{type:'mouseReleased',...mapPoint,button:'left',buttons:0,clickCount:1});
    const view=await js('({w:document.querySelector("#world").width,h:document.querySelector("#world").height,map:document.querySelector("#minimap").width,slots:document.querySelectorAll("#inventory .slot:not([hidden])").length})');
    assert.ok(view.w>100 && view.h>100 && view.map>25);
    assert.equal(await js('document.querySelectorAll("#inventory .slot:not([hidden]):disabled").length'),0);
    await click('#pause');await waitVisible('#options');
    if(mobile){
      await click('#pause-settings');
      await until(()=>js(coverDoc+'.querySelector("#settings").open'),'in-game settings');
      assert.equal(await js(coverDoc+'.querySelector("#resetData").hidden'),true);
      assert.equal(await js(coverDoc+'.querySelector("#unlockPaintings").hidden'),true);
      await click('#settings-tab-display',true);
       await js(`(()=>{const d=${coverDoc};for(const [id,value] of [['quality','3'],['resolution','75'],['fps','45']]){const el=d.getElementById(id);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));}})()`);
      await click('#closeSettings',true);
      await click('#resume');
       await until(()=>js('window.bokuMetrics?.quality===3 && window.bokuMetrics?.resolution===75 && window.bokuMetrics?.renderDensity===1.5'),'independent effect quality and render precision applied');
      assert.ok(await js('["short-gpu","none"].includes(window.bokuMetrics.heroTrailMode)'));
      await click('#pause');await waitVisible('#options');
    }
    await click('#exit-run');await waitVisible('#library');
    await until(()=>js('document.querySelector("#ink-wipe").getClientRects().length===0'),'catalogue ready after trial');
    await click('#slips [data-kind=tutorial]');await click('#start');
    await until(()=>js('document.querySelector("#lesson").dataset.lesson==="1" && document.querySelector("#lesson-veil").hidden'),'first lesson ready');
    await click('#skip-step');
    await until(()=>js('document.querySelector("#lesson").dataset.lesson==="2" && document.querySelector("#lesson-veil").hidden'),'skipping the first lesson enters the second');
    await click('#pause');await click('#exit-run');await waitVisible('#library');
    await click('#back-cover');
    await enterCatalogue(s);
    const textures=['urchin-ink.webp','vortex-ink.webp'];
    for(const name of textures)assert.ok([...loaded].some(url=>url.endsWith('/'+name)),'Browser never loaded '+name);
    assert.deepEqual(problems,[]);
    return {device:mobile?'390×844, emulated touch':'1440×900, desktop',opening,inkRenderer,illustratedEnemies:textures,blackHole,lessonOne,firstCatch:true,
      autoAdvance:true,threeLanguages:true,mainMenuRoundtrip:true,slatCount,glyphHeight:glyphRows[0][0][1],timerGap,canvas:view,minimapWidths:[beforeZoom,afterZoom],frameIntervals:frames,errors:problems};
  }catch(error){
    await capture('failure').catch(captureError=>console.error('Could not save the diagnostic frame:',captureError.message));
    const state=await js(`({width:innerWidth,height:innerHeight,at:document.elementFromPoint(85,350)?.outerHTML?.slice(0,140),
      lesson:document.querySelector('#lesson-line')?.textContent,mass:document.querySelector('#mass-value')?.textContent,
      rival:document.querySelector('#rival-value')?.textContent,stickHidden:document.querySelector('#joystick')?.hidden,
      renderer:window.bokuMetrics?.backend,frames:window.bokuMetrics?.renderedFrames,hidden:document.hidden})`).catch(()=>null);
    console.error('Pond browser diagnostics:',JSON.stringify(state),problems);
    error.message+='; '+JSON.stringify(state);
    if(problems.length)error.message+='; browser: '+problems.join(' | ');
    throw error;
  }
  finally{await close();}
}
async function endToNextPainting(endpoint) {
  const s=await session(endpoint);
  const {rpc,js,q,click,problems,close}=s;
  const showing=s=>js('Boolean('+q(s)+'?.getClientRects().length)');
  const waitClear=()=>until(()=>js('!document.querySelector("#ink-wipe").getClientRects().length'),'ink veil cleared');
  const card=i=>'#slips [data-kind=level][data-index="'+i+'"]';
  try {
    await rpc('Page.navigate',{url:base+'__qa__/finish.html'});
    await enterCatalogue(s);
    const openCount='document.querySelectorAll("#slips [data-kind=level][data-locked=false]").length';
    assert.equal(await js(openCount),LEVELS.length,'Every formal painting is initially playable.');
    await click(card(1));await click('#back-cover');
    assert.ok(await js(q('#catalog-preview')+'.hidden'),'Preview back returns to the catalogue');
    await click(card(1));await js(q('#catalog-preview')+'.click()');
    assert.ok(await js(q('#catalog-preview')+'.hidden'),'Paper margin returns to the catalogue');
    await click('#back-cover');await click('#albumBtn',true);
    const cd='document.querySelector("#v6-opening").contentDocument';
    assert.equal(await js(cd+'.querySelectorAll("#gallery-works button").length'),LEVELS.length);
    assert.equal(await js(cd+'.querySelector("#gallery [data-auto-level]")'),null);
    await click('#gallery-works button',true);await click('#gallery-back',true);await click('#gallery-home',true);
    await click('#settingsBtn',true);await click('#resetData',true);await click('#confirmReset',true);
    await enterCatalogue(s);
    await until(()=>js(q(card(1))+'?.dataset.locked==="true"'),'reset restores stage-by-stage access');
    assert.ok(await showing(card(1)+' .slip-lock'));
    await click(card(1));
    assert.ok(await js(q('#hero-lock')+'.textContent.includes("01")'));
    assert.ok(await js(q('#start')+'.disabled'));
    await click('#preview-back');
    await click('#slips [data-kind=trial]');await click('#start');
    const waitScroll=()=>until(()=>js(q('#ending')+'.open && '+q('#end-painting')+'.naturalWidth>0 && !'+q('#paintingView')+'.open'),'direct result with painting',25000);
    await waitScroll();
    assert.ok(await showing('#end-cover'),'Return to title from the result');
    assert.ok(await showing('#end-replay'),'Completed stages expose replay');
    await click('#end-replay');
    await waitScroll();
    await click('#end-home');await until(()=>showing('#library'),'experience returns to shelf');await waitClear();
    assert.equal(await js(q(card(1))+'.dataset.locked'),'true','Completing experience must not unlock the second painting.');
    await click(card(0));await click('#start');
    await waitScroll();
    assert.equal(await js(q('#end-scroll')+'.dataset.axis'),'vertical','The portrait painting unrolls downwards');
    assert.ok(await js('(()=>{const p=document.querySelector("#end-painting");return p.naturalHeight>p.naturalWidth&&Math.abs(p.clientWidth/p.clientHeight-p.naturalWidth/p.naturalHeight)<.02})()'),'The hanging scroll preserves the artwork proportions');
    assert.ok(await js(q('#end-note')+'.textContent.includes("02")'));
    await click('#end-scroll');
    await until(()=>js(q('#paintingView')+'?.dataset.phase==="interactive"'),'full painting inspection',25000);
    assert.ok(await js(q('#paintingCanvas')+'.width>100 && '+q('#paintingCanvas')+'.height>100'));
    await click('#paintingContinue');
    await until(()=>showing('#ending'),'finished pond and revealed painting');
    assert.ok(await js(q('#end-note')+'.textContent.includes("0:0")'));
    assert.ok(await js(q('#end-main')+'.textContent.includes("02")'));
    const name=await js(q('#pond-name')+'.textContent');
    await click('#end-main');
    await until(()=>js(q('#pond-name')+'.textContent!=='+JSON.stringify(name)),'next painting entered');
    await waitClear();await click('#pause');await click('#exit-run');
    await until(()=>showing('#library'),'catalogue after victory');await waitClear();
    await rpc('Page.reload',{ignoreCache:true});
    await enterCatalogue(s);
    await until(()=>js(q(card(1))+'?.dataset.locked==="false"'),'next painting unlocked after reload');
    assert.equal(await showing(card(1)+' .slip-lock'),false);
    assert.ok(await showing(card(0)+' .slip-completion'),'Completed level is stamped after reload');
    assert.equal(await js('getComputedStyle('+q(card(0)+' .slip-completion')+').writingMode'),'vertical-rl');
    assert.equal(await showing(card(1)+' .slip-completion'),false,'Unlocking a level never stamps it');
    assert.ok(await showing(card(1)+' .slip-ready'));
    assert.equal(await js(q(card(2))+'.dataset.locked'),'true');
    await click(card(1));await click('#start');await until(()=>showing('#field'),'re-enter unlocked painting');
    const next=await js(q('#pond-name')+'.textContent');
    assert.notEqual(name,next);
    await rpc('Page.reload',{ignoreCache:true});
    const cover='document.querySelector("#v6-opening")?.contentDocument';
    await until(()=>js(cover+'?.querySelector("#loading")?.hidden'),'cover ready for unlock');
    await click('#settingsBtn',true);await click('#unlockPaintings',true);
    assert.ok(await js(cover+'.querySelector("#unlockPaintings").disabled'));
    await click('#closeSettings',true);
    await enterCatalogue(s);
    assert.equal(await js(openCount),LEVELS.length);
    assert.equal(await js(q(card(2))+'.dataset.complete'),'false');
    await rpc('Page.reload',{ignoreCache:true});await enterCatalogue(s);
    assert.equal(await js(openCount),LEVELS.length);
    assert.deepEqual(problems,[]);
    return {fixture:'partially painted pond finished by fully absorbing the last rival',revealed:name,advanced:next,persisted:true,subsequentPaintingLocked:true};
  }finally {await close();}
}
try{
  // A synthetic multi-touch sequence must not leave device state behind in
  // the real cover-to-pond run. Each scenario gets a fresh browser profile.
  if(touchOnly||!process.argv.includes('--mobile-only'))console.log(await withBrowser(endpoint=>exercise(endpoint,true,true)));
  if(process.argv.includes('--mobile-only'))console.log(await withBrowser(endpoint=>exercise(endpoint,true,false)));
  else if(!touchOnly){
  const cases=[];
  for(const mobile of [false,true]){
    console.log('Exercising '+(mobile?'touch':'mouse')+' from the shipped cover.');
    const report=await withBrowser(endpoint=>exercise(endpoint,mobile,false));
    cases.push(report);console.log(JSON.stringify(report));
  }
  // Profile geometry, pixel density and explicit CPU slowdown. The runner
  // supplies the same Chrome and GPU for every case, including iOS sizes.
  for(const [device,width,height,deviceScaleFactor,rate,quality] of [
    ['iPhone 12 size',390,844,3,4,3],
    ['Galaxy A size',412,915,2.625,6,3],
    ['Galaxy S size',360,780,3,2,3],
    ['Pixel size',412,915,2.625,3,3],
    ['Desktop',1440,900,1,1,5]
  ]){
    await withBrowser(async endpoint=>{
      const tab=await session(endpoint);
      try{
        await tab.rpc('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:rate>1});
        await tab.rpc('Emulation.setCPUThrottlingRate',{rate});
        await tab.rpc('Page.navigate',{url:base+'__qa__/device.html'});
        await until(()=>tab.js("location.pathname.endsWith('device.html') && !!document.querySelector('canvas')"),'device scene loaded');
        if(device==='Desktop'){
          const centres=await tab.js(`(async()=>{
            const {drawSpiritEyes}=await import(new URL('src-v6/spirit-eyes.mjs',document.baseURI));
            const tile=document.createElement('canvas');tile.width=tile.height=96;
            const ctx=tile.getContext('2d',{willReadFrequently:true});
            const hero={x:48,y:48,r:40,vx:0,vy:0};
            const samples=[];let frame=0;
            for(const [vx,vy] of [[0,0],[100,0],[0,-100],[-100,0],[0,100],[0,0]]){
              hero.vx=vx;hero.vy=vy;
              for(let i=0;i<120;i++){
                ctx.clearRect(0,0,96,96);
                drawSpiritEyes(ctx,hero,++frame/60);
              }
              const pixels=ctx.getImageData(0,0,96,96).data;
              let x=0,y=0,count=0;
              for(let i=0;i<96*96;i++)if(pixels[i*4+3]>220){
                x+=i%96+.5;y+=Math.floor(i/96)+.5;count++;
              }
              samples.push([x/count-48,y/count-48]);
            }
            return samples;
          })()`);
          const expected=[[0,0],[29,0],[0,-29],[-29,0],[0,29],[0,0]];
          centres.forEach(([x,y],i)=>assert.ok(Math.hypot(x-expected[i][0],y-expected[i][1])<2,
            'Painted eyes follow travel and return to the viewer: '+JSON.stringify(centres)));
        }
        await tab.js('('+prepareDeviceScene.toString()+')('+quality+')',90000);
        for(const scene of ['opening','dragon','giants']){
          const row=await tab.js('window.measureDeviceScene('+JSON.stringify(scene)+')',240000);
          assert.equal(row.samples,72);
          if(quality===3){
            assert.ok(row.pigmentMarks>0,'phone default keeps moving pigment visible');
            if(row.backend==='V5 LivingInkFluid')assert.match(row.inkBudget,/^pondMobile(?:PondBusy)?$/);
          }
          if(scene==='dragon')assert.equal(row.form,'dragon');
          console.log('V6_DEVICE '+JSON.stringify({device,width,height,deviceScaleFactor,rate,quality,...row}));
        }
        assert.deepEqual(tab.problems,[]);
      }finally{await tab.close();}
    });
  }
  if(process.argv.includes('--compare-dragon')){
    for(const [device,width,height,deviceScaleFactor,rate,quality,order] of [
      ['Galaxy S size',360,780,3,2,4,['baseline','candidate']],
      ['Desktop',1440,900,1,1,5,['candidate','baseline']]
    ]){
      let first;
      for(const revision of order){
        const result=await withBrowser(async endpoint=>{
          const tab=await session(endpoint);
          try{
            await tab.rpc('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:rate>1});
            await tab.rpc('Emulation.setCPUThrottlingRate',{rate});
            await tab.rpc('Page.navigate',{url:base+'__qa__/device.html'});
            await until(()=>tab.js("location.pathname.endsWith('device.html') && !!document.querySelector('canvas')"),'paired scene loaded');
            const prefixForRenderer=revision==='baseline'?'__render_baseline__/':'';
            await tab.js('('+prepareDeviceScene.toString()+')('+quality+','+JSON.stringify(prefixForRenderer)+')',180000);
            const row=await tab.js('window.measureDeviceScene("dragon")',240000);
            assert.equal(row.form,'dragon');assert.equal(row.samples,72);
            assert.ok(row.turnRadians>1,'dragon must turn in the sample');
            assert.deepEqual(tab.problems,[]);return row;
          }finally{await tab.close();}
        });
        if(first){for(const key of ['endPosition','turnRadians','enemies','backend'])assert.deepEqual(result[key],first[key],device+' matched '+key);}
        else first=result;
        console.log('V6_DRAGON_MATCHED '+JSON.stringify({device,width,height,deviceScaleFactor,rate,quality,revision,baseline:renderBaseline,chrome:chromeVersion,...result}));
      }
    }
  }
  console.log('Exercising victory, full painting and saved unlock.');
  const finish=await withBrowser(endToNextPainting);
  let oldCover=null;
  if(!sourceMode){
    const old=await fetch(base+'v5/');
    assert.equal(old.status,200);
    assert.equal(createHash('sha256').update(Buffer.from(await old.arrayBuffer())).digest('hex'),
      '8804e0812c403d6503b4548668246d79f7c7e7c4521ebd0df5e982712af718f4','V5 entry differs from its frozen release.');
    await withBrowser(async endpoint=>{
      const v5=await session(endpoint);
      try{
        await v5.rpc('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
        await v5.rpc('Page.navigate',{url:base+'v5/'});
        await until(()=>v5.js('window.loadingMetrics?.resourcesReady && document.querySelector("#loading")?.hidden'),'frozen V5 cover ready',120000);
        oldCover=await v5.js(`({title:document.querySelector('.title-mark img')?.getAttribute('src'),play:document.querySelector('#grindBtn')?.textContent?.trim(),version:document.body.dataset.version})`);
        assert.match(oldCover.title,/assets\/home\/menu-reference\.png$/);
        assert.ok(oldCover.play && oldCover.version==='v5');
        if(process.env.V6_QA_SCREENSHOTS){
          const {data}=await v5.rpc('Page.captureScreenshot',{format:'png',fromSurface:true});
          await writeFile(path.join(process.env.V6_QA_SCREENSHOTS,'original-v5-cover.png'),Buffer.from(data,'base64'));
        }
      }finally{await v5.close();}
    });
  }
  console.log(JSON.stringify({chrome:chromeVersion,cases,finish,
    v5:oldCover||'skipped (source checkout)'},null,2));
  }
}finally{
  srv.closeAllConnections();srv.close();
}
