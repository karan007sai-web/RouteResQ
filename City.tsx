import { apiFetch } from "./api";
import { mapPlane } from "./mapPlane";
import { drawVehicle } from "./vehicle3d";
import { markerLayout, routeMotion } from "./markerLayout";
import React, { useEffect, useRef, useState } from "react";
import {cities, readStreets, type Center} from "./cityRoads";
import { flight } from "./flight";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  Plus,
  Minus,
  LocateFixed,
  Expand,
  Shrink,
  MapPin,
  RotateCcw,
  RotateCw,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import type { State } from "./main";
type P = number[];
type Projection = (x: number, y: number) => P;
const districts: [string, number, number][] = [
  ["Vasanth Nagar", -5, 4.1],
  ["Shivaji Nagar", 3, 3.1],
  ["Gandhi Nagar", -5.9, 1.35],
  ["Cubbon Park", -0.9, 1.96],
  ["MG Road", 5.55, 1.38],
  ["Richmond Town", 1, -2.55],
  ["Shanti Nagar", -2, -3.1],
  ["Ashok Nagar", 6, -2.2],
];
const VehicleModel=React.memo(function VehicleModel({id,yaw,pitch}:{id:string;yaw:number;pitch:number}){
  const ref=useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(()=>{
    const ctx=ref.current?.getContext("2d");
    if(ctx) drawVehicle(ctx,id,yaw,pitch);
  },[id,yaw,pitch]);
  return <canvas ref={ref} width={104} height={104} aria-hidden style={{width:52,height:52,flex:"none",pointerEvents:"none"}}/>;
});

function VehicleArt({ id, angle }: { id: string; angle: number }) {
  const truck = id.startsWith("TRK"),
    med = id.startsWith("AMB");
  return (
    <svg
      className="car"
      width="30"
      height="48"
      viewBox="0 0 30 48"
      style={{ transform: "rotate(" + angle + "deg)" }}
      aria-hidden
    >
      {[2, 23].map((x) => (
        <g key={x} fill="#050b14">
          <rect x={x} y="9" width="5" height="9" rx="2" />
          <rect x={x} y="32" width="5" height="9" rx="2" />
        </g>
      ))}
      <rect
        x="5"
        y="2"
        width="20"
        height="43"
        rx={truck ? 3 : 6}
        stroke="#031427"
        strokeWidth="2"
        fill="currentColor"
      />
      <path fill="#0b1a2b" d="M6 10Q15 7 24 10L22 16H8Z" />
      <path d="M7 5h5m6 0h5" stroke="white" strokeWidth="3" />
      <path d="M6 42h5m8 0h5" stroke="#ff424c" strokeWidth="3" />
      {truck ? (
        <>
          <rect
            x="3"
            y="18"
            width="24"
            height="24"
            rx="2"
            fill="currentColor"
            stroke="#101a34"
            strokeWidth="2"
          />
          <path
            stroke="#c7dcff"
            strokeWidth="1.4"
            d="M8 21v18m5-18v18m5-18v18m4-18v18"
          />
        </>
      ) : med ? (
        <>
          <rect x="6" y="17" width="18" height="23" rx="2" fill="#f1faff" />
          <path stroke="#ee334c" strokeWidth="4" d="M15 23v12M9 29h12" />
          <path stroke="#f22e55" strokeWidth="3" d="M7 18h8" />
          <path stroke="#0377ff" strokeWidth="3" d="M15 18h8" />
        </>
      ) : (
        <path fill="#291f48" d="M6 18h2v13H6zm16 0h2v13h-2zM8 34h14v5H8z" />
      )}
    </svg>
  );
}
const colors = ["#23e1ff", "#788dff", "#23e1ff", "#788dff", "#bf87ff"];

function paint(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: Projection,
  depth: boolean,
  pitch: number,
) {
  let seed = 724;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const poly = (pts: P[], fill: string, stroke = "", width = 1) => {
    ctx.beginPath();
    pts.forEach(([x, y]) => ctx.lineTo(x, y));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  };
  const block = (x: number, y: number, a: number, b: number) => [
    p(x, y),
    p(x + a, y),
    p(x + a, y + b),
    p(x, y + b),
  ];
  ctx.fillStyle = "#091725";
  ctx.fillRect(0, 0, w, h);
  let towers: { pts: P[]; z: number; c: number }[] = [];
  for (let i = -19; i < 19; i++)
    for (let j = -16; j < 16; j++) {
      const [x, y] = p(i + 0.5, j + 0.5);
      if (x < -220 || x > w + 220 || y < -130 || y > h + 220) continue;
      seed = 724 + (i + 20) * 3719 + (j + 17) * 919;
      const park =
        (i === -3 && j === 1) ||
        (i === 2 && j === -2) ||
        (i === 5 && j === 2) ||
        (i === -6 && j === -2);
      const [bx,by]=p(i+.5,j+.5);
      const [cx,cy]=p(i+1,j+1);
      const margin=Math.hypot(cx-bx,cy-by)*3+50;
      if(bx < -margin || by < -margin || bx>w+margin || by>h+margin) continue;
      poly(
        block(i + 0.055, j + 0.055, 0.89, 0.89),
        park ? "#103337" : "#122335",
        "#345069",
        0.85,
      );
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          let u = i + 0.079 + a * 0.295,
            v = j + 0.079 + b * 0.295;
          let r = rnd(),
            z =
              (0.058 + Math.pow(r, 6) * 0.44) * (Math.abs(i) < 4 ? 1.35 : 0.8);
          if (park) {
            for (let k = 0; k < 12; k++)
              poly(
                block(u + rnd() * 0.24, v + rnd() * 0.24, 0.04, 0.05),
                k % 2 ? "#195053" : "#144245",
              );
          } else if (r > 0.07) {
            let pts = block(u, v, 0.15 + rnd() * 0.106, 0.14 + rnd() * 0.117);
            towers.push({ pts, z, c: Math.floor(rnd() * 4) });
            if (r < 0.42)
              towers.push({
                pts: block(u + 0.18, v + 0.14, 0.085, 0.12),
                z: z * 2,
                c: 1,
              });
          }
        }
    }
  for (let i = -15; i <= 15; i++) {
    for (let pts of [
      [p(-19, i), p(19, i)],
      [p(i, -16), p(i, 16)],
    ]) {
      poly(pts, "", i % 3 ? "#223b51" : "#385166", i % 3 ? 0.85 : 2);
    }
  }
  // Curving elevated ring road
  const ring = Array.from({ length: 161 }, (_, k) =>
    p(
      -13 + k * 0.16,
      -3.6 + 0.9 * Math.sin(k * 0.115) + 0.018 * (k * 0.16 - 13) ** 2,
    ),
  );
  for (const [c, b] of [
    ["#071524", 13],
    ["#435970", 10],
    ["#14293c", 8],
    ["#33475b", 1],
  ] as const)
    poly(ring, "", c, b);
  towers.sort((a, b) => a.pts[0][1] - b.pts[0][1]);
  towers.forEach(({ pts, z, c }) => {
    let unit = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) * 5;
    let height = depth ? unit * z * Math.sin((pitch * Math.PI) / 180) * 1.4 : 0;
    let roof = pts.map(([x, y]) => [x, y - height]);
    if (depth)
      for (let [a, b] of [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 0],
      ]) {
        if (pts[a][0] >= pts[b][0]) continue;
        poly(
          [pts[a], pts[b], roof[b], roof[a]],
          a === 1 ? "#0a1726" : "#112337",
          "#253c52",
          0.55,
        );
        for (let k = 3; k < height; k += Math.max(3.6,height/10))
          poly(
            [a, b].map((t) => [pts[t][0], pts[t][1] - k]),
            "",
            k % 2 > 1 ? "#244360" : "#1b324b",
            0.65,
          );
      }
    poly(
      roof,
      ["#20364d", "#1d3248", "#283f56", "#172d43"][c],
      "#375169",
      0.65,
    );
    if (height > 12)
      poly(
        roof.map(([x, y]) => [
          x * 0.55 + roof.reduce((s, t) => s + t[0], 0) * 0.1125,
          y * 0.55 + roof.reduce((s, t) => s + t[1], 0) * 0.1125,
        ]),
        "#1a3045",
      );
  });
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#041120af");
  g.addColorStop(0.32, "#07122511");
  g.addColorStop(0.77, "#07122511");
  g.addColorStop(1, "#041120a0");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
// Only the markers animate between sensor ticks. Map geometry stays cached.
function MovingFleet({s,project,world,depth,focus,replay,pick}:{
  s:State;project:{p:Projection;pitch:number;bearing:number};world:boolean;
  depth:boolean;focus:number;replay:boolean;pick:(i:number)=>void
}){
  const previous=useRef(s);
  const [cars,setCars]=useState(s.vehicles);
  React.useLayoutEffect(()=>{
    const last=previous.current;
    previous.current=s;
    if(replay || s.paused || s.t!==last.t+1 || s.city!==last.city ||
       s.vehicles.length!==last.vehicles.length || s.center.some((x,i)=>x!==last.center[i]) ||
       window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      setCars(s.vehicles);
      return;
    }
    const paths=s.vehicles.map((v,i)=>routeMotion(last.vehicles[i].pos,v.crossed??[],v.pos,v.heading));
    const start=performance.now();
    let frame=0, painted=-Infinity;
    const render=(now:number)=>{
      const t=Math.min(1,(now-start)/1000);
      if(now-painted>=30 || t>=1){
        setCars(s.vehicles.map((v,i)=>({...v,...paths[i](t)})));
        painted=now;
      }
      if(t<1) frame=requestAnimationFrame(render);
    };
    frame=requestAnimationFrame(render);
    return ()=>cancelAnimationFrame(frame);
  },[s,replay]);
  const markers=markerLayout(cars,project.p,world,depth);
  return <>{cars.map((v, i) => {
            const {x,y,angle,labelBelow,compact} = markers[i];
            return (
              <button
                key={v.id}
                className={"marker "+(focus===i?"tracked":"")}
                onClick={() => {pick(i);}}
                style={{ transition:"none", left: x, top: y, color: v.dr ? "#ff596a" : (v.id.startsWith("AMB") ? colors[0] : v.id.startsWith("TRK") ? colors[1] : colors[4]) }}
              >
                <b style={labelBelow?{top:48,bottom:"auto"}:undefined}>{v.id}</b>
                <span style={{display:"flex",transform:compact?"scale(.52)":"none",transition:"transform .15s"}}>
                {depth && project ? <VehicleModel id={v.id}
                  yaw={Math.round((v.heading+(world?-1:1)*project.bearing)/2)*2}
                  pitch={Math.round(project.pitch)}/> : <VehicleArt id={v.id} angle={angle}/>}</span>
              </button>
            );
          })}</>;
}

export function City({ s, select, update, replay }: { replay:boolean; s: State; select: (i: number) => void; update:(s:State)=>void }) {
  const origin=useRef<Center>(s.center);
  const [loading,setLoading]=useState("");
  const [retry,setRetry]=useState(false);
  const pending=useRef(0);
  const [following,follow]=useState(false);
  const current=useRef(s);
  current.current=s;
  const [focus,setFocus]=useState(0);
  async function deploy(city:string, center:Center, fly=true){
    const map=camera.current;
    if(!map) return;
    const id=++pending.current;
    setLoading(city);
    setNotice("");
    setRetry(false);
    follow(false);
    try {
      if(fly) {
        map.stop();
        map.easeTo({center,zoom:14.65,pitch:depth?42:0,bearing:0,duration:650});
      }
      for(let attempt=0;attempt<40;attempt++){
        await new Promise(resolve=>setTimeout(resolve,350));
        if(id!==pending.current || map!==camera.current) return;
        if(map.isMoving() || !map.isStyleLoaded() || (!map.areTilesLoaded() && attempt<12)) continue;
        const edges=readStreets(map,center);
        if(edges.length<3) continue;
        const response=await apiFetch("streets",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({city,center,edges})});
        if(!response.ok) throw Error();
        const next:State=await response.json();
        if(id!==pending.current) return;
        origin.current=next.center;
        update(next);
        setFocus(0);
        map.easeTo({center,zoom:Math.max(12.7,Math.log2(40075016*Math.cos(center[1]*Math.PI/180)/512*Math.min(map.getContainer().clientWidth/2050,map.getContainer().clientHeight/1450))),duration:450});
        return;
      }
      throw Error();
    } catch {
      if(id===pending.current) {
        setNotice("No connected roads here. Center on streets and retry.");
        setRetry(true);
      }
    } finally { if(id===pending.current) setLoading(""); }
  }
  async function useGrid(message=""){
    pending.current++;
    setLoading("");
    setRetry(false);
    setNotice(message);
    follow(false);
    setWorld(false);
    if(current.current.city) {
      try {
        const response=await apiFetch("grid",{method:"POST"});
        if(!response.ok) throw Error();
        update(await response.json());
      } catch {setNotice("Grid unavailable · Check connection");}
    }
  }
  const root = useRef<HTMLDivElement>(null),
    base = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const [world, setWorld] = useState(true);
  const [notice, setNotice] = useState("");
  const [help, setHelp] = useState(false);
  const camera = useRef<maplibregl.Map | null>(null);
  const saved = useRef<maplibregl.CameraOptions | null>(null);
  const [depth, setDepth] = useState(false),
    [full, setFull] = useState(false);
  const [project, setProject] = useState<{ p: Projection; pitch:number; bearing:number }>();
  const changeView=useRef<(enabled:boolean)=>void>(()=>{});
  const ctrl = useRef<(n: number) => void>(() => {});
  useEffect(() => {
    let tilted=depth;
    const center:Center = world ? origin.current : cities.Bengaluru;
    let disposed = false, buildingsReady = false, timer = 0;
    let detach = () => {};
    setProject(undefined);
    const fallback = () => {
      if(disposed || !world) return;
      void useGrid("Map unavailable · Offline grid");
    };
    let el = root.current!,
      canvas = base.current!,
      m: maplibregl.Map | undefined;
    let bearing = tilted ? 15 : 0,
      pitch = tilted ? 46 : 0,
      frame = 0;
    let dx = 0,
      dy = 0,
      scale = 1,
      drag: P | undefined;
    const zoom = () =>
      Math.log2(
        ((40075016 * Math.cos((center[1] * Math.PI) / 180)) / 512 / 150) *
          Math.min(el.clientWidth / 12.6, el.clientHeight / 8.6),
      );
    let hold = 0;
    const draw = () => {
      el.classList.add("adjusting");
      clearTimeout(hold);
      hold = window.setTimeout(() => el.classList.remove("adjusting"), 140);
      if(m){
        const p=mapPlane(origin.current,coord=>m!.project(coord));
        setProject({p,pitch:m.getPitch(),bearing:m.getBearing()});
        return;
      }
      const w = el.clientWidth,
        h = el.clientHeight,
        dpr = Math.min(1.5, devicePixelRatio);
      if(canvas.width!==Math.floor(w*dpr)) canvas.width=w*dpr;
      if(canvas.height!==Math.floor(h*dpr)) canvas.height=h*dpr;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const size = Math.min(w / 12.6, h / 8.6) * scale;
      const rad = (bearing * Math.PI) / 180,
        cs = Math.cos(rad),
        sn = Math.sin(rad),
        tilt = (pitch * Math.PI) / 180;
      const p: Projection = (x,y) => {
            const v = (x * sn + y * cs) * size;
            const k = tilted
              ? 1 / (1 + Math.max(-0.65, (v / h) * 0.65 * Math.sin(tilt)))
              : 1;
            return [
              w / 2 + dx + (x * cs - y * sn) * size * k,
              h * 0.53 + dy - v * k * Math.cos(tilt),
            ];
          };
      paint(ctx, w, h, p, tilted, pitch);
      setProject({ p, pitch, bearing });
    };
    const home = () => {
      bearing = tilted ? 15 : 0;
      pitch = tilted ? 46 : 0;
      dx = dy = 0;
      scale = 1;
      m?.jumpTo({
        center: world ? origin.current : center,
        zoom: zoom(),
        bearing: tilted ? 15 : 0,
        pitch: tilted ? 46 : 0,
      });
      draw();
    };
    const redraw = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          draw();
        });
    };
    const turn = (degrees: number, elevation: number) => {
      bearing = (bearing + degrees) % 360;
      pitch = tilted ? Math.max(15, Math.min(world ? 60 : 59, pitch + elevation)) : 0;
      m?.jumpTo({ bearing, pitch });
      redraw();
    };
    ctrl.current = (n) => {
      if (!n) {follow(false); return home();}
      if(world && m) {bearing=m.getBearing();pitch=m.getPitch();}
      if (Math.abs(n) === 2) return turn(n * 7.5, 0);
      if (Math.abs(n) === 3) return turn(0, n * 2);
      if (m) m.jumpTo({ zoom: m.getZoom() + n * 0.4 });
      else scale = Math.max(0.6, Math.min(2.6, scale * 1.3 ** n));
      redraw();
    };
    const target = host.current!;
    if (!world) {
    target.oncontextmenu = (e) => e.preventDefault();
    target.onpointerdown = (e) => {
      target.setPointerCapture(e.pointerId);
      drag = [e.clientX, e.clientY, +!!(e.button === 2 || e.shiftKey)];
    };
    target.onpointermove = (e) => {
      if (!drag || !e.buttons) return;
      const x = e.clientX - drag[0],
        y = e.clientY - drag[1];
      drag = [e.clientX, e.clientY, drag[2]];
      if (drag[2]) return turn(x * 0.34, -y * 0.23);
      if (m) m.panBy([-x, -y], { duration: 0 });
      else {
        dx += x;
        dy += y;
      }
      redraw();
    };
    target.onlostpointercapture = () => {
      drag = undefined;
    };
    target.onwheel = (e) => {
      e.preventDefault();
      ctrl.current(e.deltaY < 0 ? 1 : -1);
    };
    }
    // The offline grid already has a canvas renderer.
    if(world) try {
      m = new maplibregl.Map({
        container: target,
        center: world ? origin.current : center,
        zoom: zoom(),
        minZoom: world ? 1 : zoom() - 0.7,
        maxZoom: world ? 19 : zoom() + 1.4,
        maxPitch: tilted ? 60 : 0,
        pitch: tilted ? 46 : 0,
        bearing: tilted ? 15 : 0,
        style: world ? "https://tiles.openfreemap.org/styles/liberty" : { version: 8, sources: {}, layers: [] },
        attributionControl: world ? {compact:true} : false,
        interactive: world,
        dragRotate: world,
        touchPitch: true,
        pixelRatio: 1,
        fadeDuration: 0,
      });
      if (world) {
        camera.current=m;
        const map=m;
        // Reuse the street tiles and their original zoom rules in both views.
        map.once("style.load", () => {
          if (disposed) return;
          for (const layer of map.getStyle().layers) {
            const key = ("source-layer" in layer ? layer["source-layer"] : "") + " " + layer.id;
            const water = /water|ocean/i.test(key);
            if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", "#081114");
            if (layer.type === "fill") {
              const color = water ? "#063845" : /park|wood|grass|forest/i.test(key) ? "#10312c"
                : /building/i.test(key) ? "#203338" : "#101c20";
              map.setPaintProperty(layer.id, "fill-color", color);
              map.setPaintProperty(layer.id, "fill-outline-color", color);
            }
            if (layer.type === "line") {
              const color = water ? "#11606a" : /casing|outline/i.test(key) ? "#0a1517"
                : /primary|motorway|trunk|major/i.test(key) ? "#52757a" : "#2b474d";
              map.setPaintProperty(layer.id, "line-color", color);
            }
            if (layer.type === "symbol" && layer.layout?.["text-field"]) {
              map.setPaintProperty(layer.id, "text-color", "#b3cdcd");
              map.setPaintProperty(layer.id, "text-halo-color", "#071214");
            }
          }
        });
        detach=flight(map,()=>tilted);
        if(!tilted) map.touchPitch.disable();
        let previous=0,slow=0;
        map.on("render",()=>{
          if(!tilted || !map.isMoving() || map.getPixelRatio()<1){previous=slow=0;return;}
          const now=performance.now();
          if(previous) slow=now-previous>39 ? slow+1 : Math.max(0,slow-1);
          previous=now;
          if(slow>=7) {
            slow=0;
            map.setPixelRatio(.8);
          }
        });
        map.on("move",redraw);
        map.on("dragstart",()=>follow(false));
        map.on("wheel",()=>follow(false));
        map.on("webglcontextlost",fallback);
        timer=window.setTimeout(fallback,20000);
        map.once("load",()=>{
          if(disposed) return;
          clearTimeout(timer);
          if(!current.current.city) void deploy("Bengaluru",cities.Bengaluru);
          const layers=map.getStyle().layers;
          const building=layers.find(l=>(l.type==="fill" || l.type==="fill-extrusion") && l["source-layer"]==="building");
          if(building && "source" in building){
            // A single opaque extrusion pass, underneath street labels.
            for(const layer of layers) if(layer.type==="fill-extrusion" && layer["source-layer"]==="building")
              map.setLayoutProperty(layer.id,"visibility","none");
            map.addLayer({id:"route-buildings",type:"fill-extrusion",source:building.source,
              "source-layer":"building",minzoom:13.5,
              layout:{visibility:tilted?"visible":"none"},
              paint:{"fill-extrusion-color":["interpolate",["linear"],["to-number",["coalesce",["get","render_height"],["get","height"],10],10],0,"#1b3036",25,"#36565b",80,"#58878c"],
                "fill-extrusion-opacity":1,"fill-extrusion-vertical-gradient":true,
                "fill-extrusion-height":["max",3,["to-number",["coalesce",["get","render_height"],["get","height"],10],10]],
                "fill-extrusion-base":["to-number",["get","render_min_height"],0]}},
              layers.find(l=>l.type==="symbol")?.id);
            buildingsReady=true;
          }
        });
      }
    } catch {
      m?.remove();
      m = undefined;
      fallback();
    }
    changeView.current=(enabled)=>{
      if(enabled===tilted) return;
      tilted=enabled;
      pitch=enabled?48:0;
      if(m){
        m.stop();
        m.setMaxPitch(enabled?60:0);
        if(enabled) m.touchPitch.enable();
        else {
          m.touchPitch.disable();
          if(m.getPixelRatio()<1) m.setPixelRatio(1);
        }
        if(buildingsReady)
          m.setLayoutProperty("route-buildings","visibility",enabled?"visible":"none");
        m.easeTo({pitch,duration:enabled?350:0});
      }
      redraw();
    };
    const ro = new ResizeObserver(() => {
      m?.resize();
      if(world) redraw(); else home();
    });
    ro.observe(el);
    if(world && m && saved.current) {
      m.jumpTo({...saved.current,pitch:tilted ? 50 : 0});
      draw();
    } else home();
    return () => {
      disposed=true;
      pending.current++;
      if(world && m) saved.current={center:m.getCenter(),zoom:m.getZoom(),bearing:m.getBearing()};
      camera.current=null;
      detach();
      clearTimeout(timer);
      clearTimeout(hold);
      ro.disconnect();
      target.onpointerdown = target.onpointermove = null;
      target.onwheel =
        target.oncontextmenu =
        target.onlostpointercapture =
          null;
      cancelAnimationFrame(frame);
      m?.remove();
    };
  }, [world]);
  useEffect(()=>changeView.current(depth),[depth]);
  const active=s.vehicles[focus] || s.vehicles[0];
  useEffect(()=>{
    if(!world || !following || !s.city || !active) return;
    const [lng,lat]=s.center;
    camera.current?.easeTo({center:[lng+active.pos[0]*150/(111320*Math.cos(lat*Math.PI/180)),lat+active.pos[1]*150/111000],duration:650,zoom:16});
  },[following,focus,s.t,world]);
  const p = project?.p;

  return (
    <section ref={root} className={"city panel " + (replay?"review-map ":"") + (full ? "expanded " : "") + (s.vehicles.length>10 ? "dense " : "") + (world?"real-map":"")}>
      <div ref={host} className="absolute inset-0 cursor-grab" />
      <canvas
        ref={base} hidden={world}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      {p && ((!world && !s.city) || (world && !loading && s.city && camera.current && camera.current.getZoom()>=10)) && (
        <>
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            {s.zones.map((zone, z) => (
              <g key={z}><polygon
                points={Array.from({ length: 64 }, (_, i) =>
                  p(
                    zone[0] + (s.zone_radius_m/150) * Math.cos((i * Math.PI) / 32),
                    zone[1] + (s.zone_radius_m/150) * Math.sin((i * Math.PI) / 32),
                  ).join(","),
                ).join(" ")}
                fill="#e11d4855"
                stroke="#db123c"
                strokeWidth="2"
                strokeDasharray="7 4"
              />
              <circle cx={p(zone[0],zone[1])[0]} cy={p(zone[0],zone[1])[1]} r="6" fill="#e11d48" stroke="white" strokeWidth="2"/>
              </g>
            ))}
            {s.vehicles.map((v, i) => {
              if(world && s.vehicles.length>10 && i!==focus && !v.dr && !v.detour) return null;
              const color = v.detour ? "#00e2ab" : v.dr ? "#ff596a" : (v.id.startsWith("AMB") ? colors[0] : v.id.startsWith("TRK") ? colors[1] : colors[4]);
              const points = (arr: P[]) =>
                arr.map((a) => p(a[0], a[1]).join(",")).join(" ");
              const line = points([v.pos, ...v.route]);
              return (
                <g
                  key={v.id}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  stroke={color}
                >
                  <polyline points={points([...v.trail,v.pos])} strokeWidth="2" opacity=".42" />
                  {v.detour && (
                    <polyline
                      points={points(v.original?.length ? v.original : [v.pos, ...v.normal])}
                      stroke="#f47c12"
                      strokeWidth="4"
                      strokeDasharray="4 6"
                    />
                  )}
                  <polyline points={line} strokeWidth="6" stroke="#062035" opacity=".8" />
                  <polyline points={line} strokeWidth="3" opacity=".92" />
                  <polyline
                    points={line}
                    strokeWidth="1.3"
                    stroke="white"
                    opacity=".75"
                    strokeDasharray="4 29"
                    className={s.paused || replay ? "" : "flow"}
                  />
                </g>
              );
            })}
          </svg>
          {!world && districts.map(([name, a, b]) => {
            const [x, y] = p(a, b);
            if(y<64 || y>(root.current?.clientHeight??0)-62 || x<65 || x>(root.current?.clientWidth??0)-105)return null;
            if (
              s.vehicles.some((v) => {
                const [u, w] = p(v.pos[0], v.pos[1]);
                return Math.abs(x - u) < 85 && Math.abs(y - w + 12) < 52;
              })
            )
              return null;
            return (
              <span className="district" key={name} style={{ left: x, top: y }}>
                {name}
              </span>
            );
          })}
          <MovingFleet s={s} project={project!} world={world} depth={depth} focus={focus}
            replay={replay} pick={i=>{setFocus(i);select(i);}}/>
        </>
      )}
      <div className="maptitle glass flex items-center gap-2">
        <MapPin size={15} />
        <button onClick={()=>{setNotice(""); if(world) void useGrid(); else {saved.current=null;origin.current=cities.Bengaluru;setWorld(true);} setHelp(false);}} disabled={replay} title="Switch basemap">{world ? "World map ▾" : "Demo grid ▾"}</button>
        {world && <button onClick={()=>setHelp(!help)} aria-expanded={help}>Fly controls</button>}
      </div>
      {world && <div className="flight-note glass">
        {loading ? "Loading streets · "+loading : retry ? notice : s.city ? s.city+" · Simulated traffic" : "Connecting to streets…"}
        {help && <div>Click map to fly · WASD move · Q/E rotate · R/F rise/dive · I/K tilt in 3D · Shift speeds up · Recenter returns to fleet</div>}
      </div>}
      {!world && notice && <div className="flight-note glass">{notice}</div>}
      {s.zone && (
        <div className="zone glass">{s.zones.length} risk {s.zones.length===1?"area":"areas"} · {s.zone_radius_m} m radius · {s.vehicles.filter(v=>v.detour).length} detours</div>
      )}
      <div className="views glass flex">
        {world && <select aria-label="Switch fleet city" disabled={replay || !!loading} value={s.city && cities[s.city]?s.city:""} onChange={e=>void deploy(e.target.value,cities[e.target.value])}>
          <option value="" disabled>Choose city</option>
          {Object.keys(cities).map(city=><option key={city}>{city}</option>)}
        </select>}
        {["2D", "3D"].map((a, i) => (
          <button
            key={a}
            disabled={replay || !!loading} onClick={() => {follow(false);setDepth(!!i);}}
            className={depth === !!i ? "chosen" : ""}
          >
            {a}
          </button>
        ))}
      </div>
      {world && <div className="dispatch glass">
        <button disabled={replay || !!loading} onClick={()=>{
          const pos=camera.current?.getCenter();
          if(pos) void deploy("Custom area",[pos.lng,pos.lat]);
        }}>{retry?"Retry here":"Move fleet here"}</button>
        <select aria-label="Follow vehicle" value={focus<s.vehicles.length?focus:0} onChange={e=>{setFocus(+e.target.value);follow(true);}}>
          {s.vehicles.map((v,i)=><option key={v.id} value={i}>{v.id}</option>)}
        </select>
        <button disabled={!!loading || !s.city} className={following?"tracking":""} onClick={()=>follow(!following)}>{following?"Following":"Follow"}</button>
      </div>}
      <div className="orbit glass">
        <button title="Rotate left" onClick={() => ctrl.current(-2)}>
          <RotateCcw size={16} />
        </button>
        <button title="Rotate right" onClick={() => ctrl.current(2)}>
          <RotateCw size={16} />
        </button>
        {depth && (
          <>
            <button title="Increase tilt" onClick={() => ctrl.current(3)}>
              <ChevronUp size={18} />
            </button>
            <button title="Decrease tilt" onClick={() => ctrl.current(-3)}>
              <ChevronDown size={18} />
            </button>
          </>
        )}
      </div>
      <div className="tools glass">
        {[Plus, Minus, LocateFixed, full ? Shrink : Expand].map((Icon, i) => (
          <button
            key={i}
            title={
              [
                "Zoom in",
                "Zoom out",
                "Recenter",
                full ? "Exit full map" : "Expand map",
              ][i]
            }
            onClick={() =>
              i === 3 ? setFull(!full) : ctrl.current([1, -1, 0][i])
            }
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
      <div className="legend flex gap-4 glass">
        {s.vehicles.some(v=>v.detour) && <><span className="shortpath">Original</span><span style={{color:"#00e2ab"}}>Detour</span></>}
        {["Ambulance", "Truck", "Van", "GPS risk area"].map((a, i) => (
          <span key={a}>
            <i
              style={{
                background: [colors[0], colors[1], colors[4], "#ff566a"][i],
              }}
            />
            {a}
          </span>
        ))}
      </div>
    </section>
  );
}
