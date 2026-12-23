import json, unittest, math
from streets import Streets
from simulation import Simulation

class StreetTests(unittest.TestCase):
    def test_city_drive(self):
        edges = [(0,0,90,0),(90,0,90,90),(90,90,0,90),(0,90,0,0),(90,0,120,55)]
        for city, center in [("Bengaluru",(77.59,12.97)),("Mumbai",(72.8777,19.076))]:
            roads = Streets(city, center, edges)
            s = Simulation(5,roads)
            for t in range(65):
                if t in (4,22,42):
                    s.set_mode({4:"Spoofing",22:"Jamming",42:"Normal"}[t])
                s.tick()
                for v in s.fleet:
                    a,b = v.trail[-1],v.node
                    self.assertAlmostEqual(math.dist(a,v.truth)+math.dist(b,v.truth),math.dist(a,b))
                    self.assertLess(math.dist(v.d.pos,v.truth),3)
            state=json.loads(json.dumps(s.state(),allow_nan=False))
            self.assertEqual(state["city"],city)
            self.assertLess(abs(state["vehicles"][0]["row"]["longitude"]-center[0]),.01)
            self.assertFalse(any(v.d.bad for v in s.fleet))

    def test_short_edges_turns_and_reverse_use_full_distance(self):
        roads=Streets("turns",(77,13),[(0,0,4,0),(4,0,4,5),(4,5,12,5),(12,5,12,28)])
        sim=Simulation(1,roads)
        car=sim.fleet[0]
        for _ in range(20):
            start=car.truth.copy()
            sim.tick()
            points=[start,*[(x*150,y*150) for x,y in car.output()["crossed"]],car.truth]
            self.assertAlmostEqual(sum(math.dist(a,b) for a,b in zip(points,points[1:])),car.speed)
            a,b=car.trail[-1],car.node
            self.assertAlmostEqual(math.dist(a,car.d.pos)+math.dist(car.d.pos,b), math.dist(a,b))
            self.assertFalse(car.d.bad)

    def test_no_graph(self):
        with self.assertRaises(ValueError):
            Streets("test",(0,0),[(1,1,2,2)])

class ZoneTests(unittest.TestCase):
    def test_crossing_and_overlapping_buffers(self):
        from streets import exposure, RADIUS
        self.assertAlmostEqual(exposure((0,0),(1100,0),[(220,0),(230,0)]), 2*RADIUS+10)
        self.assertEqual(exposure((0,0),(1100,0),[(200,RADIUS)]),0)

    def test_detour_driven_and_cleared(self):
        from simulation import StreetVehicle, FLEET
        edges=[(0,0,1000,0),(0,0,0,250),(0,250,1000,250),(1000,250,1000,0)]
        roads=Streets("test",(77,13),edges)
        v=StreetVehicle(FLEET[0],roads,0)
        v.goal=(1000,0)
        v.plan([(220,0)])
        self.assertTrue(v.detour)
        self.assertEqual(v.route[1],(0,250))
        v.advance([(220,0)])
        self.assertGreater(v.truth[1],0)
        self.assertEqual(v.output()["comparison"], {
            "distance": [1000,1500], "exposure": [360.,0.]})
        self.assertTrue(v.output()["detour"])
        v.plan(None)
        self.assertIsNone(v.output()["comparison"])
        self.assertFalse(v.detour)

    def test_single_alert_and_expiry(self):
        roads=Streets("test",(77,13),[(0,0,100,0),(100,0,300,0),(300,0,550,0)])
        for mode in ("Jamming","Spoofing","NaturalLoss"):
            sim=Simulation(1,roads)
            for _ in range(5): sim.tick()
            sim.set_mode(mode)
            sim.tick()
            self.assertEqual(len(sim.zones),1)
            self.assertFalse(sim.fleet[0].detour)
            sim.set_mode("Normal")
            for _ in range(36): sim.tick()
            self.assertFalse(sim.zones)
