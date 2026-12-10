// Both the live rig and the light silhouette steer with the same limits.
export function dragonYawRate(error,previous,dt){
  return smoothYawRate(error,previous,dt,4.2,6.3,13,40);
}
// Shared bounded yaw: maintain the chosen side of a near-180-degree turn,
// then ease angular acceleration without slowing down an ordinary turn.
export function smoothYawRate(error,previous,dt,limit,response,easing,acceleration){
  // At the antipode, small fluctuations in the target must not flip which
  // way the neck takes an already-started U-turn.
  if(Math.abs(error)>Math.PI-.16&&Math.abs(previous)>.12){
    error=Math.sign(previous)*Math.abs(error);
  }
  const desired=Math.max(-limit,Math.min(limit,error*response));
  const change=(desired-previous)*(-Math.expm1(-dt*easing));
  const maxChange=dt*acceleration;
  return previous+Math.max(-maxChange,Math.min(maxChange,change));
}
