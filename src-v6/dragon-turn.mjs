// Both the live rig and the light silhouette steer with the same limits.
export function dragonYawRate(error,previous,dt){
  return smoothYawRate(error,previous,dt,4.2,6.3,20,40);
}
// The simulation has already limited player yaw. Spread its actual change
// over the rendered frame's substeps; do not add a second steering spring.
// Bound exceptional jumps (a skipped frame or a reset) in both renderers.
export function playerYawRate(species,delta,dt){
  const limit=species==='dragon'?7:9;
  return dt>0?Math.max(-limit,Math.min(limit,delta/dt)):0;
}
// Near the antipode the neck and partial-stick thrust must both continue
// around the chosen side. Unwrap instead of reflecting the target angle.
export function directedTurn(error,previous){
  if(Math.abs(error)>Math.PI-.16&&Math.abs(previous)>.12&&previous*error<0)
    return error+Math.sign(previous)*2*Math.PI;
  return error;
}
export function smoothYawRate(error,previous,dt,limit,response,easing,acceleration){
  error=directedTurn(error,previous);
  const desired=Math.max(-limit,Math.min(limit,error*response));
  const change=(desired-previous)*(-Math.expm1(-dt*easing));
  const maxChange=dt*acceleration;
  return previous+Math.max(-maxChange,Math.min(maxChange,change));
}
