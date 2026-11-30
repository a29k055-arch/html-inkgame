// Both the live rig and the light silhouette steer with the same limits.
export function dragonYawRate(error,previous,dt){
  // At the antipode, small fluctuations in the target must not flip which
  // way the neck takes an already-started U-turn.
  if(Math.abs(error)>Math.PI-.16&&Math.abs(previous)>.12){
    error=Math.sign(previous)*Math.abs(error);
  }
  const desired=Math.max(-4.2,Math.min(4.2,error*6.3));
  const change=(desired-previous)*(-Math.expm1(-dt*13));
  const maxChange=dt*40;
  return previous+Math.max(-maxChange,Math.min(maxChange,change));
}
