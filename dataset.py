import csv, json, math
from pathlib import Path

FIELDS = (
    "vehicle_id timestamp latitude longitude speed heading ax ay az gx gy gz".split()
)


def read(path):
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        rows = (
            json.load(f) if str(path).lower().endswith(".json") else csv.DictReader(f)
        )
        for source in rows:
            r = {"vehicle_id": str(source["vehicle_id"]).strip()}
            for k in FIELDS[1:]:
                v = source[k]
                if k in ("latitude", "longitude") and v in ("", None):
                    r[k] = None
                else:
                    r[k] = float(v)
                    if not math.isfinite(r[k]):
                        raise ValueError(k)
            if (r["latitude"] is None) != (r["longitude"] is None):
                raise ValueError("Need both coordinates or neither")
            if not r["vehicle_id"] or r["speed"] < 0 or not 0 <= r["heading"] < 360:
                raise ValueError("Invalid telemetry")
            if r["latitude"] is not None and (
                abs(r["latitude"]) > 90 or abs(r["longitude"]) > 180
            ):
                raise ValueError("Invalid location")
            yield r


if __name__ == "__main__":
    import sys
    from detector import Detector

    engines = {}
    for r in read(sys.argv[1]):
        d = engines.setdefault(r["vehicle_id"], Detector())
        d.feed(r)
        print(
            r["timestamp"], r["vehicle_id"], d.score, d.reason, "DR" if d.bad else "GPS"
        )
