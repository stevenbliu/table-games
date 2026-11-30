import random

import pytest

from backend.game.catan.board import (
    NEIGHBOURS,
    RESOURCES,
    TERRAIN,
    TOPOLOGY,
    generate_board,
)
from backend.game.catan.engine import BANK_SIZE, COSTS, DECK, Game, RuleError


def make(n=2, seed=1):
    return Game([{"id": f"p{i}", "name": f"P{i}"} for i in range(n)], seed=seed)


def act(g, seat, kind, **kw):
    g.apply(f"p{seat}", {"type": kind, **kw})


def setup_step(g):
    s = g.current
    legal = g.view(f"p{s}")["me"]["legal"]
    if g.setup_vertex is None:
        act(g, s, "settlement", vertex=legal["settlements"][0])
    else:
        act(g, s, "road", edge=legal["roads"][0])


def setup(g):
    while g.phase == "setup":
        setup_step(g)
    return g


def give(g, seat, **res):
    for r, n in res.items():
        g.bank[r] -= n
        g.players[seat]["hand"][r] += n


def clear_hands(g):
    for p in g.players:
        for r in RESOURCES:
            g.bank[r] += p["hand"][r]
            p["hand"][r] = 0


def main_phase(n=2, seed=1):
    g = setup(make(n, seed))
    clear_hands(g)
    g.phase = "main"
    return g


def rig(g, *dice):
    it = iter(dice)
    g.rng.randint = lambda a, b: next(it)


def conserved(g):
    for r in RESOURCES:
        assert g.bank[r] >= 0
        assert g.bank[r] + sum(p["hand"][r] for p in g.players) == BANK_SIZE
        assert all(p["hand"][r] >= 0 for p in g.players)


# --- board ---


def test_topology_counts():
    assert len(TOPOLOGY.axial) == 19
    assert len(TOPOLOGY.vertices) == 54
    assert len(TOPOLOGY.edges) == 72
    assert len(TOPOLOGY.coast) == 30


@pytest.mark.parametrize("seed", range(50))
def test_board_generation(seed):
    b = generate_board(random.Random(seed))
    assert sorted(t["terrain"] for t in b["tiles"]) == sorted(TERRAIN)
    tokens = {(t["q"], t["r"]): t["token"] for t in b["tiles"]}
    assert 7 not in tokens.values()
    assert list(tokens.values()).count(None) == 1
    for (q, r), tok in tokens.items():
        if tok in (6, 8):
            assert all(tokens.get((q + a, r + c)) not in (6, 8) for a, c in NEIGHBOURS)
    ends = [v for p in b["ports"] for v in TOPOLOGY.edges[p["edge"]]]
    assert len(b["ports"]) == 9 and len(set(ends)) == 18
    assert b["tiles"][b["robber"]]["terrain"] == "desert"


# --- setup ---


def test_setup_is_snake_and_pays_second_settlement():
    g = make(3)
    order = []
    while g.phase == "setup":
        order.append(g.current)
        setup_step(g)
        setup_step(g)
    assert order == [0, 1, 2, 2, 1, 0]
    assert g.phase == "roll" and g.current == 0
    assert any(sum(p["hand"].values()) for p in g.players)
    conserved(g)


def test_distance_rule_and_setup_road_adjacency():
    g = make()
    act(g, 0, "settlement", vertex=0)
    far = next(e for e, (a, b) in enumerate(TOPOLOGY.edges) if 0 not in (a, b))
    with pytest.raises(RuleError):
        act(g, 0, "road", edge=far)
    act(g, 0, "road", edge=TOPOLOGY.vertex_edges[0][0])
    with pytest.raises(RuleError, match="close"):
        act(g, 1, "settlement", vertex=TOPOLOGY.vertex_neighbours[0][0])
    with pytest.raises(RuleError):
        act(g, 1, "settlement", vertex=0)


# --- turns and dice ---


def test_turn_order_enforced():
    g = setup(make())
    with pytest.raises(RuleError, match="not your turn"):
        act(g, 1, "roll")
    with pytest.raises(RuleError):
        act(g, 0, "end_turn")
    rig(g, 1, 1)
    act(g, 0, "roll")
    with pytest.raises(RuleError):
        act(g, 0, "roll")
    act(g, 0, "end_turn")
    assert g.current == 1 and g.phase == "roll"


def test_production_city_doubles_and_robber_blocks():
    g = setup(make())
    clear_hands(g)
    tile = next(t for t in g.board["tiles"] if t["token"])
    for t in g.board["tiles"]:
        if t is not tile:
            t["token"] = None
    v = TOPOLOGY.tile_vertices[tile["id"]][0]
    g.buildings = {v: {"owner": 0, "kind": "city"}}
    g._produce(tile["token"])
    assert g.players[0]["hand"][tile["terrain"]] == 2
    clear_hands(g)
    g.robber = tile["id"]
    g._produce(tile["token"])
    assert g.players[0]["hand"][tile["terrain"]] == 0


def test_short_bank_pays_nobody_unless_single_player():
    g = setup(make())
    clear_hands(g)
    tile = next(t for t in g.board["tiles"] if t["token"])
    vs = TOPOLOGY.tile_vertices[tile["id"]]
    for t in g.board["tiles"]:
        if t is not tile:
            t["token"] = None
    res = tile["terrain"]
    g.buildings = {
        vs[0]: {"owner": 0, "kind": "city"},
        vs[2]: {"owner": 1, "kind": "city"},
    }
    give(g, 0, **{res: BANK_SIZE - 1})
    g._produce(tile["token"])
    assert g.players[1]["hand"][res] == 0 and g.bank[res] == 1
    g.buildings = {vs[2]: {"owner": 1, "kind": "city"}}
    g._produce(tile["token"])
    assert g.players[1]["hand"][res] == 1
    conserved(g)


def test_seven_discards_then_robber_steals():
    g = setup(make())
    clear_hands(g)
    give(g, 1, brick=5, wool=4)
    rig(g, 3, 4)
    act(g, 0, "roll")
    assert g.phase == "discard" and g.waiting_on() == [1]
    with pytest.raises(RuleError):
        act(g, 1, "discard", resources={"brick": 3})
    with pytest.raises(RuleError):
        act(g, 1, "discard", resources={"ore": 4})
    act(g, 1, "discard", resources={"brick": 4})
    assert g.phase == "robber"
    tile = next(t for t in range(19) if t != g.robber and g._victims(0, t) == [1])
    with pytest.raises(RuleError, match="steal"):
        act(g, 0, "robber", tile=tile)
    with pytest.raises(RuleError, match="must move"):
        act(g, 0, "robber", tile=g.robber)
    act(g, 0, "robber", tile=tile, victim=1)
    assert sum(g.players[0]["hand"].values()) == 1
    assert g.phase == "main"
    conserved(g)


# --- building ---


def test_build_costs_connection_and_city_upgrade():
    g = main_phase()
    with pytest.raises(RuleError, match="resources"):
        act(g, 0, "road", edge=g._road_spots(0)[0])
    give(g, 0, brick=1, wood=1)
    unconnected = next(
        e for e in range(72) if e not in g.roads and not g._can_road(0, e)
    )
    with pytest.raises(RuleError, match="connect"):
        act(g, 0, "road", edge=unconnected)
    act(g, 0, "road", edge=g._road_spots(0)[0])
    assert sum(g.players[0]["hand"].values()) == 0

    v = next(v for v, b in g.buildings.items() if b["owner"] == 0)
    before = g.points(0, True)
    give(g, 0, **COSTS["city"])
    act(g, 0, "city", vertex=v)
    assert g.buildings[v] == {"owner": 0, "kind": "city"}
    assert g.points(0, True) == before + 1
    give(g, 0, **COSTS["city"])
    with pytest.raises(RuleError):
        act(g, 0, "city", vertex=v)
    conserved(g)


def test_settlement_must_connect():
    g = main_phase()
    give(g, 0, **COSTS["settlement"])
    v = next(v for v in range(54) if g._open_vertex(v) and not g._can_settle(0, v))
    with pytest.raises(RuleError, match="connect"):
        act(g, 0, "settlement", vertex=v)


def test_longest_road_award_tie_and_break():
    g = main_phase()
    g.buildings, g.roads = {}, {e: 0 for e in TOPOLOGY.coast[:5]}
    g._update_awards()
    assert g.longest_road == 0 and g.points(0, True) == 2
    for e in TOPOLOGY.coast[10:15]:
        g.roads[e] = 1
    g._update_awards()
    assert g.longest_road == 0  # a tie keeps the holder
    a, b = (set(TOPOLOGY.edges[TOPOLOGY.coast[i]]) for i in (1, 2))
    g.buildings[(a & b).pop()] = {"owner": 1, "kind": "settlement"}
    assert g._road_length(0) == 3
    g._update_awards()
    assert g.longest_road == 1


def test_road_loop_counts_every_edge_once():
    g = main_phase()
    g.buildings = {}
    vs = TOPOLOGY.tile_vertices[9]
    ring = {tuple(sorted((vs[i], vs[(i + 1) % 6]))) for i in range(6)}
    g.roads = {e: 0 for e, pair in enumerate(TOPOLOGY.edges) if pair in ring}
    assert g._road_length(0) == 6


# --- cards ---


def test_card_not_playable_on_turn_bought():
    g = main_phase()
    g.deck = ["knight"]
    give(g, 0, **COSTS["card"])
    act(g, 0, "buy_card")
    with pytest.raises(RuleError):
        act(g, 0, "play_card", card="knight")
    with pytest.raises(RuleError):
        act(g, 0, "buy_card")
    act(g, 0, "end_turn")
    assert g.players[0]["cards"] == ["knight"]


def test_knight_before_roll_returns_to_roll_and_one_card_per_turn():
    g = setup(make())
    clear_hands(g)
    g.players[0]["cards"] = ["knight", "knight"]
    act(g, 0, "play_card", card="knight")
    assert g.phase == "robber"
    act(g, 0, "robber", tile=next(t for t in range(19) if t != g.robber))
    assert g.phase == "roll"
    with pytest.raises(RuleError, match="already"):
        act(g, 0, "play_card", card="knight")


def test_largest_army():
    g = main_phase()
    g.players[0]["knights"] = 3
    g._update_awards()
    assert g.largest_army == 0
    g.players[1]["knights"] = 3
    g._update_awards()
    assert g.largest_army == 0
    g.players[1]["knights"] = 4
    g._update_awards()
    assert g.largest_army == 1


def test_roads_plenty_monopoly():
    g = main_phase()
    g.players[0]["cards"] = ["roads", "plenty", "monopoly"]
    act(g, 0, "play_card", card="roads")
    with pytest.raises(RuleError, match="free roads"):
        act(g, 0, "buy_card")
    act(g, 0, "road", edge=g._road_spots(0)[0])
    act(g, 0, "road", edge=g._road_spots(0)[0])
    assert g.free_roads == 0
    g.card_played = False
    act(g, 0, "play_card", card="plenty", resources=["brick", "brick"])
    assert g.players[0]["hand"]["brick"] == 2
    give(g, 1, ore=4)
    g.card_played = False
    act(g, 0, "play_card", card="monopoly", resource="ore")
    assert g.players[0]["hand"]["ore"] == 4
    assert g.players[1]["hand"]["ore"] == 0
    assert g.players[0]["cards"] == []
    conserved(g)


def test_failed_plenty_is_rolled_back():
    g = main_phase()
    g.players[0]["cards"] = ["plenty"]
    give(g, 1, grain=BANK_SIZE)
    with pytest.raises(RuleError, match="out of grain"):
        act(g, 0, "play_card", card="plenty", resources=["brick", "grain"])
    assert g.players[0]["hand"]["brick"] == 0
    assert g.players[0]["cards"] == ["plenty"] and not g.card_played
    conserved(g)


# --- trading ---


def test_bank_and_port_rates():
    g = main_phase()
    g.buildings = {}
    assert g._rate(0, "brick") == 4
    for port in g.board["ports"]:
        v = TOPOLOGY.edges[port["edge"]][0]
        g.buildings = {v: {"owner": 0, "kind": "settlement"}}
        if port["type"] == "any":
            assert g._rate(0, "brick") == 3
        else:
            assert g._rate(0, port["type"]) == 2
        assert g._rate(1, "brick") == 4
    g.buildings = {}
    give(g, 0, brick=4)
    act(g, 0, "bank_trade", give="brick", get="wool")
    assert g.players[0]["hand"] == {**{r: 0 for r in RESOURCES}, "wool": 1}
    conserved(g)


def test_player_trade():
    g = main_phase(3)
    give(g, 0, brick=2)
    give(g, 1, wool=1)
    terms = {"give": {"brick": 2}, "get": {"wool": 1}}
    act(g, 0, "offer_trade", **terms)
    with pytest.raises(RuleError):
        act(g, 0, "accept_trade", **terms)
    with pytest.raises(RuleError, match="don't have"):
        act(g, 2, "accept_trade", **terms)
    act(g, 2, "decline_trade")
    with pytest.raises(RuleError, match="changed"):
        act(g, 1, "accept_trade", give={"brick": 3}, get={"wool": 1})
    act(g, 1, "accept_trade", **terms)
    assert g.players[1]["hand"]["brick"] == 2 and g.players[0]["hand"]["wool"] == 1
    assert g.offer is None
    conserved(g)


def test_offer_fails_when_offered_goods_are_spent():
    g = main_phase()
    give(g, 0, brick=1, wood=1)
    give(g, 1, wool=1)
    terms = {"give": {"brick": 1}, "get": {"wool": 1}}
    act(g, 0, "offer_trade", **terms)
    act(g, 0, "road", edge=g._road_spots(0)[0])
    with pytest.raises(RuleError, match="no longer"):
        act(g, 1, "accept_trade", **terms)


# --- secrecy, hostile input, winning, leaving ---


def test_view_hides_other_players():
    g = main_phase()
    g.players[0]["cards"] = ["victory"]
    give(g, 0, brick=3)
    mine, theirs, guest = g.view("p0"), g.view("p1"), g.view(None)
    assert mine["me"]["hand"]["brick"] == 3 and mine["players"][0]["points"] == 3
    assert theirs["players"][0]["points"] == 2
    assert theirs["players"][0]["handCount"] == 3
    assert "hand" not in theirs["players"][0]
    assert "cards" not in theirs["players"][0]
    assert guest["me"] is None


@pytest.mark.parametrize(
    "action",
    [
        None,
        [],
        "roll",
        {},
        {"type": []},
        {"type": "nope"},
        {"type": "__init__"},
        {"type": "road"},
        {"type": "road", "edge": -1},
        {"type": "road", "edge": True},
        {"type": "road", "edge": "1"},
        {"type": "city", "vertex": 999},
        {"type": "bank_trade", "give": [], "get": {}},
        {"type": "offer_trade", "give": {"brick": -5}, "get": {"wool": 1}},
        {"type": "offer_trade", "give": {"gold": 1}, "get": {"wool": 1}},
        {"type": "offer_trade", "give": {"brick": 1.5}, "get": {"wool": 1}},
        {"type": "play_card", "card": []},
        {"type": "play_card", "card": "plenty", "resources": "ab"},
    ],
)
def test_hostile_actions_are_rejected_without_change(action):
    g = main_phase()
    before = g.view("p0")
    with pytest.raises(RuleError):
        g.apply("p0", action)
    assert g.view("p0") == before


def test_stranger_cannot_act():
    with pytest.raises(RuleError):
        make().apply("nobody", {"type": "roll"})


def test_win_at_ten_points_on_own_turn():
    g = main_phase()
    g.players[0]["new_cards"] = ["victory"] * 7
    give(g, 0, **COSTS["city"])
    v = next(v for v, b in g.buildings.items() if b["owner"] == 0)
    act(g, 0, "city", vertex=v)
    assert g.phase == "over" and g.winner == 0
    with pytest.raises(RuleError, match="over"):
        act(g, 1, "roll")


def test_resign_passes_turn_and_last_player_wins():
    g = main_phase(3)
    give(g, 0, brick=2)
    act(g, 0, "resign")
    assert g.current == 1 and g.phase == "roll" and g.bank["brick"] == BANK_SIZE
    with pytest.raises(RuleError):
        act(g, 0, "roll")
    act(g, 2, "resign")
    assert g.phase == "over" and g.winner == 1


@pytest.mark.parametrize("leaver", [0, 1, 2])
@pytest.mark.parametrize("after", range(13))
def test_resign_at_any_setup_step(leaver, after):
    g = make(3)
    for _ in range(after):
        if g.phase == "setup":
            setup_step(g)
    act(g, leaver, "resign")
    setup(g)
    assert g.phase == "roll" and g.current != leaver
    conserved(g)


def test_resign_while_others_discard():
    g = setup(make(3))
    clear_hands(g)
    give(g, 1, brick=8)
    rig(g, 3, 4)
    act(g, 0, "roll")
    act(g, 1, "resign")
    assert g.phase == "robber" and g.current == 0


def bot_options(g, r, s):
    me = g.view(f"p{s}")["me"]
    legal = me["legal"]
    if g.phase == "discard":
        pool = [x for x in RESOURCES for _ in range(me["hand"][x])]
        pick = r.sample(pool, me["discard"])
        return [
            {"type": "discard", "resources": {x: pick.count(x) for x in set(pick)}}
        ]
    if g.phase == "robber":
        t = r.choice(list(legal["robber"]))
        victims = legal["robber"][t]
        victim = r.choice(victims) if victims else None
        return [{"type": "robber", "tile": int(t), "victim": victim}]
    if g.phase == "roll":
        return [{"type": "roll"}]
    roads = [{"type": "road", "edge": e} for e in legal["roads"]]
    if g.free_roads:
        return roads
    builds = [{"type": "city", "vertex": v} for v in legal["cities"]]
    builds += [{"type": "settlement", "vertex": v} for v in legal["settlements"]]
    if g.phase == "setup" or builds:
        return builds or roads
    options = roads + [{"type": "end_turn"}]
    if legal["canBuyCard"]:
        options.append({"type": "buy_card"})
    if legal["canPlayCard"]:
        for c in set(me["cards"]) - {"victory"}:
            if c == "roads" and not g._road_spots(s):
                continue
            if c == "plenty" and not (g.bank["brick"] and g.bank["wood"]):
                continue
            options.append(
                {
                    "type": "play_card",
                    "card": c,
                    "resources": ["brick", "wood"],
                    "resource": "grain",
                }
            )
    for a in RESOURCES:
        b = r.choice([x for x in RESOURCES if x != a])
        if me["hand"][a] >= me["rates"][a] and g.bank[b]:
            options.append({"type": "bank_trade", "give": a, "get": b})
    return options


@pytest.mark.parametrize("seed", range(40))
def test_random_games_stay_consistent(seed):
    """Bots play random legal moves; invariants must hold after every action."""
    r = random.Random(seed)
    g = make(2 + seed % 3, seed)
    for _ in range(6000):
        if g.phase == "over":
            break
        s = g.waiting_on()[0]
        g.apply(f"p{s}", r.choice(bot_options(g, r, s)))
        conserved(g)
        for v in g.buildings:
            assert not any(w in g.buildings for w in TOPOLOGY.vertex_neighbours[v])
        held = sum(len(p["cards"]) + len(p["new_cards"]) for p in g.players)
        assert held + len(g.deck) <= len(DECK)
    assert g.phase == "over", "random game never finished"


# --- events ---


def last(g, kind, viewer="p0"):
    return [e for e in g.view(viewer)["log"] if e["kind"] == kind][-1]


def test_roll_event_says_what_each_building_earned():
    g = setup(make(3))
    for a in range(1, 7):
        for b in range(1, 7):
            if a + b == 7:
                continue
            before = [dict(p["hand"]) for p in g.players]
            g.phase = "roll"
            rig(g, a, b)
            act(g, g.current, "roll")
            e = last(g, "rolled")
            assert e["dice"] == [a, b]
            for p in e["payouts"]:
                before[p["seat"]][p["resource"]] += p["n"]
                assert p["n"] > 0
                assert p["vertex"] in TOPOLOGY.tile_vertices[p["tile"]]
                assert g.buildings[p["vertex"]]["owner"] == p["seat"]
                assert g.board["tiles"][p["tile"]]["token"] == a + b
            assert before == [p["hand"] for p in g.players]
            clear_hands(g)


def test_roll_event_reports_the_blocked_tile():
    g = setup(make())
    vertex, b = next(iter(g.buildings.items()))
    tile = next(
        t for t in TOPOLOGY.vertex_tiles[vertex] if g.board["tiles"][t]["token"]
    )
    total = g.board["tiles"][tile]["token"]
    g.robber = tile
    rig(g, min(6, total - 1), total - min(6, total - 1))
    act(g, g.current, "roll")
    e = last(g, "rolled")
    assert e["blocked"] == tile
    assert all(p["tile"] != tile for p in e["payouts"])


def test_setup_payout_is_reported():
    g = setup(make())
    for seat in range(2):
        hand = {r: 0 for r in RESOURCES}
        for e in g.view(None)["log"]:
            if e["kind"] == "built" and e["seat"] == seat:
                for p in e["payouts"]:
                    hand[p["resource"]] += p["n"]
        assert hand == g.players[seat]["hand"]


def test_stolen_resource_is_only_shown_to_thief_and_victim():
    g = main_phase(3)
    give(g, 1, ore=3)
    tile = next(
        t for t in range(19) if t != g.robber and g._victims(0, t) == [1]
    )
    g.phase, g.resume = "robber", "main"
    act(g, 0, "robber", tile=tile, victim=1)
    assert last(g, "robbed", "p0")["resource"] == "ore"
    assert last(g, "robbed", "p1")["resource"] == "ore"
    for outsider in ("p2", None, "stranger"):
        assert "resource" not in last(g, "robbed", outsider)
        assert not any(
            k.startswith("_") for e in g.view(outsider)["log"] for k in e
        )


def test_bought_card_is_only_shown_to_its_buyer():
    g = main_phase(3)
    give(g, 0, wool=1, grain=1, ore=1)
    act(g, 0, "buy_card")
    assert last(g, "bought", "p0")["card"] == g.players[0]["new_cards"][0]
    for outsider in ("p1", "p2", None):
        assert "card" not in last(g, "bought", outsider)


def test_event_numbers_keep_rising_and_failed_actions_leave_none():
    g = main_phase()
    before = g.view("p0")["log"]
    with pytest.raises(RuleError):
        act(g, 0, "city", vertex=0)
    assert g.view("p0")["log"] == before
    for _ in range(200):
        g._note("declined")
    numbers = [e["n"] for e in g.view("p0")["log"]]
    assert numbers == list(range(numbers[0], numbers[0] + len(numbers)))
    assert numbers[-1] == before[-1]["n"] + 200
