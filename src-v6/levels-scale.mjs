// Ink mass measures area. The opening body has a diameter of 58.8 world units.
export const START_MASS=216;
export const inkBudgetScale=START_MASS/156;
export const rivalMass=value=>Math.round(value*1.45*inkBudgetScale);

// Camera framing and the size limit for swimming animals use the same
// short-side distance. Two upward wheel notches define the default zoom.
export const wheelZoomFactor=delta=>Math.exp(-Math.max(-360,Math.min(delta,360))*.0016);
const followZoom=wheelZoomFactor(-2*120);
export const openingSpan=radius=>Math.max(414,radius*10.5)/followZoom;
