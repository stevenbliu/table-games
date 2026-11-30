"""Board geometry and generation.

Corners are addressed with integer coordinates so shared corners compare equal
without float tolerances. For a pointy-top tile at axial (q, r) the centre is
(2q + r, 3r); one unit is (sqrt(3)/2, 1/2) in world space.
"""

import random
from typing import Dict, List, Optional, Tuple

RESOURCES = ["fire", "earth", "water", "air", "aether"]

TERRAIN = (
    ["earth"] * 4
    + ["water"] * 4
    + ["air"] * 4
    + ["fire"] * 3
    + ["aether"] * 3
    + ["desert"]
)
TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]
PORTS = RESOURCES + ["any"] * 4
# Positions along the 30 coast edges; gaps of 3-4 so no two ports touch.
PORT_SLOTS = [0, 3, 6, 10, 13, 16, 20, 23, 26]

RADIUS = 2
NEIGHBOURS = [(1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1)]
# Clockwise from the top corner.
CORNERS = [(0, -2), (1, -1), (1, 1), (0, 2), (-1, 1), (-1, -1)]

Coord = Tuple[int, int]


class Topology:
    """Static layout shared by every game: 19 tiles, 54 vertices, 72 edges."""

    def __init__(self):
        span = range(-RADIUS, RADIUS + 1)
        self.axial: List[Coord] = [
            (q, r) for r in span for q in span if abs(q + r) <= RADIUS
        ]
        self.vertices: List[Coord] = []
        self.edges: List[Tuple[int, int]] = []
        self.tile_vertices: List[List[int]] = []
        vertex_index: Dict[Coord, int] = {}
        edge_index: Dict[Tuple[int, int], int] = {}
        edge_tiles: Dict[int, int] = {}

        for q, r in self.axial:
            cx, cy = 2 * q + r, 3 * r
            ids = []
            for dx, dy in CORNERS:
                coord = (cx + dx, cy + dy)
                if coord not in vertex_index:
                    vertex_index[coord] = len(self.vertices)
                    self.vertices.append(coord)
                ids.append(vertex_index[coord])
            self.tile_vertices.append(ids)
            for i in range(6):
                a, b = sorted((ids[i], ids[(i + 1) % 6]))
                if (a, b) not in edge_index:
                    edge_index[(a, b)] = len(self.edges)
                    self.edges.append((a, b))
                e = edge_index[(a, b)]
                edge_tiles[e] = edge_tiles.get(e, 0) + 1

        n = len(self.vertices)
        self.vertex_edges: List[List[int]] = [[] for _ in range(n)]
        self.vertex_neighbours: List[List[int]] = [[] for _ in range(n)]
        self.vertex_tiles: List[List[int]] = [[] for _ in range(n)]
        for e, (a, b) in enumerate(self.edges):
            self.vertex_edges[a].append(e)
            self.vertex_edges[b].append(e)
            self.vertex_neighbours[a].append(b)
            self.vertex_neighbours[b].append(a)
        for t, ids in enumerate(self.tile_vertices):
            for v in ids:
                self.vertex_tiles[v].append(t)

        self.coast = self._walk_coast([e for e, c in edge_tiles.items() if c == 1])

    def _walk_coast(self, coast: List[int]) -> List[int]:
        remaining = set(coast)
        edge = min(remaining)
        order = [edge]
        remaining.discard(edge)
        vertex = self.edges[edge][1]
        while remaining:
            edge = next(e for e in self.vertex_edges[vertex] if e in remaining)
            remaining.discard(edge)
            order.append(edge)
            a, b = self.edges[edge]
            vertex = b if a == vertex else a
        return order


TOPOLOGY = Topology()


def _hot_tokens_touch(tokens: Dict[Coord, Optional[int]]) -> bool:
    return any(
        token in (6, 8)
        and any(tokens.get((q + dq, r + dr)) in (6, 8) for dq, dr in NEIGHBOURS)
        for (q, r), token in tokens.items()
    )


def generate_board(rng: random.Random) -> dict:
    """Shuffle terrain, number tokens and ports. 6s and 8s never touch."""
    topo = TOPOLOGY
    terrain = TERRAIN[:]
    rng.shuffle(terrain)
    while True:
        tokens = TOKENS[:]
        rng.shuffle(tokens)
        pool = iter(tokens)
        placed = {
            coord: None if terrain[i] == "desert" else next(pool)
            for i, coord in enumerate(topo.axial)
        }
        if not _hot_tokens_touch(placed):
            break

    port_types = PORTS[:]
    rng.shuffle(port_types)
    return {
        "tiles": [
            {"id": i, "q": q, "r": r, "terrain": terrain[i], "token": placed[(q, r)]}
            for i, (q, r) in enumerate(topo.axial)
        ],
        "ports": [
            {"type": kind, "edge": topo.coast[slot]}
            for kind, slot in zip(port_types, PORT_SLOTS)
        ],
        "robber": terrain.index("desert"),
    }
