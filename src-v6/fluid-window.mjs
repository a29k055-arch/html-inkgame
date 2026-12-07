import {installDragonWake} from './dragon-wake.mjs';

// V6-only presentation of the original V5 density/velocity field. The solver,
// material and living silhouette emission remain unchanged. A finite fluid
// window must fade to transparent before it can be deposited on world paper.
const vertex=`#version 300 es
layout(location=0) in vec2 a; out vec2 uv;
void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
const display=`#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D field,velocity;
uniform vec2 texel,feather,nearPoint,dropScale,dropShift;
uniform float dt,aspect,nearRadius,nearEnabled,bodyInk;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float sampleInk(vec2 p){return texture(field,clamp(p,texel*.5,1.-texel*.5)).z;}
void main(){
  vec2 p=uv;
  if(dropScale.x!=1. || dropScale.y!=1.){
    // Map the pressed body back to its undisturbed density. Fade to identity
    // outside the drop so old pigment stays fixed in world space.
    vec2 radius=nearRadius*.4*vec2(1./aspect,1.);
    vec2 offset=(uv-nearPoint)/radius;
    vec2 unstretched=(offset-dropShift)/dropScale;
    p+=(unstretched-offset)*radius*(1.-smoothstep(1.45,6.25,dot(offset,offset)));
  }
  vec2 renderUV=p-texture(velocity,p).xy*texel*dt;
  float d=max(0.,sampleInk(renderUV));vec2 e=texel*1.3;
  float edge=abs(sampleInk(p+vec2(e.x,0.))-sampleInk(p-vec2(e.x,0.)))+
             abs(sampleInk(p+vec2(0.,e.y))-sampleInk(p-vec2(0.,e.y)));
  // V5's material-mode wet optics, with native bilinear filtering on RGBA16F.
  float film=smoothstep(.025,.17,d),rim=exp(-pow((d-.48)*2.8,2.))*edge*.6;
  float a=clamp((1.-exp(-d*1.65))*film+rim,0.,.985);
  float tone=.045+exp(-d*2.5)*.14;
  vec2 distanceToEdge=min(uv,1.-uv);
  vec2 fade=smoothstep(vec2(0.),feather,distanceToEdge);
  a*=fade.x*fade.y;
  // Previous presentation drew the .55-opacity full wake, then a second
  // feathered raw-density patch at the body. Compose equivalent alpha in one
  // shader so a second Canvas/WebGL transfer cannot lag behind the swimmer.
  vec2 q=p-nearPoint;q.x*=aspect;
  float t=length(q)/max(.00001,nearRadius);
  float m=t<.38?1.:t<.69?mix(1.,.32,(t-.38)/.31):.32*(1.-clamp((t-.69)/.31,0.,1.));
  float wash=a*.55;
  float alpha=wash+m*nearEnabled*a*(1.-wash);
  // The short wake diffuses quickly on the mobile grid. Give the interior
  // of the living drop its own pigment, feathering it into the simulated rim.
  float core=bodyInk*.96*(1.-smoothstep(.26,.4,t))*fade.x*fade.y;
  o=vec4(vec3(mix(tone,min(tone,.072),core)),alpha+core*(1.-alpha));
}`;
const reproject=`#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D field;
uniform vec2 texel,imageScale,point,feather;
uniform float amount;
void main(){
  vec2 q=uv*imageScale+point;
  vec2 fade=smoothstep(vec2(0.),feather,min(q,1.-q));
  vec4 value=texture(field,clamp(q,texel*.5,1.-texel*.5))*fade.x*fade.y;
  value.xy*=amount;o=value;
}`;

const normalScale=[1,1],normalShift=[0,0];
export function installPondDisplay(fluid,shortWake){
  const g=fluid.gl;
  function compile(source){
    const p=g.createProgram(),v=g.createShader(g.VERTEX_SHADER),f=g.createShader(g.FRAGMENT_SHADER);
    try{
      g.shaderSource(v,vertex);g.compileShader(v);g.shaderSource(f,source);g.compileShader(f);
      if(!g.getShaderParameter(v,g.COMPILE_STATUS)||!g.getShaderParameter(f,g.COMPILE_STATUS))
        throw Error(g.getShaderInfoLog(v)||g.getShaderInfoLog(f));
      g.attachShader(p,v);g.attachShader(p,f);g.linkProgram(p);
      if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
      return p;
    }catch(error){g.deleteProgram(p);throw error;}
    finally{g.deleteShader(v);g.deleteShader(f);}
  }
  const show=compile(display);
  let move;
  try{move=compile(reproject);}catch(error){g.deleteProgram(show);throw error;}
  try{installDragonWake(fluid,compile);}catch(error){console.warn('Dragon uses the native shape shader',error);}
  const sampler=g.createSampler();
  g.samplerParameteri(sampler,g.TEXTURE_MIN_FILTER,g.LINEAR);
  g.samplerParameteri(sampler,g.TEXTURE_MAG_FILTER,g.LINEAR);
  g.samplerParameteri(sampler,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
  g.samplerParameteri(sampler,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
  for(const [name,p] of [['display',show],['reproject',move]]){
    g.deleteProgram(fluid.programs[name]);fluid.programs[name]=p;fluid.uniforms[name]={};
  }
  const pass=fluid.pass.bind(fluid),dispose=fluid.dispose.bind(fluid);
  fluid.pass=(name,target,uniforms={})=>{
    if(name!=='display'&&name!=='reproject')return pass(name,target,uniforms);
    // These two native passes bind `field` first (texture unit 0); let the
    // GPU interpolate its half-float texture without affecting solver reads.
    g.bindSampler(0,sampler);
    try{
      const aspect=fluid.aspect,base=name==='display'?.14:.055;
      const feather=[base*Math.min(1,1/aspect),base*Math.min(1,aspect)];
      return pass(name,target,{...uniforms,feather,
        ...(name==='display'?{nearPoint:fluid.solidCore?.point||[.5,.5],nearRadius:(fluid.solidCore?.radius||.001)*2.5,
          dropScale:fluid.bankSqueeze?.scale??normalScale,dropShift:fluid.bankSqueeze?.shift??normalShift,
          nearEnabled:shortWake?0:1,bodyInk:shortWake&&!fluid.livingForm&&fluid.solidCore?.radius>0?1:0}:{})});
    }finally{g.bindSampler(0,null);}
  };
  fluid.dispose=()=>{g.deleteSampler(sampler);dispose();};
}
