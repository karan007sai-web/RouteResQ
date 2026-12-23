from streets import RADIUS, exposure
from evaluation import DetectionMetrics
import heapq
import math
from functools import lru_cache
import numpy as np
from detector import Detector
from road import neighbors
from sklearn.cluster import DBSCAN

# Demo operating budget, not a field-certified accuracy threshold.
POSITION_BUDGET_M = 10.0

# Grid coordinates in 150 m blocks. Travelling vehicles visit alternating terminals.
FLEET = [
    ("AMB-01", (-6, -1), (5, 0), (-1, 0), 12),
    ("TRK-02", (6, 2), (-6, 1), (2, 1), 10),
    ("AMB-03", (-5, -2), (3, -1), (-3, -2), 11),
    ("TRK-04", (-5, 2), (4, 4), (-2, 3), 9),
    ("VAN-05", (2, -3), (4, 3), (4, -1), 13),
]


def point(n):
    return np.array(n, dtype=float) * 150


def norm(v):
    return float(np.linalg.norm(v))


@lru_cache(maxsize=32)
def edge_costs(zones):
    costs = {}
    for x in range(-7,8):
        for y in range(-5,6):
            u = (x,y)
            for v in neighbors(u):
                mx,my = (x+v[0])*75,(y+v[1])*75
                risk = max((max(0.,1-math.hypot(mx-zx,my-zy)/285)
                            for zx,zy in zones),default=0.)
                costs[u,v] = 150+1200*risk
    return costs

def path(start,end,zone=None):
    zones = () if zone is None else tuple(tuple(map(float,z)) for z in np.atleast_2d(zone))
    costs = edge_costs(zones)
    queue = [(0,[start])]
    best = {start:0}
    while queue:
        cost,p = heapq.heappop(queue)
        u=p[-1]
        if cost > best[u]:
            continue
        if u == end:
            return p
        for v in neighbors(u):
            new = cost+costs[u,v]
            if new < best.get(v,float("inf")):
                best[v] = new
                heapq.heappush(queue,(new,p+[v]))

class Vehicle:
    def __init__(self, spec):
        self.id, self.start, self.goal, self.node, self.speed = spec
        self.truth = point(self.node)
        self.d = Detector(map_matching=True)
        self.history = []
        self.trail = [list(n) for n in path(self.start, self.node)]
        if self.id == "VAN-05":
            self.trail = [[2, -3], [3, -3], [4, -3], [4, -2], [4, -1]]
        self.heading = 90 if self.id != "VAN-05" else 0
        self.plan(None)
        self.measure(0, "Normal")
        self.latency = None

    def plan(self, zone):
        self.normal = path(self.node, self.goal)
        self.route = path(self.node, self.goal, zone)
        self.warn = zone is not None and any(
            norm(point(n) - z) < 285 for n in self.normal for z in np.atleast_2d(zone)
        )

    def advance(self, zone):
        # Consume the full one-second distance even on short street segments.
        self.crossed = []
        remaining = self.speed
        while remaining > 1e-8:
            end = np.asarray(self.node, dtype=float) if self.d.streets else point(self.node)
            delta = end - self.truth
            distance = norm(delta)
            if distance < 1e-8:
                self._next_segment(zone)
                continue
            if distance > remaining:
                self.truth += delta * (remaining / distance)
                break
            self.truth = end.copy()
            remaining -= distance
            if remaining > 1e-8:
                self.crossed.append((end / 150).tolist())

    def _next_segment(self, zone):
        if self.node == self.goal:
            self.goal, self.start = self.start, self.goal
        self.plan(zone)
        self.trail = (self.trail + [list(self.node)])[-12:]
        self.node = self.route[1]
        self.route = self.route[1:]
        self.normal = (
            self.normal[1:]
            if self.normal[1] == self.node
            else path(self.node, self.goal)
        )

    def measure(self, t, attack):
        prev = self.heading
        delta = self.truth - getattr(self, "last", self.truth)
        self.last = self.truth.copy()
        if norm(delta) > 0:
            self.heading = float(np.degrees(np.arctan2(*delta)) % 360)
        speed = norm(delta) if t else self.speed
        sensor = speed * (1 + 0.009 * np.sin(t + len(self.history)))
        gps = self.truth + np.array([0.6 * np.sin(t), 0.5 * np.cos(t)])
        if attack == "Spoofing":
            gps += np.array([330.0, -215.0])
        # Only synthetic GPS observations change. Motion sensors stay independent.
        if attack == "Buildings":
            gps += np.array([17 * np.cos(t), 14 * np.sin(t)])
        missing = attack in ("Jamming", "Tunnel")
        streets = self.d.streets
        lng, lat = streets.center if streets else (77.59,12.97)
        scale = streets.scale if streets else 108500
        self.row = dict(
            vehicle_id=self.id,
            timestamp=t,
            gps_timestamp=None if missing else t,
            latitude=None if missing else lat + gps[1] / 111000,
            longitude=None if missing else lng + gps[0] / scale,
            speed=sensor,
            heading=self.heading,
            ax=sensor - getattr(self, "previous", sensor),
            ay=0.0,
            az=9.81,
            gx=0.0,
            gy=0.0,
            gz=float(np.radians((self.heading - prev + 180) % 360 - 180)),
        )
        self.previous = sensor
        self.d.feed(self.row)
        # Match only to the scheduled segment. A nearby parallel or previous
        # segment can otherwise win at turns and pin the estimate behind us.
        if t and self.trail:
            scale = 1 if streets else 150
            a = np.asarray(self.trail[-1],dtype=float)*scale
            edge = np.asarray(self.node,dtype=float)*scale - a
            if edge @ edge > 0:
                ratio = np.clip((self.d.x[:2]-a) @ edge / (edge @ edge),0,1)
                projected = a + ratio*edge
                if norm(projected-self.d.x[:2]) <= 18:
                    self.d.pos = projected
        self.history = (self.history + [self.d.score])[-40:]

    def output(self):
        d = self.d
        remaining = norm(point(self.node) - d.pos)
        return dict(
            id=self.id,
            pos=(d.pos / 150).tolist(),
            crossed=getattr(self, "crossed", []),
            ml_score=d.ml_score,
            # The simulated odometer counts the full turn, whereas the
            # filter uses the net motion vector between consecutive fixes.
            speed=round(self.speed * 3.6),
            heading=self.heading,
            score=d.score,
            reason=d.reason,
            dr=d.bad,
            good=d.good,
            error=round(d.radius, 1),
            within_budget=bool(d.radius <= POSITION_BUDGET_M),
            latency=self.latency,
            warn=self.warn,
            detour=self.normal != self.route,
            trail=self.trail,
            route=self.route,
            normal=self.normal,
            history=self.history,
            distances=[
                round(remaining + 150 * (len(p) - 1)) for p in [self.normal, self.route]
            ],
            row=self.row,
        )


class StreetVehicle(Vehicle):
    def __init__(self, spec, streets, index):
        self.id, self.speed = spec[0], spec[-1]
        self.streets = streets
        starts = streets.starts
        self.node = self.start = starts[index % len(starts)]
        self.goal = max(starts, key=lambda b: math.dist(self.node,b))
        self.truth = np.array(self.node, dtype=float)
        self.d = Detector(streets=streets)
        self.heading = 0
        self.history = []
        self.trail = []
        self.plan(None)
        self.measure(0, "Normal")
        self.latency = None

    def plan(self, zones):
        self.normal = self.streets.path(self.node, self.goal)
        self.route = self.normal[:]
        self.original = []
        self.comparison = None
        self.detour = False
        self.warn = False
        if not zones:
            return
        def inside(line):
            return sum(exposure(a,b,zones) for a,b in zip(line,line[1:]))
        baseline = inside(self.normal)
        self.warn = bool(baseline or exposure(self.d.pos, self.node, zones))
        if baseline:
            alternative = self.streets.path(self.node, self.goal, zones)
            remaining = inside(alternative)
            def length(line):
                return sum(math.dist(a,b) for a,b in zip(line,line[1:]))
            self.comparison = {
                "distance": [round(length(self.normal)), round(length(alternative))],
                "exposure": [round(baseline, 1), round(remaining, 1)],
            }
            if remaining + .01 < baseline:
                self.route = alternative
                self.detour = True
                self.original = self.normal[:]

    def _next_segment(self, zones):
        if self.node == self.goal:
            self.goal, self.start = self.start, self.goal
            self.plan(zones)
        if self.detour and self.route == self.normal and self.node in self.original:
            self.detour = False
            self.original = []
        self.trail = (self.trail+[self.node])[-10:]
        self.route = self.route[1:]
        self.node = self.route[0]
        self.normal = (self.normal[1:] if self.normal[1] == self.node
                       else self.streets.path(self.node, self.goal))
        if self.warn and not self.detour:
            self.warn = any(exposure(a,b,zones) for a,b in zip(self.trail[-1:]+self.route,self.route))

    def output(self):
        out = super().output()
        out["detour"] = self.detour
        out["comparison"] = self.comparison if self.detour else None
        out["original"] = [[x/150,y/150] for x,y in self.original]
        for key in ("trail","route","normal"):
            out[key] = [[x/150,y/150] for x,y in getattr(self,key)]
        out["distances"] = [round(math.dist(self.node,self.d.pos)+
            sum(math.dist(a,b) for a,b in zip(line,line[1:])))
            for line in (self.normal,self.route)]
        return out


class Simulation:
    def __init__(self, fleet_size=5, streets=None):
        self.streets = streets
        if not 1 <= fleet_size <= 10:
            raise ValueError("Fleet size must be 1–10")
        self.t = 0
        self.metrics = DetectionMetrics()
        self.paused = False
        self.mode = "Normal"
        specs = list(FLEET)
        for i in range(5,10):
            x, y = (i*3)%13-6, (i*2)%9-4
            specs.append((f"{['AMB','TRK','VAN'][i%3]}-{i+1:02}", (x,y), (-x if x else 6,-y), (x,y), 8+i%6))
        specs = [(*spec[:-1], spec[-1]*1.2) for spec in specs]
        self.fleet = [StreetVehicle(s, streets, i) if streets else Vehicle(s)
                      for i,s in enumerate(specs[:fleet_size])]
        # Default nearby targets preserve the existing demo. No ground truth is
        # used by the detector or clustering; targets are simulator settings.
        self.targets = [v.id for v in self.fleet[:min(2,fleet_size)]]
        self.onset = 0
        self.exited = set()
        self.zones = []
        self.cluster_count = 0
        self.events = []
        self.reports = {}
        self.zone = None
        self.stats = []
        self.log("System", "Simulation initialized")
        self.log("Fleet", f"{fleet_size} vehicles connected")
        self.log("GPS", "All navigation signals stable")
        self.record()

    def log(self, source, message, level="ok"):
        self.events = self.events[:199]
        self.events.insert(
            0, dict(t=self.t, source=source, message=message, level=level)
        )

    def start_scenario(self):
        self.onset = self.t
        self.exited.clear()
        if self.mode in ("Jamming", "Spoofing"):
            # Anchor a new run to fresh reports, even during GPS recovery.
            self.reports.clear()

    @property
    def zone_radius(self):
        return RADIUS if self.streets else 285

    def check_exit(self, v):
        if self.mode not in ("Jamming", "Spoofing") or not self.affected(v.id):
            return
        report = self.reports.get(v.id)
        if report is None:
            return
        # Overlapping circles form one exposure area. A lone grid report
        # may have no DBSCAN circle, so use its first fix as a local buffer.
        if any(norm(v.truth - center) <= self.zone_radius for center in self.zones):
            return
        if not any(norm(report[1] - center) <= self.zone_radius for center in self.zones):
            if norm(v.truth - report[1]) <= self.zone_radius:
                return
        self.exited.add(v.id)
        self.log(v.id, "Left risk area · Checking GPS fixes", "info")

    def set_mode(self, mode):
        if mode != "Normal" and not self.targets:
            self.log("Simulator", "Select at least one vehicle to start a scenario", "info")
            return
        if self.mode == mode:
            return
        self.mode = mode
        self.start_scenario()
        self.log(
            "Simulator",
            mode + " navigation" if mode == "Normal" else ("Environmental signal loss enabled" if mode == "NaturalLoss" else mode + " enabled"),
            "info",
        )

    def configure_targets(self, ids):
        known = {v.id for v in self.fleet}
        if len(ids) != len(set(ids)) or not set(ids) <= known:
            raise ValueError("Targets must be unique existing vehicle IDs")
        self.targets = list(ids)
        if not self.targets:
            # Stop injection immediately, even while paused. Keep detector
            # history intact until fresh GPS readings confirm recovery.
            self.set_mode("Normal")
            self.reports.clear()
            self.update_zones()
        else:
            self.start_scenario()
        self.log("Simulator", f"{len(ids)} synthetic targets configured", "info")

    def environment(self, vehicle_id):
        if self.mode != "NaturalLoss" or vehicle_id not in self.targets:
            return None
        elapsed = self.t - self.onset - (1 if vehicle_id == self.targets[0] else 3)
        if 0 <= elapsed < 12:
            return "Tunnel" if 3 <= elapsed < 9 else "Buildings"
        return None

    def affected(self, vehicle_id):
        if self.mode == "NaturalLoss":
            return self.environment(vehicle_id) is not None
        if self.mode == "Normal" or vehicle_id not in self.targets or vehicle_id in self.exited:
            return False
        return self.t-self.onset >= (1 if vehicle_id == self.targets[0] else 3)

    def tick(self):
        if self.paused:
            return
        self.t += 1
        if self.mode == "NaturalLoss" and self.targets and self.t-self.onset > (14 if len(self.targets)>1 else 12):
            self.log("Simulator", "Clear sky · Checking GPS fixes", "info")
            self.set_mode("Normal")
        for v in self.fleet:
            before = v.warn
            v.advance(self.zones if self.zones else None)
            if v.warn and not before:
                self.log(v.id, "Approaching weak GPS coverage", "warn")
            was = v.d.bad
            self.check_exit(v)
            affected = self.affected(v.id)
            second = v.id in self.targets[1:]
            attack = self.mode if affected else "Normal"
            stage = self.environment(v.id)
            if stage and v.id == self.targets[0] and self.t-self.onset in (1,4,10):
                self.log("Simulator", "Tunnel · GPS blocked" if stage == "Tunnel" else "Tall buildings · GPS reflections", "info")
            v.measure(self.t, stage or attack)
            self.metrics.observe(attack, v.d.score < 60)
            if v.d.bad and (not was or (affected and v.id not in self.reports)):
                v.latency = max(1, self.t - self.onset - (2 if second else 0)) if affected else None
                self.reports[v.id] = (self.t, v.d.pos.copy())
                self.log(
                    v.id,
                    (v.d.reason if v.d.clock_fault else "Signal lost" if v.row["latitude"] is None else "GPS mismatch")
                    + " · Dead reckoning active",
                    "danger",
                )
            if was and not v.d.bad:
                self.log(v.id, "GPS restored after 3 consistent fixes")
        if self.mode in ("Jamming", "Spoofing") and self.targets and self.exited == set(self.targets):
            self.reports.clear()
            self.set_mode("Normal")
        self.reports = {
            k: r
            for k, r in self.reports.items()
            if self.t - r[0] < 35 or next(v for v in self.fleet if v.id == k).d.bad
        }
        self.update_zones()
        self.record()

    def update_zones(self):
        # DBSCAN over distinct vehicle reports; only estimated report positions.
        new = []
        reports = sorted(self.reports.items())
        if len(reports) >= 2:
            positions = np.array([r[1][1] for r in reports])
            labels = DBSCAN(eps=650, min_samples=2, n_jobs=1, algorithm="kd_tree").fit_predict(positions)
            for label in sorted(set(labels)-{-1}):
                points = positions[labels == label]
                new.append(points.mean(axis=0))
        self.cluster_count = len(new)
        # A single alert is actionable on streets even without corroboration.
        # Keep the first estimated fix stable instead of chasing moving vehicles.
        if self.streets:
            new = [r[1] for _,r in reports]
        changed = len(new) != len(self.zones) or any(
            norm(a-b)>1 for a,b in zip(new,self.zones))
        if changed:
            self.zones = new
            self.zone = new[0] if new else None
            for v in self.fleet:
                v.plan(new if new else None)
                if v.warn:
                    self.log(v.id, "Approaching risk area" + (" · Route changed" if v.normal != v.route else " · No lower-exposure route"), "warn")
            self.log("Network", f"{len(new)} suspected zone(s) · {len(reports)} reports" if new else "Zones expired", "danger" if new else "ok")

    def record(self):
        self.stats = (
            self.stats
            + [
                [
                    round(sum(v.d.score for v in self.fleet) / len(self.fleet)),
                    sum(bool(v.d.bad) for v in self.fleet),
                    max(v.d.radius for v in self.fleet),
                    sum(v.previous for v in self.fleet) * 0.72,
                    round(100 * sum(v.d.radius <= POSITION_BUDGET_M for v in self.fleet) / len(self.fleet)),
                ]
            ]
        )[-50:]

    def state(self):
        return dict(
            t=self.t,
            city=self.streets.city if self.streets else None,
            center=self.streets.center if self.streets else [77.59,12.97],
            mode=self.mode,
            environments={v.id: stage for v in self.fleet if (stage := self.environment(v.id))},
            detection=self.metrics.snapshot(),
            paused=self.paused,
            vehicles=[v.output() for v in self.fleet],
            zone=None if self.zone is None else (self.zone / 150).tolist(),
            zones=[(z / 150).tolist() for z in self.zones],
            zone_radius_m=self.zone_radius,
            cluster_count=self.cluster_count,
            targets=self.targets,
            affected_ids=[v.id for v in self.fleet if self.affected(v.id)],
            events=self.events[:200],
            stats=self.stats,
            position_budget_m=POSITION_BUDGET_M,
        )
