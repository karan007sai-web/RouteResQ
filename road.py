"""Shared fictional grid topology and bounded nearest-segment matching."""
import numpy as np

def neighbors(u):
    for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
        v = u[0]+dx, u[1]+dy
        if abs(v[0]) > 7 or abs(v[1]) > 5:
            continue
        if (u[1] == v[1] == 0 and min(u[0],v[0]) == -5) or (
            u[1] == v[1] == 1 and min(u[0],v[0]) == 4):
            continue
        yield v

_SEGMENTS = np.array([(u,v) for x in range(-7,8) for y in range(-5,6)
                      for u in [(x,y)] for v in neighbors(u) if u < v], dtype=float)*150
_A = _SEGMENTS[:,0]
_D = _SEGMENTS[:,1]-_A

def match(position, heading, max_distance=18):
    """Nearest heading-compatible segment; abstain beyond a small distance."""
    p = np.asarray(position)
    fractions = np.clip(np.sum((p-_A)*_D,axis=1)/22500,0,1)
    projected = _A + fractions[:,None]*_D
    distances = np.linalg.norm(projected-p,axis=1)
    h = np.array([np.sin(heading),np.cos(heading)])
    alignment = np.abs(_D @ h)/150
    costs = distances + 5*(1-alignment)
    i = int(np.argmin(costs))
    return projected[i].copy() if distances[i] <= max_distance else p.copy()
