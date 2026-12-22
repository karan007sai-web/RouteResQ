"""Small, undirected simulation graph from visible OpenMapTiles road segments."""
from collections import defaultdict
import heapq
import math


class Streets:
    def __init__(self, city, center, edges):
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
        previous = {}
        costs = {start: 0.0}
        queue = [(0.0, start)]
        while queue:
            cost, a = heapq.heappop(queue)
            if cost != costs[a]:
                continue
            if a == end:
                route = [a]
                while a != start:
                    a = previous[a]
                    route.append(a)
                return route[::-1]
            for b, length in self.graph[a].items():
                risk = 0
                if zones:
                    mid = ((a[0]+b[0])/2, (a[1]+b[1])/2)
                    risk = max(0, 1-min(math.dist(mid,z) for z in zones)/285)
                total = cost + length*(1+8*risk)
                if total < costs.get(b, math.inf):
                    costs[b] = total
                    previous[b] = a
                    heapq.heappush(queue, (total,b))
        raise ValueError("Disconnected street graph")
