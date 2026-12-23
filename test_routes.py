import unittest
import json
from fastapi.encoders import jsonable_encoder
from tempfile import TemporaryDirectory
from pathlib import Path
from simulation import Simulation, norm, path, point
from streets import Streets
from dataset import read
from generate import generate
from detector import Detector


class Tests(unittest.TestCase):
    def test_baseline(self):
        sim = Simulation()
        for i in range(250):
            sim.tick()
            self.assertFalse(any(v.d.bad for v in sim.fleet))
        sim.paused = True
        sim.tick()
        self.assertEqual(sim.t, 250)

    def test_attacks(self):
        for mode in ["Jamming", "Spoofing"]:
            s = Simulation()
            for i in range(10):
                s.tick()
            s.set_mode(mode)
            s.tick()
            v = s.fleet[0]
            self.assertTrue(v.d.bad)
            self.assertLess(norm(v.d.pos - v.truth), 2)
            self.assertEqual(v.latency, 1)
            self.assertIsNone(s.zone)
            s.tick()
            s.tick()
            self.assertEqual(len(s.reports), 2)
            self.assertIsNotNone(s.zone)
            self.assertTrue(any(a.warn and a.route != a.normal for a in s.fleet))
            self.assertGreater(v.d.radius, 3)
            s.set_mode("Normal")
            s.tick()
            s.tick()
            self.assertTrue(v.d.bad)
            s.tick()
            self.assertFalse(v.d.bad)
            for i in range(35):
                s.tick()
            self.assertIsNone(s.zone)

    def test_automatic_street_recovery(self):
        roads = Streets("test", (77, 13), [(0,0,400,0), (400,0,800,0), (800,0,1200,0)])
        for mode in ("Spoofing", "Jamming"):
            s = Simulation(1, roads)
            s.set_mode(mode)
            s.tick()
            center = s.zone.copy()
            self.assertEqual(s.stats[-1][:2], [0, 1])
            for _ in range(25):
                s.tick()
                if norm(s.fleet[0].truth - center) > s.zone_radius:
                    break
                self.assertEqual(s.mode, mode)
            self.assertEqual(s.mode, "Normal")
            self.assertEqual(s.state()["affected_ids"], [])
            self.assertFalse(s.zones)
            self.assertEqual(s.stats[-1][:2], [100, 1])
            s.tick()
            s.tick()
            self.assertEqual(s.stats[-1][:2], [100, 0])
            self.assertEqual(s.stats[-1][4], 100)
            self.assertIn(0, [sample[0] for sample in s.stats])
            s.set_mode(mode)
            s.tick()
            self.assertEqual(s.stats[-1][:2], [0, 1])

    def test_staggered_exit_and_pause(self):
        s = Simulation(2)
        s.set_mode("Spoofing")
        for _ in range(50):
            s.tick()
            if s.exited:
                break
        self.assertEqual(len(s.exited), 1)
        self.assertEqual(s.mode, "Spoofing")
        self.assertEqual(set(s.state()["affected_ids"]), set(s.targets) - s.exited)
        s.paused = True
        before = list(s.stats)
        s.tick()
        self.assertEqual(s.stats, before)
        s.paused = False
        for _ in range(15):
            s.tick()
        self.assertEqual(s.mode, "Normal")
        self.assertEqual(s.stats[-1][:2], [100, 0])

    def test_lone_grid_vehicle_recovers_without_cluster(self):
        s = Simulation(1)
        s.set_mode("Jamming")
        for _ in range(30):
            s.tick()
        self.assertEqual(s.mode, "Normal")
        self.assertEqual(s.stats[-1][:2], [100, 0])

    def test_position_availability(self):
        s = Simulation()
        # Keep targets inside the zone for this prolonged outage test.
        for v in s.fleet[:2]:
            v.speed = 1
        self.assertEqual(s.stats[-1][4], 100)
        s.set_mode("Jamming")
        for _ in range(5):
            s.tick()
        self.assertEqual(s.stats[-1][0], 60)
        self.assertEqual(s.stats[-1][4], 100)
        for _ in range(55):
            s.tick()
        self.assertEqual(s.stats[-1][4], 60)
        s.set_mode("Normal")
        for _ in range(3):
            s.tick()
        self.assertEqual(s.stats[-1][0], 100)
        self.assertEqual(s.stats[-1][4], 100)

    def test_attack_state_serialization(self):
        # Regression: dead reckoning once returned numpy.bool_, causing
        # FastAPI to fail while encoding state and disconnect the dashboard.
        for mode in ("Spoofing", "Jamming"):
            s = Simulation()
            for action, count in (("Normal", 10), (mode, 60), ("Normal", 5)):
                s.set_mode(action)
                for _ in range(count):
                    s.tick()
                    encoded = jsonable_encoder(s.state())
                    state = json.loads(json.dumps(encoded, allow_nan=False))
                    self.assertEqual(len(state["vehicles"]), 5)
                    self.assertTrue(all(type(v["within_budget"]) is bool for v in state["vehicles"]))
            self.assertEqual(state["stats"][-1][0], 100)
            self.assertEqual(state["stats"][-1][4], 100)

    def test_weighted_path(self):
        a, b = (-3, 0), (2, 0)
        direct = path(a, b)
        safer = path(a, b, point((0, 0)))
        self.assertIn((0, 0), direct)
        self.assertNotIn((0, 0), safer)
        self.assertGreater(len(safer), len(direct))

    def test_formats_and_replay(self):
        with TemporaryDirectory() as tmp:
            generate(tmp)
            rows = list(read(Path(tmp) / "synthetic.csv"))
            self.assertEqual(rows, list(read(Path(tmp) / "synthetic.json")))
            self.assertEqual(len(rows), 130)
            engines = {}
            for r in rows:
                self.assertNotIn("attack", r)
                self.assertNotIn("truth", r)
                d = engines.setdefault(r["vehicle_id"], Detector())
                d.feed(r)
            self.assertFalse(any(d.bad for d in engines.values()))

    def test_heading(self):
        d = Detector()
        r = dict(timestamp=0, latitude=12.97, longitude=77.59, speed=10, heading=90)
        d.feed(r)
        d.feed(dict(r, timestamp=1, longitude=77.59 - 10 / 108500))
        self.assertTrue(d.bad)
