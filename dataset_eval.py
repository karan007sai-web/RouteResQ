"""Offline adapter for teammate CSV/JSON; labels used only for scoring."""
import argparse, csv, json
import numpy as np
from dataset import read
from detector import Detector, features, xy, fit_model

def key(row):
    return (row.get("scenario_id","legacy"),row["vehicle_id"])

def train_normal(path):
    """Fit on clean drives only; consecutive GPS/motion residuals."""
    previous = {}
    samples = []
    for row in read(path):
        k = key(row)
        if row["latitude"] is None:
            raise ValueError("Training requires clean GPS fixes")
        p = xy(row["latitude"], row["longitude"])
        if k in previous:
            last, t = previous[k]
            step = row["speed"]*(row["timestamp"]-t)
            a = np.radians(row["heading"])
            samples.append(features(p-last-step*np.array([np.sin(a),np.cos(a)]),a,step))
        previous[k] = p,row["timestamp"]
    if len(samples) < 32:
        raise ValueError("At least 32 transitions required for provisional fitting")
    return fit_model(samples), {k[0] for k in previous}

def evaluate(path, truth_path, model=None, train_scenarios=()):
    labels = {}
    with open(truth_path, newline="", encoding="utf-8-sig") as f:
        for row in csv.DictReader(f):
            k = (*key(row),float(row["timestamp"]))
            if k in labels:
                raise ValueError("Duplicate ground truth key")
            labels[k] = row
    engines = {}
    counts = dict(tp=0,tn=0,fp=0,fn=0)
    errors = []
    for row in read(path):
        k = key(row)
        if k[0] in train_scenarios:
            raise ValueError("Training/evaluation scenario overlap")
        if k not in engines:
            engines[k] = Detector(model=model)
        d = engines[k]
        d.feed(row)
        label = labels[(*k,row["timestamp"])]
        kind = label["attack_type"].strip().lower()
        if kind not in ("normal","spoofing","jamming","natural_loss"):
            raise ValueError("Unexpected attack_type")
        attacked = kind != "normal"
        rejected = d.score < 60
        counts["tp" if attacked and rejected else "fn" if attacked else "fp" if rejected else "tn"] += 1
        errors.append(float(np.linalg.norm(d.pos-xy(float(label["true_latitude"]),float(label["true_longitude"])))))
    if not errors:
        raise ValueError("Empty evaluation")
    return {**counts,"samples":len(errors),"rmse_m":float(np.sqrt(np.mean(np.square(errors))))}

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("telemetry")
    p.add_argument("ground_truth")
    p.add_argument("--train-normal")
    a = p.parse_args()
    model, scenarios = train_normal(a.train_normal) if a.train_normal else (None,())
    print(json.dumps(evaluate(a.telemetry,a.ground_truth,model,scenarios),indent=2))
