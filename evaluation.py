"""Score detector decisions after inference. Never feed labels into the model."""
class DetectionMetrics:
    def __init__(self):
        self.counts = {mode: dict(tp=0, fp=0, fn=0, tn=0)
                       for mode in ("Overall", "Spoofing", "Jamming", "NaturalLoss")}

    def observe(self, fault, rejected):
        positive = fault != "Normal"
        key = ("tp" if rejected else "fn") if positive else ("fp" if rejected else "tn")
        for mode, counts in self.counts.items():
            if not positive or mode in ("Overall", fault):
                counts[key] += 1

    def snapshot(self):
        result = {}
        for name, c in self.counts.items():
            tp, fp, fn = c["tp"], c["fp"], c["fn"]
            result[name] = dict(c, f1=2*tp/(2*tp+fp+fn) if tp+fn else None,
                                precision=tp/(tp+fp) if tp+fp else None,
                                recall=tp/(tp+fn) if tp+fn else None)
        return result
