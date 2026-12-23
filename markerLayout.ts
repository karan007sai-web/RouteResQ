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
  const width=depth?36:world?30:38;
  for(let i=0;i<markers.length;i++) for(let j=i+1;j<markers.length;j++){
    const a=markers[i], b=markers[j];
    if(a.dx*b.dx+a.dy*b.dy>-.85) continue;
    const x=b.x-a.x,y=b.y-a.y;
    const lateral=x*a.dy-y*a.dx;
    if(Math.abs(lateral)>=width) continue;
    // Include one update of travel so interpolated markers also pass cleanly.
    const along=Math.abs(x*a.dx+y*a.dy);
    const weight=Math.min(1,(110+a.travel+b.travel-along)/38);
    if(weight<=0) continue;
    const shift=(width+lateral)*weight/2;
    a.offset=Math.max(a.offset,shift);
    b.offset=Math.max(b.offset,shift);
  }
  return markers.map(m=>({
    x:m.x+m.dy*m.offset,y:m.y-m.dx*m.offset,angle:m.angle,
    labelBelow:m.offset>0 && (Math.abs(m.dx)>.2?m.dx<0:m.dy>0)
  }));
}
