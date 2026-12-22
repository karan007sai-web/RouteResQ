import React, { useEffect, useRef, useState } from "react";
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
const center: [number, number] = [77.59, 12.97];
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
        for (let k = 3; k < height; k += 3.6)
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
export function City({ s, select }: { s: State; select: (i: number) => void }) {
  const root = useRef<HTMLDivElement>(null),
    base = useRef<HTMLCanvasElement>(null),
    host = useRef<HTMLDivElement>(null);
  const [depth, setDepth] = useState(true),
    [full, setFull] = useState(false);
  const [project, setProject] = useState<{ p: Projection }>();
  const ctrl = useRef<(n: number) => void>(() => {});
  useEffect(() => {
    let el = root.current!,
      canvas = base.current!,
      m: maplibregl.Map | undefined;
    let bearing = depth ? 15 : 0,
      pitch = depth ? 46 : 0,
      frame = 0;
    let dx = 0,
      dy = 0,
      scale = 1,
      drag: P | undefined;
    const zoom = () =>
      Math.log2(
        ((40075016 * Math.cos((12.97 * Math.PI) / 180)) / 512 / 150) *
          Math.min(el.clientWidth / 12.6, el.clientHeight / 8.6),
      );
    let hold = 0;
    const draw = () => {
      el.classList.add("adjusting");
      clearTimeout(hold);
      hold = window.setTimeout(() => el.classList.remove("adjusting"), 140);
      const w = el.clientWidth,
        h = el.clientHeight,
        dpr = Math.min(1.5, devicePixelRatio);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d")!;
      ctx.scale(dpr, dpr);
      const size = Math.min(w / 12.6, h / 8.6) * scale;
      const rad = (bearing * Math.PI) / 180,
        cs = Math.cos(rad),
        sn = Math.sin(rad),
        tilt = (pitch * Math.PI) / 180;
      const p: Projection = m
        ? (x, y) => {
            const pt = m!.project([
              center[0] + (x * 150) / 108500,
              center[1] + (y * 150) / 111000,
            ]);
            return [pt.x, pt.y];
          }
        : (x, y) => {
            const v = (x * sn + y * cs) * size;
            const k = depth
              ? 1 / (1 + Math.max(-0.65, (v / h) * 0.65 * Math.sin(tilt)))
              : 1;
            return [
              w / 2 + dx + (x * cs - y * sn) * size * k,
              h * 0.53 + dy - v * k * Math.cos(tilt),
            ];
          };
      paint(ctx, w, h, p, depth, pitch);
      setProject({ p });
    };
    const home = () => {
      bearing = depth ? 15 : 0;
      pitch = depth ? 46 : 0;
      dx = dy = 0;
      scale = 1;
      m?.jumpTo({
        center,
        zoom: zoom(),
        bearing: depth ? 15 : 0,
        pitch: depth ? 46 : 0,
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
      pitch = depth ? Math.max(15, Math.min(59, pitch + elevation)) : 0;
      m?.jumpTo({ bearing, pitch });
      redraw();
    };
    ctrl.current = (n) => {
      if (!n) return home();
      if (Math.abs(n) === 2) return turn(n * 7.5, 0);
      if (Math.abs(n) === 3) return turn(0, n * 2);
      if (m) m.jumpTo({ zoom: m.getZoom() + n * 0.4 });
      else scale = Math.max(0.6, Math.min(2.6, scale * 1.3 ** n));
      redraw();
    };
    const target = host.current!;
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
    try {
      if (!document.createElement("canvas").getContext("webgl2")) throw Error();
      m = new maplibregl.Map({
        container: target,
        center,
        zoom: zoom(),
        minZoom: zoom() - 0.7,
        maxZoom: zoom() + 1.4,
        pitch: depth ? 46 : 0,
        bearing: depth ? 15 : 0,
        style: { version: 8, sources: {}, layers: [] },
        attributionControl: false,
        interactive: false,
        dragRotate: false,
        touchPitch: false,
        pixelRatio: 1,
        fadeDuration: 0,
      });
      m.touchZoomRotate.disableRotation();
    } catch {
      m = undefined;
    }
    const ro = new ResizeObserver(() => {
      m?.resize();
      home();
    });
    ro.observe(el);
    home();
    return () => {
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
  }, [depth]);
  const p = project?.p;
  return (
    <section ref={root} className={"city panel " + (full ? "expanded" : "")}>
      <div ref={host} className="absolute inset-0 cursor-grab" />
      <canvas
        ref={base}
        className="absolute inset-0 w-full h-full pointer-events-none"
      />
      {p && (
        <>
          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            {s.zones.map((zone, z) => (
              <polygon key={z}
                points={Array.from({ length: 64 }, (_, i) =>
                  p(
                    zone[0] + 1.9 * Math.cos((i * Math.PI) / 32),
                    zone[1] + 1.9 * Math.sin((i * Math.PI) / 32),
                  ).join(","),
                ).join(" ")}
                fill="#ff334a45"
                stroke="#ff5267"
                strokeWidth="2"
                strokeDasharray="7 4"
              />
            ))}
            {s.vehicles.map((v, i) => {
              const color = v.dr ? "#ff596a" : (v.id.startsWith("AMB") ? colors[0] : v.id.startsWith("TRK") ? colors[1] : colors[4]);
              const points = (arr: P[]) =>
                arr.map((a) => p(a[0], a[1]).join(",")).join(" ");
              const line = points([...v.trail, v.pos, ...v.route]);
              return (
                <g
                  key={v.id}
                  fill="none"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  stroke={color}
                >
                  {v.warn && (
                    <polyline
                      points={points([v.pos, ...v.normal])}
                      stroke="#ff9b60"
                      strokeWidth="2"
                      strokeDasharray="4 6"
                    />
                  )}
                  <polyline points={line} strokeWidth="9" opacity=".13" />
                  <polyline points={line} strokeWidth="3" opacity=".92" />
                  <polyline
                    points={line}
                    strokeWidth="1.3"
                    stroke="white"
                    opacity=".75"
                    strokeDasharray="4 29"
                    className={s.paused ? "" : "flow"}
                  />
                </g>
              );
            })}
          </svg>
          {districts.map(([name, a, b]) => {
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
          {s.vehicles.map((v, i) => {
            const [x, y] = p(v.pos[0], v.pos[1]);
            return (
              <button
                key={v.id}
                className="marker"
                onClick={() => select(i)}
                style={{ left: x, top: y, color: v.dr ? "#ff596a" : (v.id.startsWith("AMB") ? colors[0] : v.id.startsWith("TRK") ? colors[1] : colors[4]) }}
              >
                <b>{v.id}</b>
                <VehicleArt
                  id={v.id}
                  angle={(() => {
                    const r = (v.heading * Math.PI) / 180;
                    const [u, w] = p(
                      v.pos[0] + 0.1 * Math.sin(r),
                      v.pos[1] + 0.1 * Math.cos(r),
                    );
                    return (Math.atan2(u - x, y - w) * 180) / Math.PI;
                  })()}
                />
              </button>
            );
          })}
        </>
      )}
      <div className="maptitle glass flex items-center gap-2">
        <MapPin size={15} />
        Bengaluru · Simulated
      </div>
      {s.zone && (
        <div className="zone glass">Suspected interference · {s.zones.length} zone(s)</div>
      )}
      <div className="views glass flex">
        {["2D", "3D"].map((a, i) => (
          <button
            key={a}
            onClick={() => setDepth(!!i)}
            className={depth === !!i ? "chosen" : ""}
          >
            {a}
          </button>
        ))}
      </div>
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
        {s.zone && <span className="shortpath">Shortest</span>}
        {["Ambulance", "Truck", "Van", "Threat zone"].map((a, i) => (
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
