"""Generate sensor-only examples separately from simulator annotations."""

import csv
import json
from pathlib import Path
from simulation import Simulation
from dataset import FIELDS


def generate(directory):
    directory = Path(directory)
    directory.mkdir(exist_ok=True, parents=True)
    sim = Simulation()
    rows = []
    for t in range(26):
        if t in (6, 17):
            sim.set_mode("Spoofing" if t == 6 else "Jamming")
        if t in (11, 22):
            sim.set_mode("Normal")
        if t:
            sim.tick()
        rows.extend(v.row for v in sim.fleet)
    with (directory / "synthetic.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=FIELDS + ["gps_timestamp"])
        writer.writeheader()
        writer.writerows(rows)
    (directory / "synthetic.json").write_text(json.dumps(rows, indent=2))


if __name__ == "__main__":
    generate("samples")
