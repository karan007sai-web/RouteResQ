import type { Map as GLMap } from "maplibre-gl";

export type Center = [number, number];
export const cities: Record<string,Center> = {
  Bengaluru:[77.59,12.97],Mumbai:[72.835,19.059],Delhi:[77.2167,28.6315],
  Chennai:[80.2707,13.0827],Hyderabad:[78.4867,17.385],Mysuru:[76.6394,12.2958],
  Pune:[73.8567,18.5204],Kolkata:[88.3639,22.5726],Kochi:[76.292,9.981],
  Jaipur:[75.81,26.915],Ahmedabad:[72.5714,23.0225],Goa:[73.828,15.497],
  Paris:[2.3522,48.8566],Tokyo:[139.6917,35.6895],"New York":[-74.006,40.7128]
};
const classes = new Set(["motorway","trunk","primary","secondary","tertiary","minor","service","residential","unclassified","living_street"]);
export function readStreets(map:GLMap, center:Center) {
  const layer=map.getStyle().layers.find(l=>"source-layer" in l && l["source-layer"]==="transportation" && l.type==="line");
  if(!layer || !("source" in layer)) return [];
  const features=map.querySourceFeatures(layer.source,{sourceLayer:"transportation"});
  const scale=111320*Math.cos(center[1]*Math.PI/180);
  const separated=new Set<number[]>();
  const edges=new Map<string,number[]>();
  for(const f of features){
    if(!classes.has(f.properties.class) || f.properties.brunnel==="tunnel") continue;
    const g=f.geometry;
    const paths=g.type==="LineString"?[g.coordinates]:g.type==="MultiLineString"?g.coordinates:[];
    for(const line of paths){
      let prev:number[]|undefined;
      for(const [lng,lat] of line){
        const x=Math.round((lng-center[0])*scale),y=Math.round((lat-center[1])*111000);
        if(Math.abs(x)>810 || Math.abs(y)>490){prev=undefined;continue;}
        if(prev && (prev[0]!==x || prev[1]!==y)){
          const a=prev.join(","),b=x+","+y;
          const segment=[...prev,x,y];
          if(f.properties.brunnel==="bridge" || Number(f.properties.layer) ||
            ["motorway","trunk"].includes(f.properties.class)) separated.add(segment);
          edges.set(a<b?a+"|"+b:b+"|"+a,segment);
        }
        prev=[x,y];
      }
    }
  }
  return junctions(Array.from(edges.values()).sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1])).slice(0,2400),separated);
}

// Vector tiles can omit nodes at crossings. Split ordinary surface roads
// once on deployment, using spatial buckets to limit comparisons.
export function junctions(lines:number[][], separated:Set<number[]>) {
  const bins=new Map<string,number[]>();
  const cuts=lines.map(([x,y,u,v])=>[[0,x,y],[1,u,v]]);
  lines.forEach((line,i)=>{
    if(separated.has(line)) return;
    const [x,y,u,v]=line, dx=u-x,dy=v-y;
    const seen=new Set<number>();
    for(let a=Math.floor(Math.min(x,u)/80);a<=Math.floor(Math.max(x,u)/80);a++){
      for(let b=Math.floor(Math.min(y,v)/80);b<=Math.floor(Math.max(y,v)/80);b++){
        const key=a+","+b, bucket=bins.get(key)??[];
        for(const j of bucket){
          if(seen.has(j)) continue;
          seen.add(j);
          const [p,q,r,s]=lines[j],ex=r-p,ey=s-q;
          const det=dx*ey-dy*ex;
          if(!det) continue;
          const t=((p-x)*ey-(q-y)*ex)/det;
          const h=((p-x)*dy-(q-y)*dx)/det;
          if(t<0||t>1||h<0||h>1) continue;
          const xx=Math.round(x+t*dx),yy=Math.round(y+t*dy);
          if(t>0&&t<1) cuts[i].push([t,xx,yy]);
          if(h>0&&h<1) cuts[j].push([h,xx,yy]);
        }
        bucket.push(i);
        bins.set(key,bucket);
      }
    }
  });
  const result:number[][]=[];
  for(const stops of cuts){
    stops.sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<stops.length;i++){
      const [,x,y]=stops[i-1], [,u,v]=stops[i];
      if(x!==u||y!==v) result.push([x,y,u,v]);
      if(result.length===2400) return result;
    }
  }
  return result;
}
