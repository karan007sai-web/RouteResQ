import type { State } from "./main";

// Keep a bounded rolling window. API responses are immutable snapshots.
export function record(frames: State[], next: State, restart=false) {
  const last = frames.at(-1);
  if (restart || (last && (next.t < last.t || next.city !== last.city ||
      next.vehicles.length !== last.vehicles.length ||
      next.center.some((x,i)=>x!==last.center[i])))) frames.length=0;
  if (frames.at(-1)?.t===next.t) frames.pop();
  frames.push(next);
  while (frames.length>31 || frames[0].t<next.t-30) frames.shift();
}

export function incidentStart(frames: State[]) {
  for(let i=frames.length-1;i>0;i--){
    if(frames[i].vehicles.some((v,j)=>v.dr && !frames[i-1].vehicles[j].dr))
      return Math.max(0,i-3);
  }
  return 0;
}
