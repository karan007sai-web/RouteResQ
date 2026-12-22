"""Streaming detector. Only sensor observations enter this module."""

import numpy as np


def xy(lat, lon):
    return np.array([(lon - 77.59) * 108500, (lat - 12.97) * 111000])


class Detector:
    def __init__(self):
        self.t = None
        self.bad = False
        self.good = 0
        self.radius = 3.0

    def feed(self, row):
        t = row["timestamp"]
        fix = None if row["latitude"] is None else xy(row["latitude"], row["longitude"])
        if self.t is None:
            if fix is None:
                raise ValueError("Initial fix required")
            self.pos = fix
            self.t = t
            self.score = 100
            self.reason = "Initial fix"
            return
        dt = t - self.t
        if dt <= 0:
            raise ValueError("Expected increasing timestamps per vehicle")
        self.t = t
        a = np.radians(row["heading"])
        step = row["speed"] * dt
        prediction = self.pos + step * np.array([np.sin(a), np.cos(a)])
        self.score = 0
        self.reason = "GPS fix missing"
        if fix is not None:
            delta = fix - self.pos
            distance = np.linalg.norm(delta)
            angle = (
                abs((np.degrees(np.arctan2(*delta)) + 180 - row["heading"]) % 360 - 180)
                if distance > 3 and step > 3
                else 0
            )
            residual = np.linalg.norm(fix - prediction)
            penalty = (
                4 * max(0, abs(distance - step) - 2)
                + 0.45 * max(0, angle - 12)
                + 3 * max(0, residual - 2)
            )
            self.score = round(max(0, 100 - penalty))
            self.reason = f"{distance:.1f} m GPS vs {step:.1f} m expected · {angle:.0f}° heading difference"
        if self.score < 60:
            self.bad = True
            self.good = 0
        elif self.bad:
            self.good += 1
            if self.good >= 3:
                self.bad = False
        if self.bad:
            self.pos = prediction
            self.radius = float(self.radius + 0.45 * dt + 0.02 * step)
        else:
            self.pos = fix
            self.radius = 3.0
