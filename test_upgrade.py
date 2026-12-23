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
        for size in (1, 5, 10):
            s=Simulation(size)
            for mode in ("Normal","Spoofing","Jamming","NaturalLoss"):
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
        for size in (0,11):
            with self.assertRaises(ValueError): Simulation(size)

    def test_environment_passage(self):
        s, control = Simulation(2), Simulation(2)
        v, other = s.fleet
        s.configure_targets([v.id])
        s.set_mode("NaturalLoss")
        for tick in range(1,16):
            s.tick()
            control.tick()
            state = json.loads(json.dumps(jsonable_encoder(s.state()),allow_nan=False))
            self.assertEqual(other.row, control.fleet[1].row)
            self.assertEqual(v.row["speed"], control.fleet[0].row["speed"])
            self.assertEqual(v.row["latitude"] is None, 4 <= tick <= 9)
            if tick <= 12:
                self.assertEqual(state["environments"], {v.id:"Tunnel" if 4 <= tick <= 9 else "Buildings"})
                if tick <= 3:
                    self.assertNotEqual(v.row["longitude"], control.fleet[0].row["longitude"])
            else:
                self.assertEqual(state["environments"], {})
                self.assertEqual(state["mode"], "Normal")
            self.assertEqual(v.d.bad, tick < 15)
        scores = state["detection"]
        self.assertEqual(scores["NaturalLoss"]["tp"]+scores["NaturalLoss"]["fn"],12)
        self.assertIsNone(scores["Jamming"]["f1"])

    def test_staggered_environment_and_pause(self):
        s = Simulation(2)
        s.set_mode("NaturalLoss")
        for _ in range(4): s.tick()
        self.assertEqual(list(s.state()["environments"].values()), ["Tunnel","Buildings"])
        s.paused = True
        s.tick()
        self.assertEqual(s.t,4)
        s.paused = False
        for _ in range(10): s.tick()
        self.assertEqual(s.state()["affected_ids"],[s.fleet[1].id])
        s.tick()
        self.assertEqual(s.mode,"Normal")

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
            server.default.sim=Simulation()
            s=await server.configure(server.Configuration(fleet_size=10,attack_count=10))
            self.assertEqual(len(s["targets"]),10)
            s=await server.command("Jamming")
            for _ in range(4): s=await server.command("tick")
            self.assertEqual(len(s["affected_ids"]),10)
            self.assertEqual(len(s["vehicles"]),10)
            json.dumps(jsonable_encoder(s),allow_nan=False)
            s=await server.configure(server.Configuration(target_ids=[]))
            self.assertEqual(s["targets"],[])
            s=await server.command("reset")
            self.assertEqual(len(s["vehicles"]),10)
            for bad in (server.Configuration(fleet_size=1,attack_count=2), server.Configuration(target_ids=["missing"])):
                with self.assertRaises(Exception) as err:
                    await server.configure(bad)
                self.assertEqual(err.exception.status_code,422)
            self.assertEqual(len(server.default.sim.fleet),10)
        asyncio.run(run())

    def test_zero_targets(self):
        async def run():
            for mode in ("Spoofing", "Jamming", "NaturalLoss"):
                for empty in (server.Configuration(attack_count=0),
                              server.Configuration(target_ids=[])):
                    with self.subTest(mode=mode, empty=empty):
                        server.default.sim = Simulation(2)
                        await server.command(mode)
                        for _ in range(4):
                            before = await server.command("tick")
                        self.assertTrue(before["affected_ids"])
                        await server.command("pause")
                        state = await server.configure(empty)
                        self.assertTrue(state["paused"])
                        self.assertEqual(state["mode"], "Normal")
                        self.assertEqual(state["affected_ids"], [])
                        self.assertEqual(state["zones"], [])
                        self.assertIsNone(state["zone"])
                        self.assertEqual(state["cluster_count"], 0)
                        self.assertEqual(state["stats"], before["stats"])
                        self.assertEqual((await server.command(mode))["mode"], "Normal")
                        await server.command("resume")
                        for _ in range(3):
                            state = await server.command("tick")
                        self.assertEqual(state["stats"][-1][:2], [100, 0])
                        await server.configure(server.Configuration(attack_count=1))
                        self.assertEqual((await server.command("tick"))["mode"], "Normal")
                        await server.command(mode)
                        self.assertEqual((await server.command("tick"))["affected_ids"], ["AMB-01"])
        original = server.default.sim
        try:
            asyncio.run(run())
        finally:
            server.default.sim = original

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


class SessionTests(unittest.TestCase):
    def test_independent_drives(self):
        from uuid import uuid4
        a, b = uuid4(), uuid4()
        async def run():
            await server.configure(server.Configuration(fleet_size=1), a)
            await server.command("Jamming", a)
            await server.command("tick", a)
            await server.command("pause", b)
            self.assertTrue(server.session(b).sim.paused)
            self.assertFalse(server.session(a).sim.paused)
            self.assertEqual(server.session(a).sim.t, 1)
            self.assertEqual(server.session(b).sim.t, 0)
            self.assertEqual(server.session(b).sim.mode, "Normal")
            self.assertEqual(len(server.session(b).sim.fleet), 5)
            await server.command("reset", b)
            self.assertEqual(server.session(a).sim.mode, "Jamming")
        try:
            asyncio.run(run())
        finally:
            server.sessions.clear()

    def test_session_expiry_and_capacity(self):
        from uuid import uuid4
        from unittest.mock import patch
        a, b, c = uuid4(), uuid4(), uuid4()
        with patch.object(server, "MAX_SESSIONS", 2), patch.object(server, "sessions", server.OrderedDict()):
            server.session(a)
            server.session(b)
            server.session(a)
            server.session(c)
            self.assertEqual(list(server.sessions), [a, c])
            server.sessions[a].last_used -= server.IDLE_SECONDS + 1
            server.session(c)
            self.assertNotIn(a, server.sessions)

class DriftTests(unittest.TestCase):
    def test_small_displacement_then_drift(self):
        from detector import Detector
        d = Detector()
        for t in range(40):
            offset = 5 + (t - 10) if 10 <= t < 32 else 0
            d.feed(dict(timestamp=t, latitude=12.97 + offset / 111000,
                        longitude=77.59 + 12*t / 108500, speed=12, heading=90))
            self.assertEqual(d.score < 60, 10 <= t < 32)
        self.assertFalse(d.bad)

    def test_noise_floor_and_large_displacement(self):
        from detector import Detector
        rng = np.random.default_rng(997)
        d = Detector()
        rejected = 0
        for t in range(100):
            x, y = rng.normal(0, 1.5, 2)
            d.feed(dict(timestamp=t, latitude=12.97+y/111000,
                        longitude=77.59+(12*t+x)/108500, speed=12, heading=90))
            rejected += int(d.score < 60)
        self.assertLessEqual(rejected, 2)
        d.feed(dict(timestamp=100, latitude=12.97+100/111000,
                    longitude=77.59+1200/108500, speed=12, heading=90))
        self.assertTrue(d.bad)
