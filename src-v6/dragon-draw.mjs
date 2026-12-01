// The V5 dragon interleaves rigid painted legs and horns with the skinned
// trunk and whiskers. Submit those same layers in paint order, then transfer
// the finished transparent image from WebGL to Canvas2D once per pose.
export function batchDragonLayers(creature){
  const draw=creature.draw.bind(creature),dispose=creature.dispose.bind(creature);
  const before=creature.layers.filter(layer=>(layer.order??0)<creature.bodyOrder);
  const after=creature.layers.filter(layer=>(layer.order??0)>=creature.bodyOrder);
  const ordered=[...before,null,...after],rigid=new Map();
  let available=true;
  function quad(layer,Surface){
    let entry=rigid.get(layer);
    if(!entry){
      const w=layer.image.width,h=layer.image.height;
      const vertices=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
      const mesh={vertices,triangles:[[0,1,2],[0,2,3]],activeIndices:[0,1,2,3]};
      const corners=vertices.map(p=>({x:p.x+layer.bounds.x-layer.pivot[0],y:p.y+layer.bounds.y-layer.pivot[1]}));
      entry={command:{surface:new Surface(layer.image,mesh),vertices:vertices.map(()=>({x:0,y:0})),opacity:1},corners};
      rigid.set(layer,entry);
    }
    const m=creature.layerTransform(layer),cmd=entry.command;
    for(let i=0;i<4;i++){
      const p=entry.corners[i],v=cmd.vertices[i];
      v.x=m.x+m.a*p.x+m.c*p.y;v.y=m.y+m.b*p.x+m.d*p.y;
    }
    cmd.opacity=m.opacity;return cmd;
  }
  creature.draw=function(ctx,options){
    if(!available||this.disposed||this.mode==='rest'||options?.debug||ctx.globalAlpha!==1||
       ctx.globalCompositeOperation!=='source-over')return draw(ctx,options);
    const body=this.meshCommand(),Surface=body.surface?.constructor;
    if(Surface?.drawBatchTo){
      try{
        const commands=ordered.map(layer=>!layer?body:layer.finMesh?this.meshCommand(layer):quad(layer,Surface));
        if(commands.every(cmd=>cmd.surface)){
          this.renderStats=Surface.drawBatchTo(ctx,commands);return;
        }
      }catch(error){console.warn('Dragon uses the original layer renderer',error);}
    }
    available=false;return draw(ctx,options);
  };
  creature.dispose=function(){
    for(const entry of rigid.values())entry.command.surface.dispose();
    rigid.clear();dispose();
  };
}
