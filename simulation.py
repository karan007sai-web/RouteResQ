import heapq
import numpy as np
from detector import Detector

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


def path(start, end, zone=None):
    queue = [(0, [start])]
    seen = set()
    while queue:
        cost, p = heapq.heappop(queue)
        u = p[-1]
        if u in seen:
            continue
        if u == end:
            return p
        seen.add(u)
        for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
            v = u[0] + dx, u[1] + dy
            # Blocks without through streets force turns along the corridors.
            if (u[1] == v[1] == 0 and min(u[0], v[0]) == -5) or (
                u[1] == v[1] == 1 and min(u[0], v[0]) == 4
            ):
                continue
            if abs(v[0]) > 7 or abs(v[1]) > 5 or v in seen:
                continue
            risk = (
                0
                if zone is None
                else max(0, 1 - norm((point(u) + point(v)) / 2 - zone) / 285)
            )
            heapq.heappush(queue, (cost + 150 + 1200 * risk, p + [v]))


class Vehicle:
    def __init__(self, spec):
        self.id, self.start, self.goal, self.node, self.speed = spec
        self.truth = point(self.node)
        self.d = Detector()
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
            norm(point(n) - zone) < 285 for n in self.normal
        )

    def advance(self, zone):
        if norm(point(self.node) - self.truth) < 0.001:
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
        dv = point(self.node) - self.truth
        self.truth += dv * min(1, self.speed / norm(dv))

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
        missing = attack == "Jamming"
        self.row = dict(
            vehicle_id=self.id,
            timestamp=t,
            latitude=None if missing else 12.97 + gps[1] / 111000,
            longitude=None if missing else 77.59 + gps[0] / 108500,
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
        self.history = (self.history + [self.d.score])[-40:]

    def output(self):
        d = self.d
        remaining = norm(point(self.node) - d.pos)
        return dict(
            id=self.id,
            pos=list(d.pos / 150),
            speed=round(self.row["speed"] * 3.6),
            heading=self.heading,
            score=d.score,
            reason=d.reason,
            dr=d.bad,
            good=d.good,
            error=round(d.radius, 1),
            within_budget=bool(d.radius <= POSITION_BUDGET_M),
            latency=self.latency,
            warn=self.warn,
            trail=self.trail,
            route=self.route,
            normal=self.normal,
            history=self.history,
            distances=[
                round(remaining + 150 * (len(p) - 1)) for p in [self.normal, self.route]
            ],
            row=self.row,
        )


class Simulation:
    def __init__(self):
        self.t = 0
        self.paused = False
        self.mode = "Normal"
        self.fleet = [Vehicle(s) for s in FLEET]
        self.events = []
        self.reports = {}
        self.zone = None
        self.stats = []
        self.log("System", "Simulation initialized")
        self.log("Fleet", "5 vehicles connected")
        self.log("GPS", "All navigation signals stable")
        self.record()

    def log(self, source, message, level="ok"):
        self.events = self.events[:199]
        self.events.insert(
            0, dict(t=self.t, source=source, message=message, level=level)
        )

    def set_mode(self, mode):
        if self.mode == mode:
            return
        if self.mode == "Normal" and mode != "Normal":
            pairs = [
                (norm(a.truth - b.truth), a.id, b.id)
                for i, a in enumerate(self.fleet)
                for b in self.fleet[i + 1 :]
            ]
            _, a, b = next((p for p in pairs if p[0] < 450), min(pairs))
            self.targets = [a, b]
        self.mode = mode
        self.onset = self.t
        self.log(
            "Simulator",
            mode + " navigation" if mode == "Normal" else mode + " enabled",
            "info",
        )

    def tick(self):
        if self.paused:
            return
        self.t += 1
        for v in self.fleet:
            before = v.warn
            v.advance(self.zone)
            if v.warn and not before:
                self.log(v.id, "Approaching suspected interference", "warn")
            was = v.d.bad
            second = self.mode != "Normal" and v.id == self.targets[1]
            affected = self.mode != "Normal" and (
                v.id == self.targets[0] or (second and self.t - self.onset >= 3)
            )
            attack = self.mode if affected else "Normal"
            v.measure(self.t, attack)
            if v.d.bad and not was:
                v.latency = self.t - self.onset - (2 if second else 0)
                self.reports[v.id] = (self.t, v.d.pos.copy())
                self.log(
                    v.id,
                    ("Signal lost" if v.row["latitude"] is None else "GPS mismatch")
                    + " · Dead reckoning active",
                    "danger",
                )
            if was and not v.d.bad:
                self.log(v.id, "GPS restored after 3 consistent fixes")
        self.reports = {
            k: r
            for k, r in self.reports.items()
            if self.t - r[0] < 35 or next(v for v in self.fleet if v.id == k).d.bad
        }
        new = None
        if len(self.reports) >= 2:
            a, b = [r[1] for r in sorted(self.reports.values(), key=lambda r: -r[0])][
                :2
            ]
            if norm(a - b) <= 650:
                new = (a + b) / 2
        if (new is None) != (self.zone is None) or (
            new is not None and norm(new - self.zone) > 1
        ):
            self.zone = new

            for v in self.fleet:
                v.plan(new)
                if v.warn:
                    self.log(
                        v.id,
                        "Approaching risk area"
                        + (
                            " · Route changed"
                            if v.normal != v.route
                            else " · Monitoring"
                        ),
                        "warn",
                    )

            self.log(
                "Network",
                (
                    "Zone expired"
                    if new is None
                    else "2 reports · Suspected interference zone"
                ),
                "ok" if new is None else "danger",
            )
        self.record()

    def record(self):
        self.stats = (
            self.stats
            + [
                [
                    round(sum(v.d.score for v in self.fleet) / 5),
                    sum(v.d.bad for v in self.fleet),
                    max(v.d.radius for v in self.fleet),
                    sum(v.previous for v in self.fleet) * 0.72,
                    round(100 * sum(v.d.radius <= POSITION_BUDGET_M for v in self.fleet) / len(self.fleet)),
                ]
            ]
        )[-50:]

    def state(self):
        return dict(
            t=self.t,
            mode=self.mode,
            paused=self.paused,
            vehicles=[v.output() for v in self.fleet],
            zone=None if self.zone is None else list(self.zone / 150),
            events=self.events[:200],
            stats=self.stats,
            position_budget_m=POSITION_BUDGET_M,
        )
