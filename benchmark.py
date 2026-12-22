"""Reproducible synthetic evaluation; ground truth never enters the detector."""
import json
from simulation import Simulation, norm

def run():
    tp = tn = fp = fn = restored = scenarios = 0
    max_error = 0.0
    max_latency = 0
    baseline = Simulation()
    for _ in range(1000):
        baseline.tick()
        for v in baseline.fleet:
            tn += v.d.score >= 60
            fp += v.d.score < 60
        assert baseline.stats[-1][0] == 100
    for onset in (1, 5, 20, 60, 120, 250):
        for mode in ("Jamming", "Spoofing"):
            for duration in (5, 10, 20, 60):
                sim = Simulation()
                for _ in range(onset):
                    sim.tick()
                sim.set_mode(mode)
                scenarios += 1
                for offset in range(1, duration + 1):
                    sim.tick()
                    for v in sim.fleet:
                        labelled = v.id == sim.targets[0] or (
                            v.id == sim.targets[1] and offset >= 3
                        )
                        rejected = v.d.score < 60
                        tp += int(labelled and rejected)
                        fn += int(labelled and not rejected)
                        fp += int(not labelled and rejected)
                        tn += int(not labelled and not rejected)
                        max_error = max(max_error, norm(v.d.pos - v.truth))
                max_latency = max(max_latency, *(v.latency or 0 for v in sim.fleet))
                sim.set_mode("Normal")
                for _ in range(3):
                    sim.tick()
                restored += not any(v.d.bad for v in sim.fleet)
    return dict(
        data="Synthetic scenarios only",
        scenarios=scenarios,
        true_positives=tp, true_negatives=tn, false_positives=fp, false_negatives=fn,
        accuracy_pct=round(100 * (tp + tn) / (tp + tn + fp + fn), 4),
        detection_recall_pct=round(100 * tp / (tp + fn), 4),
        detection_precision_pct=round(100 * tp / (tp + fp), 4),
        recovery_within_three_ticks=restored,
        max_detection_latency_s=max_latency,
        max_position_error_m=round(float(max_error), 3),
        limitation="Fixed synthetic spoof offsets and dropped fixes; not a field validation."
    )

if __name__ == "__main__":
    print(json.dumps(run(), indent=2))
