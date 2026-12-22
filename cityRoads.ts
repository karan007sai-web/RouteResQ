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
          edges.set(a<b?a+"|"+b:b+"|"+a,[...prev,x,y]);
        }
        prev=[x,y];
      }
    }
  }
  return Array.from(edges.values()).sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1])).slice(0,2400);
}
