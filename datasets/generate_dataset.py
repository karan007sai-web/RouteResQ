#!/usr/bin/env python3
"""Deterministic synthetic RouteResQ telemetry generator; no real GNSS interference."""
import argparse, json
from pathlib import Path
import numpy as np
import pandas as pd

SEED=20261223
COLS=["scenario_id","vehicle_id","timestamp","latitude","longitude","speed","heading","ax","ay","az","gx","gy","gz"]
VEHICLES=[("AMB-01","ambulance",18.),("TRK-02","truck",11.),("VAN-03","van",13.),("CAR-04","car",15.),("CAR-05","car",14.)]
LAT0,LON0,SPACING=12.9716,77.5946,150.

def coord(x,y):
    return LAT0+y*SPACING/111320., LON0+x*SPACING/(111320.*np.cos(np.deg2rad(LAT0)))
def road_graph():
    nodes=[]; edges=[]
    for y in range(9):
        for x in range(9):
            lat,lon=coord(x-4,y-4); nodes.append({"id":f"n_{x}_{y}","x":x,"y":y,"latitude":lat,"longitude":lon})
            if x<8: edges.append({"from":f"n_{x}_{y}","to":f"n_{x+1}_{y}","length_m":SPACING})
            if y<8: edges.append({"from":f"n_{x}_{y}","to":f"n_{x}_{y+1}","length_m":SPACING})
    return {"metadata":{"name":"RouteResQ fictional 150 m demo grid","synthetic":True,"centre":[LAT0,LON0],"spacing_m":SPACING},"nodes":nodes,"edges":edges}
def split(i,n): return "train" if i/n<.70 else ("validation" if i/n<.85 else "test")
def bearing(dx,dy): return (np.degrees(np.arctan2(dx,dy))+360.)%360.
def simulate(sid,kind,part,rng,inc):
    tele=[]; truth=[]
    for vi,(vid,vtype,nom) in enumerate(VEHICLES):
        x,y=float(-3+(vi%3)*2),float(-3+(vi//3)*2); sign=1 if vi%2==0 else -1
        speed=np.empty(200); head=np.empty(200); tl=[]; to=[]
        for t in range(200):
            dx,dy=(sign,0) if t<70 else ((0,sign) if t<135 else (sign,0))
            speed[t]=max(2.,nom*(.78+.16*np.sin(t/23+vi))+rng.normal(0,.45))
            x+=dx*speed[t]/150.; y+=dy*speed[t]/150.; lat,lon=coord(x,y); tl.append(lat); to.append(lon)
            head[t]=(bearing(dx,dy)+rng.normal(0,1.2))%360
        accel=np.diff(speed,prepend=speed[0]); yaw=np.diff(np.unwrap(np.deg2rad(head)),prepend=np.deg2rad(head[0]))
        start=end=None; style="none"; affected=False
        if kind=="spoofing": affected=vi in (0,1,2,4); start,end=(55,155) if vi%2==0 else (70,125); style="gradual" if vi%2==0 else "sudden"
        elif kind=="jamming": affected=vi in (1,3); start,end=(45,80) if vi==1 else (65,160); style="temporary_loss" if vi==1 else "prolonged_loss"
        elif kind=="mixed":
            affected=vi in (0,1,3,4)
            if vi in (0,4): start,end,style=45,135,"gradual_spoofing"
            elif vi==1: start,end,style=60,105,"temporary_loss"
            else: start,end,style=75,165,"prolonged_loss"
        glat=np.array(tl)+rng.normal(0,1.8e-6,200); glon=np.array(to)+rng.normal(0,1.8e-6,200)
        avail=np.ones(200,dtype=bool); labels=np.array(["normal"]*200,dtype=object)
        if affected:
            for t in range(start,end):
                u=(t-start)/max(1,end-start-1)
                if "spoof" in style or style in ("gradual","sudden"):
                    labels[t]="spoofing"; off=5+95*u if "gradual" in style else 110
                    glat[t]+=off/111320.; glon[t]+=off*.45/(111320.*np.cos(np.deg2rad(LAT0)))
                else: labels[t]="jamming"; avail[t]=False; glat[t]=np.nan; glon[t]=np.nan
            inc.append({"scenario_id":sid,"vehicle_id":vid,"vehicle_type":vtype,"incident_type":"spoofing" if "spoof" in style or style in ("gradual","sudden") else "jamming","start_timestamp":start,"end_timestamp":end,"fault_style":style,"recovery_observed":True,"synthetic":True})
        bax,bay=rng.normal(0,.025,2)
        for t in range(200):
            tele.append([sid,vid,float(t),float(glat[t]) if avail[t] else np.nan,float(glon[t]) if avail[t] else np.nan,float(speed[t]),float(head[t]),float(accel[t]+bax+rng.normal(0,.08)),float(bay+rng.normal(0,.10)),float(9.80665+rng.normal(0,.06)),float(rng.normal(0,.004)),float(rng.normal(0,.004)),float(yaw[t]+rng.normal(0,.006))])
            truth.append({"scenario_id":sid,"vehicle_id":vid,"timestamp":float(t),"true_latitude":tl[t],"true_longitude":to[t],"attack_type":labels[t],"gps_available":bool(avail[t]),"vehicle_type":vtype,"split":part,"scenario_kind":kind,"fault_style":style if affected and start<=t<end else "none","synthetic":True})
    return tele,truth
def validate(out):
    expected={"normal_telemetry.csv":20000,"spoofing_telemetry.csv":10000,"jamming_telemetry.csv":10000,"mixed_scenarios.csv":10000}
    for fn,n in expected.items():
        d=pd.read_csv(out/fn); assert len(d)==n and list(d.columns)==COLS
        assert (d.groupby(["scenario_id","vehicle_id"]).timestamp.diff().dropna()>0).all()
        assert not d.duplicated(["scenario_id","vehicle_id","timestamp"]).any()
    g=pd.read_csv(out/"ground_truth.csv"); assert len(g)==50000
    assert set(g.split)=={"train","validation","test"} and set(g.attack_type)=={"normal","spoofing","jamming"}
    return {"synthetic":True,"telemetry_records":50000,"ground_truth_records":len(g),"incident_reports":len(pd.read_csv(out/"incident_reports.csv")),"validation":"passed"}
def generate(out,seed=SEED):
    out=Path(out); out.mkdir(parents=True,exist_ok=True); rng=np.random.default_rng(seed); inc=[]; gtall=[]
    for prefix,kind,nsc in [("normal_telemetry","normal",20),("spoofing_telemetry","spoofing",10),("jamming_telemetry","jamming",10),("mixed_scenarios","mixed",10)]:
        rows=[]
        for i in range(nsc):
            a,b=simulate(f"{kind.upper()}_{i+1:03d}",kind,split(i,nsc),rng,inc); rows+=a; gtall+=b
        pd.DataFrame(rows,columns=COLS).to_csv(out/f"{prefix}.csv",index=False,float_format="%.8f")
    pd.DataFrame(gtall).to_csv(out/"ground_truth.csv",index=False); pd.DataFrame(inc).to_csv(out/"incident_reports.csv",index=False)
    (out/"road_network.json").write_text(json.dumps(road_graph(),indent=2)+"\\n",encoding="utf-8")
    return validate(out)
if __name__=="__main__":
    p=argparse.ArgumentParser(); p.add_argument("--out",default="data"); p.add_argument("--seed",type=int,default=SEED); a=p.parse_args()
    print(json.dumps(generate(a.out,a.seed),indent=2))
