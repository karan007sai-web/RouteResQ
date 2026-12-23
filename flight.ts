import type { Map } from "maplibre-gl";

// Screen-relative flight follows the current bearing. Focus stays on the map.
export function flight(map: Map, depth: ()=>boolean) {
  const canvas = map.getCanvas();
  const held = new Set<string>();
  let frame = 0, last = 0;
  function move(now: number) {
    const dt = Math.min(0.05, (now-last)/1000);
    last = now;
    const axis = (a:string,b:string) => Number(held.has(a))-Number(held.has(b));
    const speed = dt*(held.has("shift") ? 780 : 320);
    const c = map.project(map.getCenter());
    const center = map.unproject([c.x+speed*axis("d","a"), c.y+speed*axis("s","w")]);
    map.jumpTo({center, bearing:map.getBearing()+dt*65*axis("e","q"),
      zoom:Math.min(19, Math.max(1,map.getZoom()+dt*1.6*axis("f","r"))),
      pitch:depth() ? Math.max(0,Math.min(60,map.getPitch()+dt*45*axis("i","k"))) : 0});
    frame = requestAnimationFrame(move);
  }
  function stop() {
    held.clear();
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function down(event:KeyboardEvent) {
    const key=event.key.toLowerCase();
    if(event.ctrlKey || event.altKey || event.metaKey || !["w","s","a","d","q","e","r","f","i","k","shift"].includes(key)) return;
    event.preventDefault();
    held.add(key);
    if(!frame && key!=="shift"){last=performance.now();frame=requestAnimationFrame(move);}
  }
  function up(event:KeyboardEvent) {
    held.delete(event.key.toLowerCase());
    if(!held.size || (held.size===1 && held.has("shift"))) stop();
  }
  canvas.addEventListener("keydown",down);
  canvas.addEventListener("keyup",up);
  canvas.addEventListener("blur",stop);
  window.addEventListener("blur",stop);
  return () => {
    stop();
    canvas.removeEventListener("keydown",down);
    canvas.removeEventListener("keyup",up);
    canvas.removeEventListener("blur",stop);
    window.removeEventListener("blur",stop);
  };
}
