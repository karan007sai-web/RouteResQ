import unittest
import json
from evaluation import DetectionMetrics
from simulation import Simulation

class MetricsTest(unittest.TestCase):
    def test_separate_modes(self):
        m = DetectionMetrics()
        m.observe("Normal", True)
        self.assertIsNone(m.snapshot()["Overall"]["f1"])
        m.observe("Jamming", True)
        m.observe("Spoofing", False)
        scores = m.snapshot()
        self.assertEqual(scores["Overall"]["f1"], .5)
        self.assertEqual(scores["Spoofing"]["f1"], 0)
        self.assertAlmostEqual(scores["Jamming"]["f1"], 2/3)

    def test_pause_and_stagger(self):
        s = Simulation(2)
        s.set_mode("Spoofing")
        for _ in range(3):
            s.tick()
        results = s.state()["detection"]
        json.dumps(results, allow_nan=False)
        self.assertEqual(results["Overall"]["tp"], 4)
        self.assertEqual(results["Overall"]["tn"], 2)
        self.assertIsNone(results["Jamming"]["f1"])
        s.paused = True
        s.tick()
        self.assertEqual(s.state()["detection"], results)
