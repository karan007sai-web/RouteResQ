import json, unittest, asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from fastapi.encoders import jsonable_encoder
from simulation import Simulation
from road import match
import numpy as np
from dataset import read
import server

class UpgradeTests(unittest.TestCase):
    def test_fleet_bounds_and_modes(self):
        for size in (1, 5, 25):
            s=Simulation(size)
            for mode in ("Normal","Spoofing","Jamming","Meaconing"):
                s.configure_targets([s.fleet[-1].id])
                s.set_mode(mode)
                for _ in range(4): s.tick()
                state=json.loads(json.dumps(jsonable_encoder(s.state()),allow_nan=False))
                self.assertEqual(len(state["vehicles"]),size)
                self.assertEqual(state["affected_ids"], [] if mode=="Normal" else [s.fleet[-1].id])
                if mode!="Normal": self.assertTrue(s.fleet[-1].d.bad)
                self.assertFalse(any(v.d.bad for v in s.fleet[:-1]))
            s.set_mode("Normal")
            for _ in range(4): s.tick()
            self.assertFalse(any(v.d.bad for v in s.fleet))
        for size in (0,26):
            with self.assertRaises(ValueError): Simulation(size)

    def test_timing_only_and_recovery(self):
        s, control = Simulation(2), Simulation(2)
        v, other = s.fleet
        s.configure_targets([v.id])
        s.set_mode("Meaconing")
        s.tick()
        control.tick()
        expected = dict(control.fleet[0].row)
        expected["gps_timestamp"] -= .75
        self.assertEqual(v.row, expected)
        self.assertEqual(other.row, control.fleet[1].row)
        self.assertTrue(v.d.bad)
        self.assertIn("-750 ms", v.d.reason)
        self.assertFalse(other.d.bad)
        scores = s.state()["detection"]
        self.assertEqual(scores["Meaconing"]["tp"], 1)
        self.assertIsNone(scores["Spoofing"]["f1"])
        s.set_mode("Normal")
        for i in range(3):
            s.tick()
            self.assertEqual(v.d.bad, i < 2)

    def test_clock_threshold_and_legacy(self):
        from detector import Detector
        d = Detector()
        row = Simulation(1).fleet[0].row.copy()
        row.pop("gps_timestamp")
        row["speed"] = 0
        d.feed(row)
        d.feed(dict(row,timestamp=1,gps_timestamp=.75))
        self.assertFalse(d.bad)
        d.feed(dict(row,timestamp=2,gps_timestamp=2.251))
        self.assertTrue(d.bad)

    def test_config(self):
        async def run():
            server.sim=Simulation()
            s=await server.configure(server.Configuration(fleet_size=25,attack_count=25))
            self.assertEqual(len(s["targets"]),25)
            s=await server.command("Jamming")
            for _ in range(4): s=await server.command("tick")
            self.assertEqual(len(s["affected_ids"]),25)
            self.assertEqual(len(s["vehicles"]),25)
            json.dumps(jsonable_encoder(s),allow_nan=False)
            s=await server.configure(server.Configuration(target_ids=[]))
            self.assertEqual(s["targets"],[])
            s=await server.command("reset")
            self.assertEqual(len(s["vehicles"]),25)
            for bad in (server.Configuration(fleet_size=1,attack_count=2), server.Configuration(target_ids=["missing"])):
                with self.assertRaises(Exception) as err:
                    await server.configure(bad)
                self.assertEqual(err.exception.status_code,422)
            self.assertEqual(len(server.sim.fleet),25)
        asyncio.run(run())

    def test_map(self):
        np.testing.assert_allclose(match([45,4],np.pi/2),[45,0])
        np.testing.assert_allclose(match([75,75],np.pi/2),[75,75])
        # Blocked street is not projected onto at its midpoint.
        np.testing.assert_allclose(match([-675,0],np.pi/2),[-675,0])

    def test_scenario_adapter(self):
        from simulation import Simulation
        row=Simulation(1).fleet[0].row
        with TemporaryDirectory() as tmp:
            p=Path(tmp)/"r.json"
            p.write_text(json.dumps([dict(row,scenario_id="a",attack_type="normal",true_latitude=1),dict(row,scenario_id="b")]))
            rows=list(read(p))
            self.assertNotIn("attack_type",rows[0])
            self.assertNotIn("true_latitude",rows[0])
            self.assertEqual(rows[1]["scenario_id"],"b")
            p.write_text(json.dumps([row,row]))
            with self.assertRaises(ValueError): list(read(p))
