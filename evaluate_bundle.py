"""Rebuild the offline synthetic holdout summary used by Analytics."""
import csv
import json
import math
from dataset import read
from detector import DATA, TRAIN_IDS, Detector, xy
from evaluation import DetectionMetrics

def evaluate_bundle(split="test"):
    if split not in ("validation", "test"):
        raise ValueError("Expected validation or test")
    truth, splits = {}, {}
    with (DATA / "ground_truth.csv").open(newline="") as f:
        for r in csv.DictReader(f):
            sid = r["scenario_id"]
            k = sid, r["vehicle_id"], float(r["timestamp"])
            if splits.setdefault(sid, r["split"]) != r["split"] or k in truth:
                raise ValueError(f"Invalid split or duplicate {k}")
            truth[k] = r
    if TRAIN_IDS != {s for s,v in splits.items() if v=="train" and s.startswith("NORMAL_")}:
        raise ValueError("Unexpected training partition")
    metrics = DetectionMetrics()
    errors = []
    for name in ("normal_telemetry", "spoofing_telemetry", "jamming_telemetry", "mixed_scenarios"):
        engines = {}
        for row in read(DATA / (name + ".csv")):
            sid = row["scenario_id"]
            k = sid, row["vehicle_id"], row["timestamp"]
            ref = truth.pop(k)
            if sid in TRAIN_IDS and ref["attack_type"] != "normal":
                raise ValueError("Fault in normal training set")
            if splits[sid] != split:
                continue
            if k[:2] not in engines:
                engines[k[:2]] = Detector()
            d = engines[k[:2]]
            d.feed(row)
            fault = ref["attack_type"].capitalize()
            if fault not in ("Normal", "Jamming", "Spoofing"):
                raise ValueError(fault)
            metrics.observe(fault, d.score < 60)
            errors.append(math.dist(d.pos, xy(float(ref["true_latitude"]),float(ref["true_longitude"])))**2)
    if truth or not errors:
        raise ValueError("Unmatched truth or empty split")
    scores = metrics.snapshot()
    return dict(split=split, synthetic=True, samples=len(errors),
                scenarios=sum(v==split for v in splits.values()),
                rmse_m=math.sqrt(sum(errors)/len(errors)),
                scores={k:scores[k] for k in ("Overall","Spoofing","Jamming")})

if __name__ == "__main__":
    print(json.dumps(evaluate_bundle(),allow_nan=False,indent=2))
