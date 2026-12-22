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

    def test_no_graph(self):
        with self.assertRaises(ValueError):
            Streets("test",(0,0),[(1,1,2,2)])
