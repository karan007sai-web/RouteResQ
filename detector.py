"""CPU-only EKF and provisional Isolation Forest; sensor inputs only."""
import math
from functools import lru_cache
import numpy as np
from sklearn.ensemble import IsolationForest
from road import match

def xy(lat, lon):
    return np.array([(lon - 77.59) * 108500, (lat - 12.97) * 111000])

def wrap(a):
    return (a + np.pi) % (2*np.pi) - np.pi

def features(innovation, heading, step):
    along = np.array([np.sin(heading), np.cos(heading)])
    across = np.array([along[1], -along[0]])
    return [float(innovation @ along), float(innovation @ across), float(step)]

@lru_cache(maxsize=1)
def provisional_model():
    # Independent seeded clean sensor residuals, not benchmark scenarios.
    rng = np.random.default_rng(4721)
    samples = np.column_stack((rng.normal(0, 2, 2048),
                               rng.normal(0, 2, 2048), rng.uniform(0, 20, 2048)))
    return fit_model(samples)

def fit_model(samples):
    return IsolationForest(n_estimators=32, max_samples=256,
                           contamination=0.02, random_state=4721,
                           n_jobs=1).fit(samples)

CLOCK_TOLERANCE_S = 0.25  # Synthetic demo, clocks share a time base.

class Detector:
    def __init__(self, model=None, map_matching=False, streets=None):
        self.t = None
        self.bad = False
        self.good = 0
        self.radius = 3.0
        self.model = model if model is not None else provisional_model()
        self.map_matching = map_matching
        self.streets = streets
        self.ml_score = None

    def feed(self, row):
        t = row["timestamp"]
        fix = None if row["latitude"] is None else xy(row["latitude"], row["longitude"])
        if fix is not None and self.streets:
            lng, lat = self.streets.center
            fix = np.array([(row["longitude"]-lng)*self.streets.scale,
                            (row["latitude"]-lat)*111000])
        gps_t = row.get("gps_timestamp")
        offset = None if gps_t is None else gps_t - t
        self.clock_fault = offset is not None and abs(offset) > CLOCK_TOLERANCE_S
        if self.clock_fault:
            fix = None
        heading = np.radians(row["heading"])
        if self.t is None:
            if fix is None:
                raise ValueError("Initial fix required")
            self.x = np.array([*fix, heading])
            self.P = np.diag([2.25,2.25,0.02])
            self.pos = fix.copy()
            self.t = t
            self.score = 100
            self.reason = "Initial fix"
            return
        dt = t - self.t
        if dt <= 0:
            raise ValueError("Expected increasing timestamps per vehicle")
        self.t = t
        # Heading measurement is independent of GPS. Fuse gyro prediction
        # and compass using scalar Kalman update before nonlinear motion.
        self.x[2] = wrap(self.x[2] + row.get("gz",0)*dt)
        self.P[2,2] += 0.015*dt
        # Compass heading is the primary orientation observation in this demo.
        # Larger gyro process uncertainty permits sharp turns.
        h = np.array([[0.,0.,1.]])
        k = self.P @ h.T / (self.P[2,2] + 0.0003)
        self.x += k[:,0]*wrap(heading-self.x[2])
        self.x[2] = wrap(self.x[2])
        self.P = (np.eye(3)-k@h) @ self.P
        a = self.x[2]
        step = row["speed"] * dt
        F = np.array([[1,0,step*np.cos(a)],[0,1,-step*np.sin(a)],[0,0,1]])
        self.x[:2] += step*np.array([np.sin(a),np.cos(a)])
        self.P = F@self.P@F.T + np.diag([0.8*dt,0.8*dt,0.0005*dt])
        self.score = 0
        self.reason = (f"GPS clock offset {offset*1000:+.0f} ms" if self.clock_fault
                       else "GPS fix missing")
        self.ml_score = None
        if fix is not None:
            innovation = fix-self.x[:2]
            residual = float(np.linalg.norm(innovation))
            self.ml_score = float(self.model.decision_function([features(innovation, heading, step)])[0])
            # Hard physical gate and conservative hybrid ML gate. ML alone
            # cannot reject small residuals or override missing-fix handling.
            gate = min(45.,max(12.,3*np.sqrt(np.trace(self.P[:2,:2]))))
            rejected = residual > gate or (residual > 8 and self.ml_score < 0)
            self.score = int(max(0,100-min(100, max(0,residual-2)*4)))
            if rejected:
                self.score = min(59,self.score)
            else:
                self.score = max(60,self.score)
            self.reason = f"{residual:.1f} m EKF innovation · IF {self.ml_score:+.3f}" + (" · rejected" if rejected else "")
        if self.score < 60:
            self.bad = True
            self.good = 0
        elif self.bad:
            self.good += 1
            if self.good >= 3:
                self.bad = False
        if not self.bad and fix is not None:
            H = np.array([[1.,0.,0.],[0.,1.,0.]])
            R = np.eye(2)*2.25
            K = np.linalg.solve(H@self.P@H.T+R, H@self.P).T
            self.x += K@(fix-H@self.x)
            self.x[2] = wrap(self.x[2])
            A = np.eye(3)-K@H
            self.P = A@self.P@A.T + K@R@K.T
        self.pos = self.x[:2].copy()
        if self.map_matching:
            self.pos = match(self.pos, self.x[2])
        self.radius = float(max(3,2*np.sqrt(np.max(np.linalg.eigvalsh(self.P[:2,:2])))))
