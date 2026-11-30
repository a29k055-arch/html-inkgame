import {foodFlow,MAX_FIELD_RADIUS} from './food-field.mjs';

// Pool currents translate groups of flecks together. Keep the individual
// shapes and rotation, but rasterise a whole group with one path per shade.
const TILE=12;
const SHADES=4,LOW=.42,HIGH=.72;
const INKS=['rgba(39,35,27,.44)','rgba(39,35,27,.52)','rgba(39,35,27,.60)','rgba(39,35,27,.69)'];
const shade=d=>Math.max(0,Math.min(SHADES-1,Math.floor((d.alpha-LOW)/(HIGH-LOW)*SHADES)));
function addOutline(path,d,angle){
  if(d.shape==='circle'){
    path.moveTo(d.homeX+d.r,d.homeY);path.arc(d.homeX,d.homeY,d.r,0,Math.PI*2);return;
  }
  const n=d.shape==='triangle'?3:d.shape==='square'?4:5;
  for(let i=0;i<n;i++){
    const a=d.rot0+angle-Math.PI/2+i*Math.PI*2/n,x=d.homeX+Math.cos(a)*d.r,y=d.homeY+Math.sin(a)*d.r;
    if(i===0)path.moveTo(x,y);else path.lineTo(x,y);
  }
  path.closePath();
}
export function createFoodPainter(f){
  const chunks=new Map();
  let overview=null,overviewScale=0,lastTime=-Infinity,lastVersion=-1;
  function paintTile(c,tx,ty,pixelScale){
    const key=ty*f.tileColumns+tx,revision=f.tileVersions[key];
    let tile=chunks.get(key);
    if(!tile){
      tile={revision:-1,groups:Array.from({length:3},()=>({rows:[],angle:Infinity,paths:[]}))};
      chunks.set(key,tile);
    }
    if(tile.revision!==revision){
      for(const g of tile.groups){g.rows.length=0;g.angle=Infinity;}
      for(let y=ty*TILE;y<Math.min((ty+1)*TILE,f.rows);y++)
        for(let x=tx*TILE;x<Math.min((tx+1)*TILE,f.columns);x++){
          const d=f.slots[y*f.columns+x];if(d)tile.groups[d.lane].rows.push(d);
        }
      tile.revision=revision;
    }
    // Rebuild only when an outline changed or the phase moved enough to alter
    // a visible point by ~a quarter pixel. Close zoom keeps rotating outlines,
    // far zoom reuses them longer; the actual food location is never cached.
    const angleError=Math.min(.4,.32/Math.max(1,MAX_FIELD_RADIUS*pixelScale));
    for(let lane=0;lane<3;lane++){
      const g=tile.groups[lane],flow=foodFlow(f,tx,ty,lane);
      if(!g.rows.length)continue;
      if(Math.abs(g.angle-flow.angle)>=angleError){
        g.paths=new Array(SHADES).fill(null);
        for(const d of g.rows){
          const k=shade(d),path=g.paths[k]??=new Path2D();
          addOutline(path,d,flow.angle);
        }
        g.angle=flow.angle;
      }
      c.save();c.translate(flow.x,flow.y);
      for(let j=0;j<g.paths.length;j++)if(g.paths[j]){
        c.fillStyle=INKS[j];c.fill(g.paths[j]);
      }
      c.restore();
    }
  }
  return (c,b)=>{
    if(!f||!b)return;
    const w=TILE*f.cw,h=TILE*f.ch;
    const worldWidth=f.columns*f.cw,worldHeight=f.rows*f.ch;
    const mapScale=Math.min(.48,2304/Math.max(worldWidth,worldHeight));
    if(b.pixelScale<=mapScale*1.08){
      const needsDetail=overviewScale<mapScale&&b.pixelScale>overviewScale*1.08;
      if(!overview||needsDetail||b.pixelScale<overviewScale*.43){
        // Draw tiny motes at the pixel density of the actual overview. Use
        // power-of-two steps and hysteresis to keep the surface during zoom.
        const nextScale=Math.min(mapScale,2**Math.ceil(Math.log2(b.pixelScale)));
        if(nextScale!==overviewScale){
          overview??=document.createElement('canvas');overviewScale=nextScale;
          overview.width=Math.ceil(worldWidth*overviewScale);overview.height=Math.ceil(worldHeight*overviewScale);
          lastVersion=-1;
        }
      }
      // A far speck's current only drifts fractions of a pixel between these
      // refreshes. Slot revisions still catch eaten and replaced food in the
      // same tick even when the total population happens to stay unchanged.
      if(lastVersion!==f.version||f.time-lastTime>.20){
        const brush=overview.getContext('2d');
        brush.setTransform(1,0,0,1,0,0);brush.clearRect(0,0,overview.width,overview.height);
        brush.setTransform(overview.width/worldWidth,0,0,overview.height/worldHeight,0,0);
        for(let y=0;y<Math.ceil(f.rows/TILE);y++)
          for(let x=0;x<f.tileColumns;x++)paintTile(brush,x,y,overviewScale);
        lastTime=f.time;lastVersion=f.version;
      }
      c.drawImage(overview,0,0,worldWidth,worldHeight);
      return;
    }
    // Include the maximum body and current overhang at a tile boundary.
    const pad=MAX_FIELD_RADIUS+5;
    const lastX=Math.min(f.tileColumns-1,Math.floor((b.right+pad)/w));
    const lastY=Math.min(Math.ceil(f.rows/TILE)-1,Math.floor((b.bottom+pad)/h));
    for(let y=Math.max(0,Math.floor((b.top-pad)/h));y<=lastY;y++)
      for(let x=Math.max(0,Math.floor((b.left-pad)/w));x<=lastX;x++)paintTile(c,x,y,b.pixelScale);
  };
}
