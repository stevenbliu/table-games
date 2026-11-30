"""Server-side rules. Pure state machine: no sockets, no HTTP, no clock.

Every change goes through `Game.apply(player_id, action)`, which either applies
the whole action or raises `RuleError` and leaves the game untouched.
"""

import copy
import random
from typing import Any, Dict, List, Optional

from backend.game.catan.board import RESOURCES, TOPOLOGY, generate_board

COSTS = {
    "road": {"brick": 1, "wood": 1},
    "settlement": {"brick": 1, "wood": 1, "wool": 1, "grain": 1},
    "city": {"grain": 2, "ore": 3},
    "card": {"wool": 1, "grain": 1, "ore": 1},
}
PIECES = {"road": 15, "settlement": 5, "city": 4}
DECK = (
    ["knight"] * 14
    + ["victory"] * 5
    + ["roads"] * 2
    + ["plenty"] * 2
    + ["monopoly"] * 2
)
BANK_SIZE = 19
HAND_LIMIT = 7
WIN_POINTS = 10
MIN_PLAYERS, MAX_PLAYERS = 2, 4
COLORS = ["#e5484d", "#3e8ef7", "#f4f1ea", "#9b4fd8"]
LOG_LIMIT = 120


class RuleError(Exception):
    """The action is not allowed. The message is shown to the player."""


def _bundle(value: Any) -> Dict[str, int]:
    """Validate an untrusted {resource: count} mapping."""
    if not isinstance(value, dict):
        raise RuleError("Invalid resources")
    out = {}
    for key, count in value.items():
        if key not in RESOURCES or type(count) is not int or not 0 <= count <= 95:
            raise RuleError("Invalid resources")
        if count:
            out[key] = count
    return out


def _index(value: Any, size: int, what: str) -> int:
    if type(value) is not int or not 0 <= value < size:
        raise RuleError(f"Invalid {what}")
    return value


def _resource(value: Any) -> str:
    if not isinstance(value, str) or value not in RESOURCES:
        raise RuleError("Choose a resource")
    return value


class Game:
    def __init__(self, players: List[dict], seed: Optional[int] = None):
        if not MIN_PLAYERS <= len(players) <= MAX_PLAYERS:
            raise RuleError(f"Needs {MIN_PLAYERS}-{MAX_PLAYERS} players")
        self.rng = random.Random(seed) if seed is not None else random.SystemRandom()
        self.board = generate_board(self.rng)
        self.robber: int = self.board["robber"]
        self.players = [
            {
                "id": p["id"],
                "name": p["name"],
                "color": COLORS[i],
                "hand": {r: 0 for r in RESOURCES},
                "cards": [],  # playable
                "new_cards": [],  # bought this turn
                "knights": 0,
                "active": True,
            }
            for i, p in enumerate(players)
        ]
        self.bank = {r: BANK_SIZE for r in RESOURCES}
        self.deck = DECK[:]
        self.rng.shuffle(self.deck)
        self.buildings: Dict[int, dict] = {}  # vertex -> {owner, kind}
        self.roads: Dict[int, int] = {}  # edge -> owner
        n = len(players)
        self.setup_queue = list(range(n)) + list(reversed(range(n)))
        self.setup_vertex: Optional[int] = None
        self.current = 0
        self.phase = "setup"
        self.dice: Optional[List[int]] = None
        self.discards: Dict[int, int] = {}
        self.resume = "main"  # phase to return to after the robber
        self.free_roads = 0
        self.card_played = False
        self.offer: Optional[dict] = None
        self.longest_road: Optional[int] = None
        self.largest_army: Optional[int] = None
        self.winner: Optional[int] = None
        self.turn = 1
        self.log: List[dict] = []
        self.log_count = 0
        self._note("started")

    # ------------------------------------------------------------------ public

    def seat(self, player_id: Optional[str]) -> Optional[int]:
        return next(
            (i for i, p in enumerate(self.players) if p["id"] == player_id), None
        )

    def apply(self, player_id: str, action: Any) -> None:
        seat = self.seat(player_id)
        if seat is None:
            raise RuleError("You are not in this game")
        if self.phase == "over":
            raise RuleError("The game is over")
        if not self.players[seat]["active"]:
            raise RuleError("You have left this game")
        kind = action.get("type") if isinstance(action, dict) else None
        handler = self._HANDLERS.get(kind) if isinstance(kind, str) else None
        if handler is None:
            raise RuleError("Unknown action")
        before = {k: copy.deepcopy(v) for k, v in self.__dict__.items() if k != "rng"}
        try:
            handler(self, seat, action)
            self._update_awards()
            self._check_win()
        except Exception:
            self.__dict__.update(before)
            raise

    def waiting_on(self) -> List[int]:
        """Seats the game cannot continue without."""
        if self.phase == "over":
            return []
        if self.phase == "discard":
            return sorted(self.discards)
        return [self.current]

    def points(self, seat: int, include_hidden: bool) -> int:
        total = sum(
            1 if b["kind"] == "settlement" else 2
            for b in self.buildings.values()
            if b["owner"] == seat
        )
        total += 2 * (self.longest_road == seat) + 2 * (self.largest_army == seat)
        if include_hidden:
            p = self.players[seat]
            total += (p["cards"] + p["new_cards"]).count("victory")
        return total

    def view(self, player_id: Optional[str]) -> dict:
        """State as one player may see it: other hands and cards stay hidden."""
        me = self.seat(player_id)
        over = self.phase == "over"
        players = [
            {
                "seat": i,
                "id": p["id"],
                "name": p["name"],
                "color": p["color"],
                "active": p["active"],
                "handCount": sum(p["hand"].values()),
                "cardCount": len(p["cards"]) + len(p["new_cards"]),
                "knights": p["knights"],
                "points": self.points(i, include_hidden=over or i == me),
                "roadLength": self._road_length(i),
                "left": {k: self._pieces_left(i, k) for k in PIECES},
            }
            for i, p in enumerate(self.players)
        ]
        mine = None
        if me is not None:
            p = self.players[me]
            mine = {
                "seat": me,
                "hand": dict(p["hand"]),
                "cards": list(p["cards"]),
                "newCards": list(p["new_cards"]),
                "discard": self.discards.get(me, 0),
                "rates": {r: self._rate(me, r) for r in RESOURCES},
                "legal": self._legal(me),
            }
        return {
            "phase": self.phase,
            "turn": self.turn,
            "current": self.current,
            "dice": self.dice,
            "tiles": self.board["tiles"],
            "vertices": [{"x": x, "y": y} for x, y in TOPOLOGY.vertices],
            "edges": [list(e) for e in TOPOLOGY.edges],
            "ports": self.board["ports"],
            "robber": self.robber,
            "buildings": [{"vertex": v, **b} for v, b in self.buildings.items()],
            "roads": [{"edge": e, "owner": o} for e, o in self.roads.items()],
            "bank": dict(self.bank),
            "deckCount": len(self.deck),
            "players": players,
            "me": mine,
            "waitingOn": self.waiting_on(),
            "freeRoads": self.free_roads,
            "setupVertex": self.setup_vertex,
            "offer": copy.deepcopy(self.offer),
            "longestRoad": self.longest_road,
            "largestArmy": self.largest_army,
            "winner": self.winner,
            "costs": COSTS,
            "log": [self._event_for(e, me) for e in self.log],
        }

    # ----------------------------------------------------------------- helpers

    def _note(
        self,
        kind: str,
        seat: Optional[int] = None,
        secret: Optional[dict] = None,
        knows: Optional[List[int]] = None,
        **details: Any,
    ) -> None:
        """Record what happened. Everyone sees it, except that `secret` is only
        shown to the seats in `knows`. Turn 0 is the setup."""
        self.log_count += 1
        self.log.append(
            {
                "n": self.log_count,
                "turn": 0 if self.phase == "setup" else self.turn,
                "current": self.current,
                "kind": kind,
                "seat": seat,
                **details,
                "_secret": secret,
                "_knows": knows or [],
            }
        )
        del self.log[:-LOG_LIMIT]

    def _event_for(self, event: dict, seat: Optional[int]) -> dict:
        shown = {k: copy.deepcopy(v) for k, v in event.items() if k[0] != "_"}
        if event["_secret"] and seat in event["_knows"]:
            shown.update(event["_secret"])
        return shown

    def _name(self, seat: int) -> str:
        return self.players[seat]["name"]

    def _need_turn(self, seat: int, *phases: str) -> None:
        if seat != self.current:
            raise RuleError("It is not your turn")
        if self.phase not in phases:
            raise RuleError("You can't do that right now")

    def _no_free_roads(self) -> None:
        if self.free_roads:
            raise RuleError("Place your free roads first")

    def _pieces_left(self, seat: int, kind: str) -> int:
        if kind == "road":
            used = sum(o == seat for o in self.roads.values())
        else:
            used = sum(
                b["owner"] == seat and b["kind"] == kind
                for b in self.buildings.values()
            )
        return PIECES[kind] - used

    def _has(self, seat: int, cost: Dict[str, int]) -> bool:
        hand = self.players[seat]["hand"]
        return all(hand[r] >= n for r, n in cost.items())

    def _pay(self, seat: int, cost: Dict[str, int]) -> None:
        if not self._has(seat, cost):
            raise RuleError("You don't have enough resources")
        for r, n in cost.items():
            self.players[seat]["hand"][r] -= n
            self.bank[r] += n

    def _gain(self, seat: int, resource: str, n: int) -> int:
        n = min(n, self.bank[resource])
        self.bank[resource] -= n
        self.players[seat]["hand"][resource] += n
        return n

    def _rate(self, seat: int, resource: str) -> int:
        rate = 4
        for port in self.board["ports"]:
            if any(
                self.buildings.get(v, {}).get("owner") == seat
                for v in TOPOLOGY.edges[port["edge"]]
            ):
                if port["type"] == resource:
                    return 2
                if port["type"] == "any":
                    rate = 3
        return rate

    def _open_vertex(self, vertex: int) -> bool:
        return vertex not in self.buildings and not any(
            v in self.buildings for v in TOPOLOGY.vertex_neighbours[vertex]
        )

    def _can_settle(self, seat: int, vertex: int) -> bool:
        return self._open_vertex(vertex) and any(
            self.roads.get(e) == seat for e in TOPOLOGY.vertex_edges[vertex]
        )

    def _can_road(self, seat: int, edge: int) -> bool:
        if edge in self.roads:
            return False
        for v in TOPOLOGY.edges[edge]:
            building = self.buildings.get(v)
            if building:
                if building["owner"] == seat:
                    return True
                continue  # an opponent's building blocks passing through
            if any(self.roads.get(e) == seat for e in TOPOLOGY.vertex_edges[v]):
                return True
        return False

    def _road_spots(self, seat: int) -> List[int]:
        if self._pieces_left(seat, "road") <= 0:
            return []
        return [e for e in range(len(TOPOLOGY.edges)) if self._can_road(seat, e)]

    def _victims(self, seat: int, tile: int) -> List[int]:
        owners = {
            self.buildings[v]["owner"]
            for v in TOPOLOGY.tile_vertices[tile]
            if v in self.buildings
        }
        return sorted(
            o
            for o in owners
            if o != seat and sum(self.players[o]["hand"].values()) > 0
        )

    def _legal(self, seat: int) -> dict:
        """Moves to highlight for this player. Costs are already considered."""
        legal: dict = {
            "settlements": [],
            "cities": [],
            "roads": [],
            "robber": {},
            "canBuyCard": False,
            "canPlayCard": False,
        }
        if seat != self.current or self.phase == "over":
            return legal
        vertices = range(len(TOPOLOGY.vertices))
        if self.phase == "setup":
            if self.setup_vertex is None:
                legal["settlements"] = [v for v in vertices if self._open_vertex(v)]
            else:
                legal["roads"] = [
                    e
                    for e in TOPOLOGY.vertex_edges[self.setup_vertex]
                    if e not in self.roads
                ]
        elif self.phase == "robber":
            legal["robber"] = {
                str(t): self._victims(seat, t)
                for t in range(len(TOPOLOGY.axial))
                if t != self.robber
            }
        elif self.phase == "main" and self.free_roads:
            legal["roads"] = self._road_spots(seat)
        elif self.phase == "main":
            if self._has(seat, COSTS["road"]):
                legal["roads"] = self._road_spots(seat)
            if self._has(seat, COSTS["settlement"]) and self._pieces_left(
                seat, "settlement"
            ):
                legal["settlements"] = [
                    v for v in vertices if self._can_settle(seat, v)
                ]
            if self._has(seat, COSTS["city"]) and self._pieces_left(seat, "city"):
                legal["cities"] = [
                    v
                    for v, b in self.buildings.items()
                    if b["owner"] == seat and b["kind"] == "settlement"
                ]
            legal["canBuyCard"] = bool(self.deck) and self._has(seat, COSTS["card"])
        if self.phase in ("roll", "main"):
            legal["canPlayCard"] = not self.card_played and not self.free_roads
        return legal

    # ----------------------------------------------------------------- building

    def _settlement(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "setup", "main")
        vertex = _index(action.get("vertex"), len(TOPOLOGY.vertices), "spot")
        if self.phase == "setup" and self.setup_vertex is not None:
            raise RuleError("Place a road next to your settlement")
        self._no_free_roads()
        if not self._open_vertex(vertex):
            raise RuleError("Too close to another settlement")
        payouts = []
        if self.phase == "setup":
            second = any(b["owner"] == seat for b in self.buildings.values())
            self.setup_vertex = vertex
            if second:
                for t in TOPOLOGY.vertex_tiles[vertex]:
                    terrain = self.board["tiles"][t]["terrain"]
                    if terrain != "desert":
                        payouts.append(self._pay_out(seat, terrain, 1, t, vertex))
        else:
            if self._pieces_left(seat, "settlement") <= 0:
                raise RuleError("You have no settlements left")
            if not self._can_settle(seat, vertex):
                raise RuleError("It must connect to your roads")
            self._pay(seat, COSTS["settlement"])
        self.buildings[vertex] = {"owner": seat, "kind": "settlement"}
        self._note("built", seat, piece="settlement", payouts=payouts)

    def _city(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "main")
        self._no_free_roads()
        vertex = _index(action.get("vertex"), len(TOPOLOGY.vertices), "spot")
        if self.buildings.get(vertex) != {"owner": seat, "kind": "settlement"}:
            raise RuleError("Choose one of your settlements")
        if self._pieces_left(seat, "city") <= 0:
            raise RuleError("You have no cities left")
        self._pay(seat, COSTS["city"])
        self.buildings[vertex] = {"owner": seat, "kind": "city"}
        self._note("built", seat, piece="city", payouts=[])

    def _road(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "setup", "main")
        edge = _index(action.get("edge"), len(TOPOLOGY.edges), "edge")
        if edge in self.roads:
            raise RuleError("There is already a road there")
        if self.phase == "setup":
            if self.setup_vertex is None:
                raise RuleError("Place a settlement first")
            if self.setup_vertex not in TOPOLOGY.edges[edge]:
                raise RuleError("Place it next to your new settlement")
            self.roads[edge] = seat
            self._note("built", seat, piece="road", payouts=[])
            self._advance_setup()
            return
        if self._pieces_left(seat, "road") <= 0:
            raise RuleError("You have no roads left")
        if not self._can_road(seat, edge):
            raise RuleError("It must connect to your roads or buildings")
        if self.free_roads:
            self.free_roads -= 1
        else:
            self._pay(seat, COSTS["road"])
        self.roads[edge] = seat
        if self.free_roads and not self._road_spots(seat):
            self.free_roads = 0
        self._note("built", seat, piece="road", payouts=[])

    def _advance_setup(self) -> None:
        self.setup_vertex = None
        self.setup_queue.pop(0)
        if self.setup_queue:
            self.current = self.setup_queue[0]
        else:
            self.current = next(i for i, p in enumerate(self.players) if p["active"])
            self.phase = "roll"
            self._note("first", self.current)

    # ------------------------------------------------------------ dice & robber

    def _roll(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "roll")
        self.dice = [self.rng.randint(1, 6), self.rng.randint(1, 6)]
        total = sum(self.dice)
        if total != 7:
            self.phase = "main"
            self._note("rolled", seat, dice=list(self.dice), **self._produce(total))
            return
        self._note(
            "rolled", seat, dice=list(self.dice), payouts=[], short=[], blocked=None
        )
        self.resume = "main"
        self.discards = {
            i: sum(p["hand"].values()) // 2
            for i, p in enumerate(self.players)
            if sum(p["hand"].values()) > HAND_LIMIT
        }
        self.phase = "discard" if self.discards else "robber"

    def _pay_out(
        self, seat: int, resource: str, n: int, tile: int, vertex: int
    ) -> dict:
        return {
            "seat": seat,
            "resource": resource,
            "n": self._gain(seat, resource, n),
            "tile": tile,
            "vertex": vertex,
        }

    def _produce(self, total: int) -> dict:
        """Pay for a roll. Returns what each building earned, the resources the
        bank was too short to pay, and the tile the robber kept from paying."""
        due: Dict[str, List[tuple]] = {}
        blocked = None
        for tile in self.board["tiles"]:
            if tile["token"] != total:
                continue
            for v in TOPOLOGY.tile_vertices[tile["id"]]:
                b = self.buildings.get(v)
                if not b or not self.players[b["owner"]]["active"]:
                    continue
                if tile["id"] == self.robber:
                    blocked = tile["id"]
                    continue
                n = 1 if b["kind"] == "settlement" else 2
                due.setdefault(tile["terrain"], []).append(
                    (b["owner"], n, tile["id"], v)
                )
        payouts, short = [], []
        for resource, owed in due.items():
            # A short bank pays nobody, unless only one player is owed.
            if sum(n for _, n, _, _ in owed) > self.bank[resource]:
                short.append(resource)
                if len({owner for owner, _, _, _ in owed}) > 1:
                    continue
            for owner, n, tile_id, v in owed:
                paid = self._pay_out(owner, resource, n, tile_id, v)
                if paid["n"]:
                    payouts.append(paid)
        return {"payouts": payouts, "short": short, "blocked": blocked}

    def _discard(self, seat: int, action: dict) -> None:
        if self.phase != "discard" or seat not in self.discards:
            raise RuleError("You don't need to discard")
        bundle = _bundle(action.get("resources"))
        need = self.discards[seat]
        if sum(bundle.values()) != need:
            raise RuleError(f"Choose exactly {need} resources")
        self._pay(seat, bundle)
        del self.discards[seat]
        self._note("discarded", seat, count=need)
        if not self.discards:
            self.phase = "robber"

    def _move_robber(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "robber")
        tile = _index(action.get("tile"), len(TOPOLOGY.axial), "tile")
        if tile == self.robber:
            raise RuleError("The robber must move")
        victims = self._victims(seat, tile)
        victim = action.get("victim")
        if victims and (type(victim) is not int or victim not in victims):
            raise RuleError("Choose who to steal from")
        self.robber = tile
        self.phase = self.resume
        if victims:
            hand = self.players[victim]["hand"]
            stolen = self.rng.choice([r for r in RESOURCES for _ in range(hand[r])])
            hand[stolen] -= 1
            self.players[seat]["hand"][stolen] += 1
            self._note(
                "robbed",
                seat,
                secret={"resource": stolen},
                knows=[seat, victim],
                tile=tile,
                victim=victim,
            )
        else:
            self._note("robbed", seat, tile=tile, victim=None)

    # -------------------------------------------------------------------- cards

    def _buy_card(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "main")
        self._no_free_roads()
        if not self.deck:
            raise RuleError("No cards left")
        self._pay(seat, COSTS["card"])
        card = self.deck.pop()
        self.players[seat]["new_cards"].append(card)
        self._note("bought", seat, secret={"card": card}, knows=[seat])

    def _play_card(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "roll", "main")
        self._no_free_roads()
        card = action.get("card")
        player = self.players[seat]
        if card == "victory":
            raise RuleError("Victory cards count automatically")
        if self.card_played:
            raise RuleError("You already played a card this turn")
        if not isinstance(card, str) or card not in player["cards"]:
            raise RuleError("You can't play that card yet")
        player["cards"].remove(card)
        self.card_played = True
        self.offer = None  # hands are about to change
        details: dict = {}
        if card == "knight":
            player["knights"] += 1
            self.resume = self.phase
            self.phase = "robber"
        elif card == "roads":
            if self.phase != "main":
                raise RuleError("Roll first")
            if not self._road_spots(seat):
                raise RuleError("You have nowhere to build a road")
            self.free_roads = min(2, self._pieces_left(seat, "road"))
        elif card == "plenty":
            picks = action.get("resources")
            if not isinstance(picks, list) or len(picks) != 2:
                raise RuleError("Choose two resources")
            for pick in picks:
                if not self._gain(seat, _resource(pick), 1):
                    raise RuleError(f"The bank is out of {pick}")
            details["resources"] = list(picks)
        elif card == "monopoly":
            resource = _resource(action.get("resource"))
            taken = 0
            for i, other in enumerate(self.players):
                if i != seat:
                    taken += other["hand"][resource]
                    other["hand"][resource] = 0
            player["hand"][resource] += taken
            details.update(resource=resource, count=taken)
        self._note("played", seat, card=card, **details)

    # ------------------------------------------------------------------ trading

    def _bank_trade(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "main")
        self._no_free_roads()
        give, get = _resource(action.get("give")), _resource(action.get("get"))
        if give == get:
            raise RuleError("Choose two different resources")
        rate = self._rate(seat, give)
        if self.bank[get] < 1:
            raise RuleError(f"The bank is out of {get}")
        self._pay(seat, {give: rate})
        self._gain(seat, get, 1)
        self._note("bank_trade", seat, give={give: rate}, get={get: 1})

    def _offer_trade(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "main")
        self._no_free_roads()
        give, get = _bundle(action.get("give")), _bundle(action.get("get"))
        if not give or not get:
            raise RuleError("Offer something and ask for something")
        if set(give) & set(get):
            raise RuleError("You can't trade a resource for itself")
        if not self._has(seat, give):
            raise RuleError("You don't have that to offer")
        self.offer = {"from": seat, "give": give, "get": get, "declined": []}
        self._note("offered", seat, give=dict(give), get=dict(get))

    def _accept_trade(self, seat: int, action: dict) -> None:
        offer = self.offer
        if not offer or self.phase != "main":
            raise RuleError("There is no offer")
        if seat == offer["from"]:
            raise RuleError("You can't accept your own offer")
        # The client names the terms it saw, so a swapped offer can't be accepted.
        if action.get("give") != offer["give"] or action.get("get") != offer["get"]:
            raise RuleError("The offer changed")
        if not self._has(seat, offer["get"]):
            raise RuleError("You don't have what they want")
        if not self._has(offer["from"], offer["give"]):
            raise RuleError("They no longer have what they offered")
        mine = self.players[seat]["hand"]
        theirs = self.players[offer["from"]]["hand"]
        for r, n in offer["give"].items():
            theirs[r] -= n
            mine[r] += n
        for r, n in offer["get"].items():
            mine[r] -= n
            theirs[r] += n
        self.offer = None
        # As the offering player sees it: they gave `give` and got `get`.
        self._note(
            "traded",
            offer["from"],
            partner=seat,
            give=dict(offer["give"]),
            get=dict(offer["get"]),
        )

    def _decline_trade(self, seat: int, action: dict) -> None:
        if not self.offer or seat == self.offer["from"]:
            raise RuleError("There is no offer")
        if seat not in self.offer["declined"]:
            self.offer["declined"].append(seat)
        others = {
            i
            for i, p in enumerate(self.players)
            if p["active"] and i != self.offer["from"]
        }
        if others <= set(self.offer["declined"]):
            self.offer = None
            self._note("declined")

    def _cancel_trade(self, seat: int, action: dict) -> None:
        if not self.offer or seat != self.offer["from"]:
            raise RuleError("You have no offer")
        self.offer = None

    # -------------------------------------------------------------------- turns

    def _end_turn(self, seat: int, action: dict) -> None:
        self._need_turn(seat, "main")
        self._next_turn()

    def _next_turn(self) -> None:
        player = self.players[self.current]
        player["cards"] += player["new_cards"]
        player["new_cards"] = []
        self.offer = None
        self.free_roads = 0
        self.card_played = False
        self.dice = None
        self.phase = "roll"
        self.turn += 1
        n = len(self.players)
        self.current = next(
            s
            for s in ((self.current + k) % n for k in range(1, n + 1))
            if self.players[s]["active"]
        )

    def _resign(self, seat: int, action: dict) -> None:
        """Leave for good. Pieces stay on the board; the hand returns to the bank."""
        player = self.players[seat]
        player["active"] = False
        self._pay(seat, dict(player["hand"]))
        self._note("left", seat)
        if self.offer:
            if self.offer["from"] == seat:
                self.offer = None
            else:
                self._decline_trade(seat, action)
        remaining = [i for i, p in enumerate(self.players) if p["active"]]
        if len(remaining) == 1:
            self._finish(remaining[0])
            return
        if self.phase == "setup":
            self.setup_queue = [s for s in self.setup_queue if s != seat]
            if self.current == seat:
                self.setup_queue.insert(0, seat)  # _advance_setup pops this entry
                self._advance_setup()
            return
        if self.discards.pop(seat, None) is not None and not self.discards:
            self.phase = "robber"
        if self.current == seat:
            self.discards = {}
            self._next_turn()

    # ------------------------------------------------------------------- awards

    def _road_length(self, seat: int) -> int:
        """Longest trail of this player's roads (each road used once)."""
        owned = {e for e, o in self.roads.items() if o == seat}

        def walk(vertex: int, used: frozenset) -> int:
            b = self.buildings.get(vertex)
            if used and b and b["owner"] != seat:
                return 0
            best = 0
            for e in TOPOLOGY.vertex_edges[vertex]:
                if e in owned and e not in used:
                    a, c = TOPOLOGY.edges[e]
                    best = max(best, 1 + walk(c if a == vertex else a, used | {e}))
            return best

        starts = {v for e in owned for v in TOPOLOGY.edges[e]}
        return max((walk(v, frozenset()) for v in starts), default=0)

    def _update_awards(self) -> None:
        lengths = [
            self._road_length(i) if p["active"] else 0
            for i, p in enumerate(self.players)
        ]
        best = max(lengths)
        leaders = [i for i, n in enumerate(lengths) if n == best]
        if best < 5:
            holder = None
        elif self.longest_road in leaders:
            holder = self.longest_road
        else:
            holder = leaders[0] if len(leaders) == 1 else None
        if holder != self.longest_road:
            self.longest_road = holder
            if holder is not None:
                self._note("award", holder, award="road")

        army = self.largest_army
        if army is not None and not self.players[army]["active"]:
            army = None
        bar = 2 if army is None else self.players[army]["knights"]
        contenders = [
            i for i, p in enumerate(self.players) if p["active"] and p["knights"] > bar
        ]
        if contenders:
            army = max(contenders, key=lambda i: self.players[i]["knights"])
            self._note("award", army, award="army")
        self.largest_army = army

    def _check_win(self) -> None:
        if self.phase in ("over", "setup"):
            return
        if self.points(self.current, include_hidden=True) >= WIN_POINTS:
            self._finish(self.current)

    def _finish(self, seat: int) -> None:
        self.phase = "over"
        self.winner = seat
        self.offer = None
        self.discards = {}
        self._note("won", seat, points=self.points(seat, include_hidden=True))

    _HANDLERS = {
        "settlement": _settlement,
        "city": _city,
        "road": _road,
        "roll": _roll,
        "discard": _discard,
        "robber": _move_robber,
        "buy_card": _buy_card,
        "play_card": _play_card,
        "bank_trade": _bank_trade,
        "offer_trade": _offer_trade,
        "accept_trade": _accept_trade,
        "decline_trade": _decline_trade,
        "cancel_trade": _cancel_trade,
        "end_turn": _end_turn,
        "resign": _resign,
    }
