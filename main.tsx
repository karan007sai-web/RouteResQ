import { apiFetch } from "./api";
import datasetResults from "./dataset_results.json";
import { record, incidentStart } from "./replay";
import React, { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { motion, AnimatePresence } from "framer-motion";
import {
  ShieldCheck,
  Truck,
  Ambulance,
  Van,
  Radio,
  RadioTower,
  Building2,
  SatelliteDish,
  TriangleAlert,
  ScanLine,
  Pause,
  Play,
  RotateCcw,
  ChevronRight,
  Activity,
  FlaskConical,
  Clock3,
  X,
  ChartNoAxesCombined,
  Map,
  History,
  ArrowUpRight,
  Navigation,
  Signal,
  Route,
  Check,
  Satellite,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import { City } from "./City";
import "@fontsource-variable/inter";
import "@fontsource/ibm-plex-mono/500.css";
import "./style.css";
import "./operations.css";
type Vehicle = {
  id: string;
  pos: number[];
  crossed?: number[][];
  speed: number;
  heading: number;
  score: number;
  reason: string;
  dr: boolean;
  good: number;
  error: number;
  within_budget: boolean;
  latency: number | null;
  warn: boolean;
  detour: boolean;
  comparison?: {distance:number[]; exposure:number[]}|null;
  original?: number[][];
  trail: number[][];
  route: number[][];
  normal: number[][];
  history: number[];
  distances: number[];
  row: Record<string, number | null>;
  ml_score: number | null;
};
type Score = { f1: number|null; precision:number|null; recall:number|null; tp:number; fp:number; fn:number; tn:number };
const pct = (value:number|null) => value===null ? "—" : (100*value).toFixed(1)+"%";
export type State = {
  city: string|null;
  center: [number,number];
  detection: Record<string,Score>;
  t: number;
  mode: string;
  environments: Record<string, string>;
  paused: boolean;
  vehicles: Vehicle[];
  zone: number[] | null;
  zones: number[][];
  zone_radius_m: number;
  cluster_count: number;
  targets: string[];
  affected_ids: string[];
  events: { t: number; source: string; message: string; level: string }[];
  stats: number[][];
  position_budget_m: number;
};
const clock = (t: number) =>
  [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const vehicleIcon = (id: string) => id.startsWith("AMB") ? Ambulance : id.startsWith("TRK") ? Truck : Van;
const pages = ["Live map", "Analytics", "Incident log"];
function Plot({ s, field }: { s: State; field: number }) {
  const values = s.stats.map((row) => row[field]);
  const percentage = field === 0 || field === 4;
  const peak = percentage ? 100 : Math.max(5, Math.ceil(Math.max(...values)));
  const fmt = (n: number) => (percentage ? n + "%" : n.toFixed(1) + " m");
  const color = field === 0 ? "#35e3b1" : field === 4 ? "#4bd7ff" : "#ba95ff";
  const points = values.map((n, i) => [
    490 - (values.length - 1 - i) * 10,
    84 - (80 * n) / peak,
  ]);
  return (
    <div className="plot">
      <strong style={{ color }}>{fmt(values.at(-1)!)}</strong>
      {field === 0 ? "Fleet GPS trust" : field === 4 ? "Position availability" : "Maximum uncertainty"}
      <svg viewBox="0 0 500 90" preserveAspectRatio="none">
        {[4, 44, 84].map((y) => (
          <path
            key={y}
            d={"M0 " + y + "h500"}
            stroke="#24374e"
            strokeDasharray="4 4"
          />
        ))}
        <polygon
          points={[[points[0][0], 84], ...points, [490, 84]]
            .map((p) => p.join(","))
            .join(" ")}
          fill={color}
          opacity=".1"
        />
        <polyline
          points={points.map((p) => p.join(",")).join(" ")}
          stroke={color}
          strokeWidth={2.3}
          fill="none"
        />
        <circle cx={490} cy={points.at(-1)![1]} r={4} fill={color} />
      </svg>
      <footer>
        <span>{clock(Math.max(0, s.t - 49))}</span>
        <span>0 – {fmt(peak)}</span>
        <span>{clock(s.t)}</span>
      </footer>
    </div>
  );
}

function RouteComparison({v}:{v:Vehicle}) {
  const decision=v.comparison;
  const distances=decision?.distance??v.distances;
  const peak=Math.max(...distances,1);
  return <div className="route-summary">
    <small>{decision?"At the rerouting junction":"Remaining distance"}</small>
    <div className="route-pair">
      {distances.map((distance,i)=><div key={i}>
        <span>{i ? "Risk-aware" : "Shortest"}</span>
        <strong>{distance.toLocaleString()} m</strong>
        <div className="route-meter"><div style={{width:100*distance/peak+"%"}}/></div>
        {decision && <small>{decision.exposure[i]} m in risk areas</small>}
      </div>)}
    </div>
    {decision && <p><b>{(decision.exposure[0]-decision.exposure[1]).toFixed(1)} m</b> less travel inside risk areas · {distances[1]-distances[0]} m extra</p>}
  </div>;
}

function App() {
  const frames=React.useRef<State[]>([]);
  const reviewing=React.useRef(false);
  const [index, seek]=useState<number|null>(null);
  const [playing,play]=useState(false);
  const [live, setLive] = useState<State>(),
    [page, show] = useState(0),
    [selected, select] = useState(-1),
    [failed, fail] = useState(false),
    [configBusy, setConfigBusy] = useState(false);
  const replay=index!==null;
  const s=replay ? frames.current[index] : live;
  function set(next:State,restart=false) {
    if(reviewing.current) return;
    record(frames.current,next,restart);
    setLive(next);
  }
  function exitReview(){
    reviewing.current=false;
    play(false);
    seek(null);
  }
  function review(){
    reviewing.current=true;
    seek(incidentStart(frames.current));
    play(true);
  }
  useEffect(()=>{
    if(!playing || index===null) return;
    if(index>=frames.current.length-1) { play(false);return; }
    const timer=window.setTimeout(()=>seek(index+1),1000);
    return ()=>clearTimeout(timer);
  },[index,playing]);
  useEffect(() => {
    let busy = false;
    function poll() {
      if (!busy && !reviewing.current) {
        busy = true;
        send(document.hidden ? "state" : "tick").finally(() => (busy = false));
      }
    }
    send("state");
    const loop = setInterval(poll, 1000);
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") select(-1);
    };
    window.addEventListener("keydown", key);
    return () => {
      clearInterval(loop);
      window.removeEventListener("keydown", key);
    };
  }, []);
  async function send(action: string, config?: object) {
    if (config) setConfigBusy(true);
    try {
      const r = await apiFetch(action, {
        method: action === "state" ? "GET" : "POST",
        ...(config ? {headers: {"Content-Type": "application/json"}, body: JSON.stringify(config)} : {}),
      });
      if (!r.ok) throw Error();
      set(await r.json(),action==="reset");
      fail(false);
    } catch {
      fail(true);
    } finally { if (config) setConfigBusy(false); }
  }
  if (!s)
    return (
      <main className="grid place-items-center h-screen">
        {failed
          ? "Waiting for FastAPI on port 8000…"
          : "Connecting to simulation…"}
      </main>
    );
  const [trust, incidents, error, , availability] = s.stats.at(-1)!;
  const v = s.vehicles[selected];
  const latency = s.vehicles.map((v) => v.latency).filter((n) => n != null);
  const events = (limit: number) => (
    <div className="events">
      {s.events.slice(0, limit).map((e, i) => (
        <div className={"event " + e.level} key={i}>
          <time>{clock(e.t)}</time>
          <i />
          <strong>{e.source}</strong>
          <span title={e.message}>{e.message}</span>
        </div>
      ))}
    </div>
  );
  const metrics = [
    {
      name: "Fleet GPS trust",
      value: trust,
      unit: "%",
      icon: ShieldCheck,
      tone: trust < 80 ? "danger" : "ok",
      note: incidents ? "Checking signals" : "Stable",
    },
    {
      name: "Position availability",
      value: availability,
      unit: "%",
      icon: Navigation,
      tone: availability === 100 ? "ok" : "amber",
      note: "Estimated radius ≤ " + s.position_budget_m + " m",
    },
    {
      name: "Vehicles online",
      value: s.vehicles.length,
      unit: "/ 10",
      icon: Radio,
      tone: "info",
      note: "Connected",
    },
    {
      name: "Active incidents",
      value: incidents,
      unit: "",
      icon: TriangleAlert,
      tone: incidents ? "danger" : "amber",
      note: incidents ? "GPS anomalies" : "All clear",
    },
    {
      name: "Est. position error",
      value: error.toFixed(1),
      unit: "m",
      icon: ScanLine,
      tone: "purple",
      note: "Fleet maximum",
    },
  ];
  const overview = (
        <div className="metrics metrics-five grid grid-cols-5">
          {metrics.map(({ name, value, unit, icon: Icon, tone, note }, i) => (
            !page && i === 0 ? null : <article className={"panel metric " + tone} key={name} title={note}>
              <div>
                <label>
                  <Icon size={17} />
                  {name}
                </label>
                <div className="flex items-baseline gap-1">
                  <b>{value}</b>
                  <em>{unit}</em>
                </div>
                {i === 1 && <small className="position-budget">≤ {s.position_budget_m} m estimated</small>}
              </div>
              {i === 0 || i === 1 ? (
                <svg width="62" height="62" viewBox="0 0 64 64">
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    stroke="#203345"
                    strokeWidth="5"
                    fill="none"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    stroke="currentColor"
                    strokeWidth="5"
                    strokeLinecap="round"
                    fill="none"
                    strokeDasharray={(i === 0 ? trust : availability) * 1.634 + " 164"}
                    transform="rotate(-90 32 32)"
                  />
                  <Icon x="19" y="19" width="26" height="26" />
                </svg>
              ) : i === 2 ? (
                <div className="bars">
                  {s.vehicles.map((v) => (
                    <i key={v.id} style={{ height: 8 + v.speed * 0.52 }} />
                  ))}
                </div>
              ) : i === 3 ? (
                <span className={"status " + (incidents ? "danger" : "ok")}>
                  <i />
                  {note}
                </span>
              ) : (
                <div className="radar">
                  <i />
                </div>
              )}
            </article>
          ))}
        </div>
  );
  return (
    <>
      <header className="flex items-center">
        <div className="brand flex items-center">
          <svg
            width="37"
            height="41"
            viewBox="0 0 40 44"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinejoin="round"
          >
            <path d="M20 2L36 8V20Q35 33 20 41Q5 33 4 20V8Z" />
            <path
              d="M11 28L20 10L29 28L20 23Z"
              fill="currentColor"
              strokeWidth="1.5"
            />
          </svg>
          <b>
            Route<span>ResQ</span>
          </b>
        </div>
        <h1>{page ? pages[page] : "Fleet operations"}</h1>
        <nav aria-label="Workspace" className="flex h-full">
          {[Map, ChartNoAxesCombined, History].map((Icon, i) => (
            <button
              key={i}
              aria-current={page === i ? "page" : undefined}
              title={pages[i]}
              className={page === i ? "active" : ""}
              onClick={() => {exitReview();show(i)}}
            >
              <Icon size={19} />
              <span>{pages[i]}</span>
            </button>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-5">
          <span className="synthetic">
            <FlaskConical size={14} />
            {replay ? "Replay · "+clock(s.t) : "Simulated fleet"}
          </span>
          <time>
            <Clock3 size={15} />
            {clock(s.t)}
          </time>
        </div>
      </header>
      {failed && (
        <div className="failure">
          Connection lost · Retrying simulation server
        </div>
      )}
      <main className={page ? "workspace" : "workspace live-workspace"}>
        {page !== 0 && overview}
        <AnimatePresence mode="wait">
          <motion.div
            key={page}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className={page ? "secondary panel" : "dashboard"}
          >
            {page === 0 ? (
              <>
                <div className="left">
                  <City s={s} select={select} replay={replay} update={next=>{exitReview();set(next,true)}} />
                  <div className="readouts">
                  {overview}
                  <section className="panel timeline">
                    {index!==null ? <div className="review">
                      <div className="title"><History/>Incident replay
                        <time>{clock(s.t)}</time>
                        <button className="textlink ml-auto" onClick={exitReview}>Back to live</button>
                      </div>
                      <div className="scrub">
                        <button aria-label={playing?"Pause replay":"Play replay"} onClick={()=>{
                          if(index===frames.current.length-1) seek(0);
                          play(!playing);
                        }}>{playing?<Pause size={16}/>:<Play size={16}/>}</button>
                        <input aria-label="Replay time" aria-valuetext={clock(s.t)} type="range" min={0} max={frames.current.length-1} value={index} onChange={e=>{play(false);seek(Number(e.target.value))}}/>
                        <time>{clock(frames.current.at(-1)!.t)}</time>
                      </div>
                      {events(1)}
                    </div> : <>
                      <div className="title">
                        <History /> Incident timeline
                        <button className="score-link ml-auto" onClick={()=>show(1)}>F1 {pct(s.detection.Overall.f1)}</button>
                        <button className="review-button" disabled={frames.current.length<2 || configBusy} onClick={review} title="Review up to 30 seconds of this drive">
                          <Play size={13}/> Replay
                        </button>
                        <button className="textlink" onClick={()=>show(2)}>View all <ArrowUpRight size={14}/></button>
                      </div>
                      <div className="incident-strip" role="img" aria-label="Active incidents over recent samples, newest on the right">
                        {s.stats.slice(-60).map((sample,i) => (
                          <span key={i} title={sample[1]+" active incidents"}
                            style={{height: 2 + 3 * sample[1]}} />
                        ))}
                      </div>
                      {events(3)}
                    </>}
                  </section>
                  </div>
                </div>
                <aside>
                  <section className={"panel trust-dial " + metrics[0].tone}>
                    <div className="title"><ShieldCheck />Fleet GPS trust</div>
                    <div className="dial">
                      <svg viewBox="0 0 220 112" aria-hidden="true">
                        <path d="M6 108a104 104 0 0 1 208 0" fill="none" stroke="#526664" strokeWidth="7" pathLength="160" strokeDasharray=".55 1.45" />
                        <path d="M15 108a95 95 0 0 1 190 0" fill="none" stroke="#273735" strokeWidth="3" />
                        <path d="M15 108a95 95 0 0 1 190 0" fill="none" stroke="currentColor" strokeWidth="3" pathLength="100" strokeDasharray={trust+" 100"} />
                        <circle cx="15" cy="108" r="4" fill="currentColor" transform={"rotate("+trust*1.8+" 110 108)"} />
                      </svg>
                      <div><b>{trust}%</b><small>{metrics[0].note}</small></div>
                    </div>
                  </section>
                  <section className="panel simulator" inert={replay}>
                    <div className="title">
                      <SlidersHorizontal />
                      GNSS Scenario Simulator
                      <span
                        className={
                          "ml-auto live " + (replay || s.paused ? "amber" : "ok")
                        }
                      >
                        <i />
                        {replay ? "Replay" : s.paused ? "Paused" : "Live"}
                      </span>
                    </div>
                    <div className="modes">
                      {[Navigation, SatelliteDish, RadioTower, Building2].map(
                        (Icon, i) => {
                          const mode = ["Normal", "Spoofing", "Jamming", "NaturalLoss"][i];
                          return (
                            <button
                              key={i}
                              className={
                                ["ok", "amber", "danger", "purple"][i] +
                                (s.mode === mode ? " on" : "")
                              }
                              title={mode === "NaturalLoss" ? "Environmental signal loss from tall buildings and tunnels" : undefined}
                              aria-pressed={s.mode === mode}
                              onClick={() => send(mode)}
                            >
                              <Icon size={18} />
                              {
                                [
                                  "Normal navigation",
                                  "GPS spoofing",
                                  "GPS jamming",
                                  "Natural loss",
                                ][i]
                              }
                              <span className="ml-auto">
                                {s.mode === mode && <Check size={12} />}
                              </span>
                            </button>
                          );
                        },
                      )}
                    </div>
                    <div className="fleet-config">
                      <label>Fleet size <select aria-label="Fleet size" value={s.vehicles.length} disabled={configBusy} onChange={e => {select(-1); send("configure", {fleet_size:Number(e.target.value)});}}>
                        {Array.from({length:10},(_,i)=><option key={i+1}>{i+1}</option>)}
                      </select></label>
                      <small>Changing fleet size starts a new normal drive.</small>
                      <label>Affected vehicles <select aria-label="Affected vehicles" value={s.targets.length} disabled={configBusy} onChange={e=>send("configure",{attack_count:Number(e.target.value)})}>
                        {Array.from({length:s.vehicles.length+1},(_,i)=><option key={i}>{i}</option>)}
                      </select></label>
                      <details><summary>Choose vehicles · {s.targets.length} selected</summary>
                        <div className="target-list">{s.vehicles.map(v=><label key={v.id}><input type="checkbox" disabled={configBusy} checked={s.targets.includes(v.id)} onChange={e=>send("configure",{target_ids:e.target.checked?[...s.targets,v.id]:s.targets.filter(id=>id!==v.id)})}/>{v.id}</label>)}</div>
                      </details>
                      <small>{s.affected_ids.length} currently affected · {s.mode === "NaturalLoss" ? (Object.keys(s.environments).length ? [...new Set(Object.values(s.environments))].map(x=>x==="Tunnel"?"Tunnel blackout":"Building reflections").join(" / ") : "Tall buildings and tunnel") : "synthetic faults only"}</small>
                    </div>
                    <div className="controls flex gap-2">
                      <button
                        onClick={() => send(s.paused ? "resume" : "pause")}
                      >
                        {s.paused ? <Play /> : <Pause />}
                        {s.paused ? "Resume" : "Pause"}
                      </button>
                      <button onClick={() => send("reset")}>
                        <RotateCcw />
                        Reset
                      </button>
                    </div>
                  </section>
                  <section className="panel fleet">
                    <div className="title">
                      <Truck />
                      Fleet status<span className="count">{s.vehicles.length}</span>
                    </div>
                    {s.vehicles.map((v, i) => {
                      let Icon = vehicleIcon(v.id);
                      return (
                        <button
                          key={i}
                          className="vehicle"
                          onClick={() => select(i)}
                        >
                          <span
                            className={
                              "vehicleicon " +
                              (v.id.startsWith("AMB") ? "info" : v.id.startsWith("TRK") ? "blue" : "purple")
                            }
                          >
                            <Icon size={20} />
                          </span>
                          <div>
                            <b>{v.id}</b>
                            <small>{v.speed} km/h</small>
                          </div>
                          <span
                            className={
                              "ml-auto status " +
                              (v.dr ? "danger" : v.warn ? "amber" : "ok")
                            }
                          >
                            <i />
                            {v.detour ? "Detour" : v.dr ? "Recovery" : v.warn ? "At risk" : "Normal"}
                          </span>
                          <ChevronRight size={15} />
                        </button>
                      );
                    })}
                  </section>
                </aside>
              </>
            ) : page === 2 ? (
              <>
                <div className="title">
                  <History />
                  Incident log<span className="count">{s.events.length}</span>
                </div>
                {events(200)}
              </>
            ) : (
              <>
                <div className="title">
                  <Activity />
                  Fleet analytics
                </div>
                <div className="summary flex gap-5 flex-wrap">
                  <span>
                    <Timer />
                    Detection latency{" "}
                    <b>
                      {latency.length
                        ? Math.max(...latency) + " s"
                        : "Awaiting anomaly"}
                    </b>
                  </span>
                  <span>
                    <Route />
                    Risk areas <b>{s.zones.length}</b> · Clusters <b>{s.cluster_count}</b>
                  </span>
                  <span>
                    <Satellite />
                    Dead reckoning <b>{incidents} / {s.vehicles.length}</b>
                  </span>
                </div>
                <div className="scores">
                  {Object.entries(s.detection).map(([name,d])=><article key={name}>
                    <b>{name === "NaturalLoss" ? "Natural loss" : name} F1</b><strong>{pct(d.f1)}</strong>
                    <div>Precision {pct(d.precision)} · Recall {pct(d.recall)}</div>
                    <small>TP {d.tp} · FP {d.fp} · FN {d.fn} · TN {d.tn}</small>
                  </article>)}
                </div>
                <p>Synthetic observations since reset. Each fault is compared with all normal readings. A dash means no positive samples yet or an undefined ratio.</p>
                <details>
                  <summary className="cursor-pointer">Synthetic dataset · test F1 {pct(datasetResults.scores.Overall.f1)}</summary>
                  <p>Isolation Forest trained on 14 normal drives. Separate test across {datasetResults.scenarios} scenarios and {datasetResults.samples.toLocaleString()} observations, including mixed faults. All splits share one generator. Natural loss and real-world driving remain untested in this dataset.</p>
                  <div className="scores">
                    {Object.entries(datasetResults.scores).map(([name,d])=><article key={name}>
                      <b>{name} test F1</b><strong>{pct(d.f1)}</strong>
                      <div>Precision {pct(d.precision)} · Recall {pct(d.recall)}</div>
                      <small>TP {d.tp} · FP {d.fp} · FN {d.fn} · TN {d.tn}</small>
                    </article>)}
                  </div>
                </details>
                <div className="charts">
                  <Plot s={s} field={0} />
                  <Plot s={s} field={4} />
                  <Plot s={s} field={2} />
                </div>
                <p>
                  Fleet GPS trust = (
                  {s.vehicles.map((v) => v.score).join(" + ")}) ÷{" "}
                  {s.vehicles.length} = {trust}% (rounded). This measures
                  current GPS consistency. Vehicles in recovery use EKF and road matching with motion
                  sensors.
                </p>
                <p>Position availability = {availability}% of fleet estimates within the demo uncertainty budget of {s.position_budget_m} m. A 100% reading means all vehicles satisfy that modelled budget, not 100% positional accuracy. It declines as dead-reckoning uncertainty grows.</p>
                <p>Vehicle trust history · Last 40 samples</p>
                {s.vehicles.map((v, i) => (
                  <button
                    key={i}
                    className="analytic"
                    onClick={() => select(i)}
                  >
                    <b>{v.id}</b>
                    <svg viewBox="0 0 400 54" preserveAspectRatio="none">
                      <polyline
                        fill="none"
                        stroke={v.dr ? "#ff6478" : "#20dfbb"}
                        strokeWidth="2"
                        points={v.history
                          .map((n, j) =>
                            [
                              400 - (v.history.length - 1 - j) * 10,
                              51 - n * 0.48,
                            ].join(","),
                          )
                          .join(" ")}
                      />
                    </svg>
                    <b>{v.score}%</b>
                    <span>± {v.error} m</span>
                    <span>{v.dr ? "Dead reckoning" : "GPS"}</span>
                    <ChevronRight size={16} />
                  </button>
                ))}
                <p>
                  Latency shows the longest latest detection delay per vehicle
                  in simulation time. Error is a modelled uncertainty radius.
                  All readings are synthetic.
                </p>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </main>
      <AnimatePresence>
        {v && (
          <motion.div
            className="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => select(-1)}
          >
            <motion.section
              initial={{ x: 50 }}
              animate={{ x: 0 }}
              className="detail panel"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="title">
                <Signal />
                {v.id} · {replay ? "Replay" : "Live telemetry"}
                <button
                  className="ml-auto"
                  aria-label="Close"
                  onClick={() => select(-1)}
                >
                  <X />
                </button>
              </div>
              <h2 className={v.dr ? "danger" : "ok"}>
                {v.dr ? "Dead reckoning" : "GPS navigation"} · {v.score}% trust
              </h2>
              <p>{v.reason}</p>
              {v.dr && <p>GPS withheld · {v.good}/3 consistent fixes</p>}
              <dl>
                {Object.entries({
                  "Independent speed": Math.round(Number(v.row.speed)*3.6) + " km/h",
                  Heading: v.heading + "°",
                  "Isolation Forest score": v.ml_score === null ? "Skipped for this fix" : v.ml_score.toFixed(3),
                  "Estimated uncertainty": "± " + v.error + " m",
                  "Position budget": v.within_budget ? "Within demo budget" : "Beyond demo budget",
                  "Last detection latency":
                    v.latency === null ? "—" : v.latency + " s",
                  ...(s.environments[v.id] ? {"Simulated surroundings": s.environments[v.id] === "Tunnel" ? "Tunnel · GPS blocked" : "Tall buildings · Reflections"} : {}),
                  "GPS latitude": v.row.latitude?.toFixed(6) ?? "No signal",
                  "GPS longitude": v.row.longitude?.toFixed(6) ?? "No signal",
                  "Acceleration X, Y, Z":
                    [v.row.ax, v.row.ay, v.row.az]
                      .map((n) => n?.toFixed(2))
                      .join(", ") + " m/s²",
                  "Gyroscope Z": v.row.gz?.toFixed(2) + " rad/s",
                }).map(([a, b]) => (
                  <div key={a}>
                    <dt>{a}</dt>
                    <dd>{b}</dd>
                  </div>
                ))}
              </dl>
              <div className="title">
                <Route />
                Route comparison
              </div>
              <p>
                {v.detour
                  ? "Detour active · Reduced exposure"
                  : v.warn
                    ? "No lower-exposure route from the next junction"
                    : "Standard path selected"}
              </p>
              <RouteComparison v={v}/>
            </motion.section>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
