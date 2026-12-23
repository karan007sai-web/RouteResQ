"""Reproducible synthetic-only benchmark, comparing identical sensor rows."""
import json, time, platform
import numpy as np
from simulation import Simulation, norm
from baseline_detector import Detector as Baseline

def run():
    results=[]
    totals=dict(tp=0,tn=0,fp=0,fn=0)
    errors=[]; old_errors=[]; times=[]
    for size in (1,5,10):
        for mode in ("Normal","Spoofing","Jamming"):
            sim=Simulation(size)
            sim.configure_targets([v.id for v in sim.fleet[:max(1,size//2)]])
            old={v.id:Baseline() for v in sim.fleet}
            for v in sim.fleet: old[v.id].feed(v.row)
            local=[]; elapsed=[]
            for tick in range(1,46):
                if tick==6: sim.set_mode(mode)
                if tick==36: sim.set_mode("Normal")
                start=time.perf_counter()
                sim.tick()
                elapsed.append((time.perf_counter()-start)*1000)
                for v in sim.fleet:
                    d=old[v.id]; d.feed(v.row)
                    attacked=sim.affected(v.id)
                    rejected=v.d.score<60
                    totals["tp" if attacked and rejected else "fn" if attacked else "fp" if rejected else "tn"]+=1
                    e=norm(v.d.pos-v.truth); errors.append(e); local.append(e)
                    old_errors.append(norm(d.pos-v.truth))
            times.extend(elapsed)
            results.append(dict(fleet=size,mode=mode,ticks=45,
               mean_tick_ms=round(float(np.mean(elapsed)),2),
               p95_tick_ms=round(float(np.percentile(elapsed,95)),2),
               max_error_m=round(max(local),3),
               recovered=not any(v.d.bad for v in sim.fleet)))
    return dict(data="Synthetic only; fixed large GPS offset or missing fixes; not field validation",
      python=platform.python_version(),scenarios=results,**totals,
      samples=sum(totals.values()),ekf_map_rmse_m=round(float(np.sqrt(np.mean(np.square(errors)))),3),
      baseline_rmse_m=round(float(np.sqrt(np.mean(np.square(old_errors)))),3),
      max_tick_ms=round(max(times),2))
if __name__=="__main__":
    print(json.dumps(run(),indent=2))
