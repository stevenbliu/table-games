"""Computer players.

Bots decide from `Game.view`, the same filtered state a human gets, so they never
see hidden hands or cards.
"""

import random
from typing import Dict, List, Optional

from backend.game.catan.board import RESOURCES, TOPOLOGY
from backend.game.catan.engine import COSTS, WIN_POINTS, Game

NAMES = ["Ember", "Gale", "Moss", "Brook", "Quartz", "Cinder"]


def pips(token: Optional[int]) -> int:
    return 6 - abs(7 - token) if token else 0


class _Board:
    """Read-only helpers over one player's view."""

    def __init__(self, view: dict):
        self.view = view
        self.me = view["me"]
        self.seat = self.me["seat"]
        self.hand: Dict[str, int] = self.me["hand"]
        self.legal = self.me["legal"]
        self.tiles = view["tiles"]
        self.buildings = {b["vertex"]: b for b in view["buildings"]}
        self.roads = {r["edge"]: r["owner"] for r in view["roads"]}
        self.ports = {
            v: p["type"] for p in view["ports"] for v in TOPOLOGY.edges[p["edge"]]
        }

    def income(self) -> Dict[str, int]:
        out = {r: 0 for r in RESOURCES}
        for v, b in self.buildings.items():
            if b["owner"] == self.seat:
                for t in TOPOLOGY.vertex_tiles[v]:
                    tile = self.tiles[t]
                    if tile["terrain"] in out:
                        out[tile["terrain"]] += pips(tile["token"])
        return out

    def open(self, vertex: int) -> bool:
        return vertex not in self.buildings and not any(
            v in self.buildings for v in TOPOLOGY.vertex_neighbours[vertex]
        )

    def value(self, vertex: int, income: Dict[str, int]) -> float:
        """Expected income, favouring resources this player lacks."""
        score, seen = 0.0, set()
        for t in TOPOLOGY.vertex_tiles[vertex]:
            tile = self.tiles[t]
            if tile["terrain"] == "desert":
                continue
            score += pips(tile["token"])
            if not income[tile["terrain"]] and tile["terrain"] not in seen:
                score += 1.5
            seen.add(tile["terrain"])
        if vertex in self.ports:
            score += 1
        return score

    def missing(self, kind: str) -> Dict[str, int]:
        return {
            r: n - self.hand[r] for r, n in COSTS[kind].items() if n > self.hand[r]
        }

    def road_goals(self) -> Dict[int, float]:
        """Score each edge by the best settlement spot it leads to."""
        income = self.income()
        mine = {v for v, b in self.buildings.items() if b["owner"] == self.seat}
        for e, owner in self.roads.items():
            if owner == self.seat:
                mine.update(TOPOLOGY.edges[e])
        scores: Dict[int, float] = {}
        for e in range(len(TOPOLOGY.edges)):
            if e in self.roads:
                continue
            best = 0.0
            for start, end in (TOPOLOGY.edges[e], TOPOLOGY.edges[e][::-1]):
                if start not in mine:
                    continue
                blocker = self.buildings.get(end)
                if blocker and blocker["owner"] != self.seat:
                    continue
                if self.open(end) and end not in mine:
                    best = max(best, 1 + self.value(end, income))
                for e2 in TOPOLOGY.vertex_edges[end]:
                    if e2 == e or e2 in self.roads:
                        continue
                    a, b = TOPOLOGY.edges[e2]
                    far = b if a == end else a
                    if far not in mine and self.open(far):
                        best = max(best, 0.6 * self.value(far, income))
            scores[e] = best
        return scores

    def target(self) -> Optional[str]:
        """What to save up for."""
        left = self.view["players"][self.seat]["left"]
        spots = any(
            self.open(v)
            and any(self.roads.get(e) == self.seat for e in TOPOLOGY.vertex_edges[v])
            for v in range(len(TOPOLOGY.vertices))
        )
        options = []
        if left["settlement"] and spots:
            options.append("settlement")
        if left["city"] and left["settlement"] < 5:
            options.append("city")
        if left["settlement"] and left["road"] and not spots:
            if max(self.road_goals().values(), default=0) > 0:
                options.append("road")
        if self.view["deckCount"]:
            options.append("card")
        if not options:
            return None
        return min(options, key=lambda k: sum(self.missing(k).values()))


def choose(game: Game, player_id: str, rng=random) -> Optional[dict]:
    """The next action for a bot the game is waiting on."""
    view = game.view(player_id)
    board = _Board(view)
    phase = view["phase"]
    if phase == "setup":
        return _setup(board)
    if phase == "discard":
        return _discard(board)
    if phase == "robber":
        return _robber(board)
    if phase == "roll":
        return _knight(board, before_roll=True) or {"type": "roll"}
    if phase == "main":
        return _main(board, rng)
    return None


def fallback(game: Game, player_id: str) -> Optional[dict]:
    """A plain legal action, used if a chosen one is ever rejected."""
    view = game.view(player_id)
    if view["phase"] == "main" and not view["freeRoads"]:
        return {"type": "end_turn"}
    return choose(game, player_id)


def answer_offer(game: Game, player_id: str) -> dict:
    """Accept a trade that helps towards the current goal, else decline."""
    board = _Board(game.view(player_id))
    offer = board.view["offer"]
    decline = {"type": "decline_trade"}
    give, get = offer["get"], offer["give"]  # from this bot's side
    if any(board.hand[r] < n for r, n in give.items()):
        return decline
    if board.view["players"][offer["from"]]["points"] >= WIN_POINTS - 2:
        return decline
    target = board.target()
    if not target:
        return decline
    missing = board.missing(target)
    useful = sum(min(n, missing.get(r, 0)) for r, n in get.items())
    spare = all(
        board.hand[r] - n >= COSTS[target].get(r, 0) for r, n in give.items()
    )
    if useful and spare and sum(give.values()) <= sum(get.values()) + 1:
        return {"type": "accept_trade", "give": offer["give"], "get": offer["get"]}
    return decline


def _setup(board: _Board) -> dict:
    if board.legal["settlements"]:
        income = board.income()
        best = max(board.legal["settlements"], key=lambda v: board.value(v, income))
        return {"type": "settlement", "vertex": best}
    goals = board.road_goals()
    best = max(board.legal["roads"], key=lambda e: goals.get(e, 0))
    return {"type": "road", "edge": best}


def _discard(board: _Board) -> dict:
    hand = dict(board.hand)
    out: Dict[str, int] = {}
    target = board.target()
    keep = COSTS[target] if target else {}
    for _ in range(board.me["discard"]):
        r = max(RESOURCES, key=lambda x: (hand[x] - keep.get(x, 0) if hand[x] else -99))
        hand[r] -= 1
        out[r] = out.get(r, 0) + 1
    return {"type": "discard", "resources": out}


def _robber(board: _Board) -> dict:
    players = board.view["players"]

    def score(tile: int) -> float:
        total = 0.0
        for v in TOPOLOGY.tile_vertices[tile]:
            b = board.buildings.get(v)
            if not b:
                continue
            weight = (2 if b["kind"] == "city" else 1) * pips(
                board.tiles[tile]["token"]
            )
            if b["owner"] == board.seat:
                total -= 3 * weight
            elif players[b["owner"]]["active"]:
                total += weight * (1 + players[b["owner"]]["points"] / 5)
        return total + 0.5 * bool(board.legal["robber"][str(tile)])

    tile = max((int(t) for t in board.legal["robber"]), key=score)
    victims = board.legal["robber"][str(tile)]
    victim = max(
        victims,
        key=lambda s: (players[s]["points"], players[s]["handCount"]),
        default=None,
    )
    return {"type": "robber", "tile": tile, "victim": victim}


def _knight(board: _Board, before_roll: bool) -> Optional[dict]:
    if not board.legal["canPlayCard"] or "knight" not in board.me["cards"]:
        return None
    blocked = any(
        board.buildings.get(v, {}).get("owner") == board.seat
        for v in TOPOLOGY.tile_vertices[board.view["robber"]]
    )
    if blocked or not before_roll:
        return {"type": "play_card", "card": "knight"}
    return None


def _main(board: _Board, rng) -> dict:
    legal = board.legal
    goals = board.road_goals()
    if board.view["freeRoads"]:
        best = max(legal["roads"], key=lambda e: (goals.get(e, 0), rng.random()))
        return {"type": "road", "edge": best}

    income = board.income()
    if legal["cities"]:
        best = max(legal["cities"], key=lambda v: board.value(v, income))
        return {"type": "city", "vertex": best}
    if legal["settlements"]:
        best = max(legal["settlements"], key=lambda v: board.value(v, income))
        return {"type": "settlement", "vertex": best}

    target = board.target()
    if legal["roads"]:
        best = max(legal["roads"], key=lambda e: (goals.get(e, 0), rng.random()))
        rich = sum(board.hand.values()) > 7
        if (target == "road" and goals.get(best, 0) > 0) or rich:
            return {"type": "road", "edge": best}

    card = _cards(board, target, goals)
    if card:
        return card
    if legal["canBuyCard"] and (
        target == "card" or target is None or sum(board.hand.values()) > 6
    ):
        return {"type": "buy_card"}

    trade = _bank_trade(board, target)
    return trade or {"type": "end_turn"}


def _cards(board: _Board, target: Optional[str], goals: dict) -> Optional[dict]:
    if not board.legal["canPlayCard"]:
        return None
    cards: List[str] = board.me["cards"]
    knight = _knight(board, before_roll=False)
    if knight:
        return knight
    if "roads" in cards and board.view["players"][board.seat]["left"]["road"]:
        if max(goals.values(), default=0) > 0:
            return {"type": "play_card", "card": "roads"}
    missing = board.missing(target) if target else {}
    if not missing:
        return None
    wanted = max(missing, key=lambda r: missing[r])
    if "monopoly" in cards and sum(
        p["handCount"] for p in board.view["players"] if p["seat"] != board.seat
    ) >= 5:
        return {"type": "play_card", "card": "monopoly", "resource": wanted}
    picks = [r for r, n in missing.items() for _ in range(n)]
    picks = (picks + picks)[:2] if len(picks) < 2 else picks[:2]
    bank = board.view["bank"]
    if "plenty" in cards and all(bank[r] >= picks.count(r) for r in picks):
        return {"type": "play_card", "card": "plenty", "resources": picks}
    return None


def _bank_trade(board: _Board, target: Optional[str]) -> Optional[dict]:
    if not target:
        return None
    missing = board.missing(target)
    wanted = [r for r in missing if board.view["bank"][r] > 0]
    if not wanted:
        return None
    for give in sorted(RESOURCES, key=lambda r: board.me["rates"][r]):
        spare = board.hand[give] - COSTS[target].get(give, 0)
        if give not in missing and spare >= board.me["rates"][give]:
            return {"type": "bank_trade", "give": give, "get": wanted[0]}
    return None
