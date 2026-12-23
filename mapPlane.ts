// A pitched, flat Mercator map projects its ground plane by a homography.
// Sample four corners once per view instead of asking MapLibre to project
// every point of every route and risk polygon on every camera move.
type Point = {x:number;y:number};
type Project = (coord:[number,number])=>Point;
const north=(lat:number)=>Math.asinh(Math.tan(lat*Math.PI/180));

export function mapPlane([lng,lat]:number[],project:Project){
  const lonStep=150/(111320*Math.cos(lat*Math.PI/180)),latStep=150/111000;
  const direct=(x:number,y:number)=>{
    const p=project([lng+x*lonStep,lat+y*latStep]);
    return [p.x,p.y];
  };
  const a=direct(-6,-6), b=direct(6,-6), c=direct(6,6), d=direct(-6,6);
  const x1=b[0]-c[0], x2=d[0]-c[0], x3=a[0]-b[0]+c[0]-d[0];
  const y1=b[1]-c[1], y2=d[1]-c[1], y3=a[1]-b[1]+c[1]-d[1];
  const det=x1*y2-x2*y1;
  if(!Number.isFinite(det)||Math.abs(det)<1e-7) return direct;
  const g=(x3*y2-x2*y3)/det, h=(x1*y3-x3*y1)/det;
  const ax=b[0]*(1+g)-a[0],bx=d[0]*(1+h)-a[0];
  const ay=b[1]*(1+g)-a[1],by=d[1]*(1+h)-a[1];
  const south=north(lat-6*latStep), span=north(lat+6*latStep)-south;
  const fast=(x:number,y:number)=>{
    const u=(x+6)/12,v=(north(lat+y*latStep)-south)/span;
    const divisor=1+g*u+h*v;
    if(Math.abs(divisor)<1e-6) return direct(x,y);
    return [(ax*u+bx*v+a[0])/divisor,(ay*u+by*v+a[1])/divisor];
  };
  // Fall back when the camera crosses a projection discontinuity.
  const center=direct(0,0), check=fast(0,0);
  return Math.hypot(center[0]-check[0],center[1]-check[1])<.25 ? fast : direct;
}
