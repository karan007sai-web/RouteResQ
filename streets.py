"""Small, undirected simulation graph from visible OpenMapTiles road segments."""
from collections import defaultdict
import heapq
import math


RADIUS = 180.0  # Illustrative buffer in metres around each first detection.


def exposure(a, b, zones):
    """Length inside the union of report circles, including partial crossings."""
    length = math.dist(a,b)
    if not length or not zones:
        return 0.
    ux, uy = (b[0]-a[0])/length, (b[1]-a[1])/length
    spans = []
    for x,y in zones:
        dx,dy = x-a[0], y-a[1]
        along = dx*ux + dy*uy
        square = RADIUS**2 - (dx*uy-dy*ux)**2
        if square <= 0:
            continue
        half = math.sqrt(square)
        lo,hi = max(0.,along-half), min(length,along+half)
        if hi > lo:
            spans.append((lo,hi))
    end = total = 0.
    for lo,hi in sorted(spans):
        total += max(0., hi-max(lo,end))
        end = max(end,hi)
    return total


class Streets:
    def __init__(self, city, center, edges):
        self.zone_key = None
        self.risks = {}
        self.city = city
        self.center = center
        self.scale = 111320 * math.cos(math.radians(center[1]))
        graph = defaultdict(dict)
        for ax, ay, bx, by in edges:
            a, b = (ax, ay), (bx, by)
            distance = math.dist(a, b)
            if 1 <= distance <= 1500:
                graph[a][b] = graph[b][a] = distance

        remaining = set(graph)
        best = []
        while remaining:
            stack = [remaining.pop()]
            component = []
            while stack:
                node = stack.pop()
                component.append(node)
                for other in graph[node]:
                    if other in remaining:
                        remaining.remove(other)
                        stack.append(other)
            if len(component) > len(best):
                best = component
        if len(best) < 4:
            raise ValueError("No connected streets in this view")
        self.graph = {a: graph[a] for a in best}
        # Distribute starts across the neighborhood, beginning close to center.
        self.starts = [min(best, key=lambda a: math.hypot(*a))]
        separation = {a: math.dist(a, self.starts[0]) for a in best}
        for _ in range(min(24, len(best)-1)):
            node = max(separation, key=separation.get)
            self.starts.append(node)
            for a in best:
                separation[a] = min(separation[a], math.dist(a, node))

    def path(self, start, end, zones=None):
        # Share edge costs across the fleet until the report set changes.
        if zones:
            key = tuple(tuple(z) for z in zones)
            if key != self.zone_key:
                self.risks.clear()
                self.zone_key = key
        previous = {}
        costs = {start: (0, 0.)}
        queue = [(0, 0., start)]
        while queue:
            risk, distance, a = heapq.heappop(queue)
            if (risk, distance) != costs[a]:
                continue
            if a == end:
                route = [a]
                while a != start:
                    a = previous[a]
                    route.append(a)
                return route[::-1]
            for b, length in self.graph[a].items():
                extra = 0
                if zones:
                    edge = (a,b) if a < b else (b,a)
                    if edge not in self.risks:
                        self.risks[edge] = round(exposure(a,b,zones)*1000)
                    extra = self.risks[edge]
                # Prefer less exposure, then the shortest equally exposed route.
                total = (risk+extra, distance+length)
                if b not in costs or total < costs[b]:
                    costs[b] = total
                    previous[b] = a
                    heapq.heappush(queue, (*total,b))
        raise ValueError("Disconnected street graph")
