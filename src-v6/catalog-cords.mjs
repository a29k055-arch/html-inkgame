// Keep both ropes attached to the rendered edges of the V6 slats. The shared
// scroll's drag/inertia remains untouched; V6 uses CSS for its slat motion.
export function bindCatalogueCords(viewport,buttons){
  const track=viewport.querySelector('.bamboo-level-track');
  const cords=track.querySelector('.bamboo-level-cords');
  const paths=[...cords.querySelectorAll('path')];
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let frame=0,deadline=0;
  const number=n=>Math.round(n*100)/100;

  function draw(){
    const rect=track.getBoundingClientRect();
    if(rect.width<1||rect.height<1)return false;
    cords.setAttribute('viewBox',`0 0 ${rect.width} ${rect.height}`);
    const slats=buttons.map(button=>{
      const b=button.getBoundingClientRect();
      return {x:b.left-rect.left,y:b.top-rect.top,w:b.width,h:b.height};
    });
    const first=slats[0],last=slats.at(-1);
    // Using transformed rectangles makes hover scaling, the selection lift,
    // and a return from the preview share exactly the slat's real trajectory.
    [0.085,0.912].forEach((fraction,i)=>{
      const points=[
        {x:first.x,y:first.y+first.h*fraction},
        ...slats.map(p=>({x:p.x+p.w/2,y:p.y+p.h*fraction})),
        {x:last.x+last.w,y:last.y+last.h*fraction}
      ];
      let path=`M ${number(points[0].x)} ${number(points[0].y)}`;
      for(let j=1;j<points.length;j++){
        const a=points[j-1],b=points[j],dx=(b.x-a.x)*.40;
        path+=` C ${number(a.x+dx)} ${number(a.y)} ${number(b.x-dx)} ${number(b.y)} ${number(b.x)} ${number(b.y)}`;
      }
      paths[i*2].setAttribute('d',path);
      paths[i*2+1].setAttribute('d',path);
    });
    return true;
  }
  function tick(now){
    frame=0;
    if(draw()&&!reduced.matches&&now<deadline)frame=requestAnimationFrame(tick);
  }
  function sync(animate=false){
    deadline=Math.max(deadline,performance.now()+(animate?260:0));
    if(!frame)frame=requestAnimationFrame(tick);
  }
  new ResizeObserver(()=>sync()).observe(track);
  new MutationObserver(()=>sync(true)).observe(track,{subtree:true,attributes:true,attributeFilter:['aria-pressed']});
  for(const event of ['transitionrun','transitionend','transitioncancel']){
    track.addEventListener(event,e=>{
      if(e.propertyName==='transform'&&e.target.classList.contains('bamboo-level'))sync(event==='transitionrun');
    });
  }
  sync();
}
