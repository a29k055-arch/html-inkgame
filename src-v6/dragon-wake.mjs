// Each group covers two neighbouring pairs of emitters on the articulated
// spine. The previous position is included so a fast turn keeps its wet sweep.
const GROUP_SIZE=4;
export function dragonWakeBounds(anchors,previous,camera,aspect,bounds){
  const count=Math.min(32,anchors.length);
  const sx=camera.scale/camera.width,sy=camera.scale/camera.height;
  for(let start=0;start<count;start+=GROUP_SIZE){
    let left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity;
    for(let i=start;i<Math.min(start+GROUP_SIZE,count);i++){
      const a=anchors[i],b=previous[i]||a;
      const r=Math.max(.000001,a.radius*sy)*9+.00001;
      const x=(a.x-camera.x)*sx,y=1-(a.y-camera.y)*sy;
      const px=(b.x-camera.x)*sx,py=1-(b.y-camera.y)*sy;
      left=Math.min(left,x-r/aspect,px-r/aspect);right=Math.max(right,x+r/aspect,px+r/aspect);
      bottom=Math.min(bottom,y-r,py-r);top=Math.max(top,y+r,py+r);
    }
    bounds[start]=left;bounds[start+1]=bottom;bounds[start+2]=right;bounds[start+3]=top;
  }
  return bounds;
}

const fragment=`#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D field,density;
uniform vec4 anchors[32],drifts[32],groupBounds[8],wakeBounds;
uniform vec2 previousPoints[32],texel,worldOrigin,worldExtent;
uniform int count;
uniform float aspect,dt,velocityMode,activity;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
  vec4 old=texture(field,uv);
  vec2 world=worldOrigin+vec2(uv.x,1.-uv.y)*worldExtent;
  bool velocity=velocityMode>.5,hasPaper=false;
  float paper=0.,pigment=0.,nearBody=0.,total=0.,wetWidth=0.;
  vec2 carried=vec2(0.);
  if(all(greaterThanEqual(uv,wakeBounds.xy))&&all(lessThanEqual(uv,wakeBounds.zw)))
  for(int group=0;group<8;group++){
    int start=group*4;
    if(start>=count)break;
    vec4 b=groupBounds[group];
    if(any(lessThan(uv,b.xy))||any(greaterThan(uv,b.zw)))continue;
    for(int j=0;j<4;j++){
      int i=start+j;
      if(i>=count)break;
      if(velocity&&(i/2)%2!=0)continue;
      vec2 d=uv-anchors[i].xy,path=previousPoints[i]-anchors[i].xy;
      d.x*=aspect;path.x*=aspect;
      d-=path*clamp(dot(d,path)/max(dot(path,path),.00000001),0.,1.);
      float r=max(anchors[i].z,.000001),d2=dot(d,d)/(r*r);
      if(d2>81.)continue;
      float weight=exp(-d2);
      if(!velocity){nearBody=max(nearBody,exp(-d2/6.25));pigment+=weight*anchors[i].w;continue;}
      if(!hasPaper){paper=.6*noise(world*.045)+.4*noise(world*.113+vec2(17.,9.));hasPaper=true;}
      total+=weight;wetWidth+=weight*r;
      vec2 shear=vec2(-d.y/aspect,d.x)/texel*(i%2==0?-1.:1.)*.7*(.4+paper)*activity;
      carried+=weight*(drifts[i].xy+drifts[i].zw*(.3+.7*paper)+shear);
    }
  }
  if(velocity){
    if(total>0.){
      float wet=max(smoothstep(.015,.5,texture(density,uv).z),.06*activity);
      vec2 target=carried/max(total,.00001);
      old.xy+=(target-old.xy)*min(1.,dt*4.)*wet*min(1.,total);
      vec2 n=world*.10;
      vec2 curl=vec2(noise(n+vec2(0.,.16))-noise(n-vec2(0.,.16)),-noise(n+vec2(.16,0.))+noise(n-vec2(.16,0.)));
      old.xy+=curl*dt*(wetWidth/max(total,.00001))/texel.y*18.*activity*min(1.,total);
    }
    old.xy=clamp(old.xy,vec2(-650.),vec2(650.));
  }else{
    if(pigment>0.){paper=.6*noise(world*.045)+.4*noise(world*.113+vec2(17.,9.));pigment*=.58+.65*paper;}
    float outside=1.-nearBody,dense=smoothstep(.7,2.8,old.z);
    float dilute=(texture(field,uv+vec2(texel.x,0.)).z+texture(field,uv-vec2(texel.x,0.)).z+
                  texture(field,uv+vec2(0.,texel.y)).z+texture(field,uv-vec2(0.,texel.y)).z)*.25;
    old.z=mix(old.z,dilute,min(1.,dt*.8*outside));
    old.z*=exp(-dt*outside*(.20+dense*.95+(1.-activity)*.8));old.z+=dt*pigment;
  }
  o=old;
}`;

export function installDragonWake(fluid,compile){
  const g=fluid.gl,program=compile(fragment),bounds=new Float32Array(32);
  const uniforms={};
  for(const name of ['field','density','anchors[0]','drifts[0]','previousPoints[0]','count','aspect',
    'dt','velocityMode','activity','texel','worldOrigin','worldExtent','groupBounds[0]','wakeBounds']){
    uniforms[name]=g.getUniformLocation(program,name);
  }
  const feed=fluid.feedLivingShape.bind(fluid),dispose=fluid.dispose.bind(fluid);
  fluid.feedLivingShape=(anchors,options)=>{
    // The first native feed prepares the original shared buffers if needed.
    if(fluid.livingForm!=='dragon'||!fluid.livingShapeProgram)return feed(anchors,options);
    const native=fluid.livingShapeProgram,locations=fluid.livingShapeUniforms;
    g.useProgram(program);
    dragonWakeBounds(anchors,options.previous||[],options.camera,fluid.aspect,bounds);
    let left=1,bottom=1,right=0,top=0;
    for(let i=0;i<Math.min(32,anchors.length);i+=GROUP_SIZE){
      left=Math.min(left,bounds[i]);bottom=Math.min(bottom,bounds[i+1]);
      right=Math.max(right,bounds[i+2]);top=Math.max(top,bounds[i+3]);
    }
    g.uniform4fv(uniforms['groupBounds[0]'],bounds);
    g.uniform4f(uniforms.wakeBounds,left,bottom,right,top);
    fluid.livingShapeProgram=program;fluid.livingShapeUniforms=uniforms;
    try{return feed(anchors,options);}
    finally{fluid.livingShapeProgram=native;fluid.livingShapeUniforms=locations;}
  };
  fluid.dispose=()=>{g.deleteProgram(program);dispose();};
}
