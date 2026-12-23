type Car = {pos:number[], heading:number, speed:number};
type Project = (x:number,y:number)=>number[];

// Project the direction too, so passing lanes rotate with the map camera.
export function markerLayout(cars: Car[], project: Project, world: boolean, depth=false) {
  const markers = cars.map(v=>{
    const [x,y]=project(v.pos[0],v.pos[1]);
    const a=v.heading*Math.PI/180;
    const [u,w]=project(v.pos[0]+.1*Math.sin(a),v.pos[1]+.1*Math.cos(a));
    const len=Math.hypot(u-x,w-y)||1;
    return {x,y,dx:(u-x)/len,dy:(w-y)/len,angle:Math.atan2(u-x,y-w)*180/Math.PI,
      travel:len*v.speed/54,offset:0};
  });
  const width=depth?20:world?16:20;
  for(let i=0;i<markers.length;i++) for(let j=i+1;j<markers.length;j++){
    const a=markers[i], b=markers[j];
    if(a.dx*b.dx+a.dy*b.dy>-.85) continue;
    const x=b.x-a.x,y=b.y-a.y;
    const lateral=x*a.dy-y*a.dx;
    if(Math.abs(lateral)>=width) continue;
    // Include one update of travel so interpolated markers also pass cleanly.
    const along=Math.abs(x*a.dx+y*a.dy);
    const weight=Math.min(1,(72+a.travel+b.travel-along)/30);
    if(weight<=0) continue;
    // Preserve existing lateral ordering on nearby parallel roads.
    const shift=(lateral>2 ? -(width-lateral) : width+lateral)*weight/2;
    if(Math.abs(shift)>Math.abs(a.offset)) a.offset=shift;
    if(Math.abs(shift)>Math.abs(b.offset)) b.offset=shift;
  }
  return markers.map(m=>({
    x:m.x+m.dy*m.offset,y:m.y-m.dx*m.offset,angle:m.angle,
    compact:m.offset!==0,
    labelBelow:m.offset!==0 && (Math.abs(m.dx)>.2?m.dx<0:m.dy>0)
  }));
}

// Interpolate in road coordinates so a corner is never cut by a screen tween.
export function routeMotion(start:number[], corners:number[][], end:number[], heading:number) {
  const points=[start,...corners,end];
  const segments=points.slice(1).map((b,i)=>{
    const a=points[i], dx=b[0]-a[0], dy=b[1]-a[1];
    return {a,dx,dy,length:Math.hypot(dx,dy),bearing:(Math.atan2(dx,dy)*180/Math.PI+360)%360};
  }).filter(s=>s.length>1e-8);
  const distance=segments.reduce((total,s)=>total+s.length,0);
  return (fraction:number)=>{
    let remaining=Math.max(0,fraction)*distance;
    for(const s of segments){
      if(remaining<s.length){
        const t=remaining/s.length;
        return {pos:[s.a[0]+s.dx*t,s.a[1]+s.dy*t],heading:s.bearing};
      }
      remaining-=s.length;
    }
    return {pos:end,heading:segments.at(-1)?.bearing??heading};
  };
}
