import asyncio

import jwt
import pytest
from fastapi.testclient import TestClient

from backend.auth.service import create_access_token, user_from_auth
from backend.game.catan import bot
from backend.game.catan.engine import Game, RuleError
from backend.game.models import CreateGameRequest, GamePlayer
from backend.game.namespace import ABSENT_SECONDS, GameNamespace
from backend.game.service import IDLE_SECONDS, GameService, game_service
from backend.main import app, frontend_dist_path

client = TestClient(app)


def guest(name=None):
    r = client.post("/api/auth/guest", json={"username": name} if name else None)
    assert r.status_code == 200
    return r.json()


def bearer(user):
    return {"Authorization": f"Bearer {user['access_token']}"}


# --- auth ---


def test_guest_name_is_cleaned_and_round_trips():
    user = guest("  Ada \n  Lovelace  ")
    me = client.get("/api/auth/me", headers=bearer(user)).json()
    assert me["id"] == user["user_id"] and me["username"] == "Ada Lovelace"
    assert guest()["username"].startswith("Guest ")


def test_forged_and_missing_tokens_are_rejected():
    forged = jwt.encode({"sub": "admin"}, "your-secret-key", algorithm="HS256")
    unsigned = jwt.encode({"sub": "admin"}, None, algorithm="none")
    for token in (forged, unsigned, "test-token", "", None, 5):
        assert user_from_auth({"token": token, "user_id": "admin"}) is None
    assert user_from_auth(None) is None
    r = client.get("/api/auth/me", headers={"Authorization": f"Bearer {forged}"})
    assert r.status_code == 401


def test_password_login_is_closed():
    r = client.post("/api/auth/login", params={"username": "a", "password": "b"})
    assert r.status_code == 501 and "access_token" not in r.json()


# --- http ---


def test_list_and_get_games():
    user = GamePlayer(id="h", name="Host")
    table = game_service.create(user, CreateGameRequest(name="Mine"))
    hidden = game_service.create(user, CreateGameRequest(private=True))
    try:
        ids = [g["id"] for g in client.get("/api/games").json()]
        assert table.id in ids and hidden.id not in ids
        assert client.get(f"/api/games/{hidden.id}").json()["private"] is True
        assert client.get("/api/games/nope").status_code == 404
    finally:
        game_service.tables.clear()


@pytest.mark.skipif(not frontend_dist_path.exists(), reason="frontend not built")
def test_spa_fallback_and_no_traversal():
    for path in ("/", "/lobby", "/catan/abc"):
        r = client.get(path)
        assert r.status_code == 200 and "<div id=\"root\">" in r.text
    assert client.get("/assets/missing.js").status_code == 404
    for path in ("/..%2f..%2fbackend/main.py", "/%2e%2e/%2e%2e/backend/main.py"):
        assert "FastAPI" not in client.get(path).text
    assert client.get("/healthcheck").json() == {"status": "ok"}


# --- service ---


def new(**kw):
    return CreateGameRequest(**kw)


def test_service_limits_and_cleanup():
    now = [0.0]
    s = GameService(clock=lambda: now[0])
    a, b = GamePlayer(id="a", name="A"), GamePlayer(id="b", name="B")
    t = s.create(a, new(max_players=2))
    s.create(a, new())
    s.create(a, new())
    with pytest.raises(RuleError):
        s.create(a, new())
    s.join(t, b)
    s.join(t, b)
    assert len(t.players) == 2
    with pytest.raises(RuleError, match="full"):
        s.join(t, GamePlayer(id="c", name="C"))
    with pytest.raises(RuleError, match="host"):
        s.start(t, "b")
    s.leave(t, "a")
    assert t.host_id == "b"
    s.leave(t, "b")
    assert t.id not in s.tables
    now[0] = IDLE_SECONDS + 1
    assert s.list() == []


def test_bots_kick_and_host_rules():
    s = GameService()
    a, b = GamePlayer(id="a", name="A"), GamePlayer(id="b", name="B")
    t = s.create(a, new(max_players=4))
    s.join(t, b)
    with pytest.raises(RuleError, match="host"):
        s.add_bot(t, "b")
    s.add_bot(t, "a")
    s.add_bot(t, "a")
    with pytest.raises(RuleError, match="full"):
        s.add_bot(t, "a")
    assert len({p.name for p in t.players}) == 4
    with pytest.raises(RuleError, match="host"):
        s.kick(t, "b", "a")
    with pytest.raises(RuleError):
        s.kick(t, "a", "a")
    s.kick(t, "a", "b")
    with pytest.raises(RuleError, match="removed"):
        s.join(t, b)
    s.kick(t, "a", t.players[-1].id)
    assert len(t.players) == 2
    s.leave(t, "a")  # only a bot is left, so the table closes
    assert t.id not in s.tables


def test_leaving_the_last_human_closes_a_bot_game():
    s = GameService()
    t = s.create(GamePlayer(id="a", name="A"), new(solo=True))
    assert t.private and t.status == "playing" and len(t.players) == 4
    with pytest.raises(RuleError):
        s.act(t, "a", {"type": "resign"})
    again = s.create(GamePlayer(id="a", name="A"), new(solo=True))
    assert list(s.tables) == [again.id]  # replaced
    s.leave(again, "a")
    assert s.tables == {}


def test_rematch_keeps_bots_and_present_players():
    s = GameService()
    t = s.create(GamePlayer(id="a", name="A"), new())
    s.join(t, GamePlayer(id="b", name="B"))
    s.add_bot(t, "a")
    s.start(t, "a")
    with pytest.raises(RuleError, match="over"):
        s.rematch(t, "a", {"a"})
    t.game._finish(0)
    with pytest.raises(RuleError):
        s.rematch(t, "stranger", {"stranger"})
    s.rematch(t, "b", {"b"})
    assert t.status == "waiting" and t.host_id == "b" and len(t.players) == 2


@pytest.mark.parametrize("seed", range(12))
def test_bot_games_finish_without_rejected_moves(seed, monkeypatch):
    def no_fallback(*_):
        raise AssertionError("a bot chose an illegal move")

    monkeypatch.setattr("backend.game.catan.bot.fallback", no_fallback)
    s = GameService()
    t = s.create(GamePlayer(id="bot_host", name="Host"), new())
    for _ in range(1 + seed % 3):
        s.add_bot(t, "bot_host")
    seats = [{"id": p.id, "name": p.name} for p in t.players]
    t.game = Game(seats, seed=seed)
    for _ in range(6000):
        if not s.bot_step(t):
            break
    assert t.status == "finished"
    assert t.game.turn < 400


def test_bot_answers_offers():
    g = Game([{"id": "p", "name": "P"}, {"id": "bot_1", "name": "B"}], seed=3)
    s = GameService()
    t = s.create(GamePlayer(id="p", name="P"), new())
    t.game = g
    while g.phase == "setup":
        who = g.players[g.current]["id"]
        g.apply(who, bot.choose(g, who))
    g.phase, g.current = "main", g.seat("p")
    other = g.players[g.seat("bot_1")]["hand"]
    for r in other:
        other[r] = 0
    mine = g.players[g.seat("p")]["hand"]
    mine["brick"] = 1
    g.apply("p", {"type": "offer_trade", "give": {"brick": 1}, "get": {"wool": 1}})
    assert s.bot_step(t) and g.offer is None  # can't pay: declined
    other["wool"], other["wood"] = 5, 1
    g.apply("p", {"type": "offer_trade", "give": {"brick": 1}, "get": {"wool": 1}})
    assert s.bot_step(t) and other["brick"] == 1 and mine["wool"] >= 1


# --- sockets ---


class Rig:
    """Drives GameNamespace handlers directly and records what is emitted."""

    def __init__(self):
        self.now = 0.0
        self.sent = {}
        self.service = GameService(clock=lambda: self.now)
        self.ns = GameNamespace("/game", self.service, lambda: self.now, bot_delay=0)
        self.events = []

        async def emit(event, data, to=None, **_):
            self.events.append((event, to, data))
            if event == "state":
                self.sent[to] = data

        self.ns.emit = emit

    def connect(self, sid, user_id):
        token = create_access_token(user_id, user_id.upper())
        self.run(self.ns.on_connect(sid, {}, {"token": token, "user_id": "someone"}))

    def run(self, coro):
        return asyncio.run(coro)

    def call(self, sid, event, table, **data):
        handler = getattr(self.ns, f"on_{event}")
        return self.run(handler(sid, {"game_id": table.id, **data}))


def seated():
    rig = Rig()
    rig.connect("s1", "a")
    rig.connect("s2", "b")
    table = rig.service.create(rig.ns.users["s1"], CreateGameRequest(name="t"))
    assert rig.call("s1", "watch", table)["ok"]
    assert rig.call("s2", "join", table)["ok"]
    return rig, table


def test_socket_requires_valid_token():
    rig = Rig()
    with pytest.raises(ConnectionRefusedError):
        rig.run(rig.ns.on_connect("x", {}, {"token": "bad", "user_id": "a"}))
    assert rig.run(rig.ns.on_watch("x", {"game_id": "y"}))["ok"] is False


def test_play_over_sockets_keeps_hands_private():
    rig, table = seated()
    assert rig.call("s2", "start", table) == {
        "ok": False,
        "error": "Only the host can do that",
    }
    assert rig.call("s1", "start", table)["ok"]
    rig.connect("s3", "spectator")
    assert rig.call("s3", "watch", table)["ok"]
    assert rig.sent["s3"]["game"]["me"] is None
    assert rig.sent["s1"]["game"]["me"] is not None

    current = table.game.players[0]["id"]
    mover, waiter = ("s1", "s2") if current == "a" else ("s2", "s1")
    action = {"type": "settlement", "vertex": 0}
    assert "turn" in rig.call(waiter, "action", table, action=action)["error"]
    assert not rig.call("s3", "action", table, action=action)["ok"]
    assert rig.call(mover, "action", table, action=action)["ok"]
    for sid in ("s1", "s2", "s3"):
        assert rig.sent[sid]["game"]["buildings"] == [
            {"vertex": 0, "owner": 0, "kind": "settlement"}
        ]
    assert not rig.call("s3", "join", table)["ok"]


def test_absent_player_can_be_removed_only_after_a_wait():
    rig, table = seated()
    rig.call("s1", "start", table)
    assert "connected" in rig.call("s1", "remove_absent", table, player_id="b")["error"]
    rig.run(rig.ns.on_disconnect("s2"))
    assert rig.sent["s1"]["connected"] == ["a"]
    assert "Wait" in rig.call("s1", "remove_absent", table, player_id="b")["error"]
    rig.now = ABSENT_SECONDS / 2
    rig.connect("s4", "b")
    rig.call("s4", "watch", table)  # came back: the clock resets
    rig.run(rig.ns.on_disconnect("s4"))
    rig.now = ABSENT_SECONDS + 1
    assert "Wait" in rig.call("s1", "remove_absent", table, player_id="b")["error"]
    rig.now = ABSENT_SECONDS * 3
    assert rig.call("s1", "remove_absent", table, player_id="b")["ok"]
    assert table.game.winner is not None and table.status == "finished"


@pytest.mark.parametrize("data", [None, [], {}, {"game_id": []}, {"game_id": "x"}])
def test_bad_socket_payloads(data):
    rig = Rig()
    rig.connect("s1", "a")
    for event in (
        "watch", "join", "leave", "start", "action", "remove_absent",
        "add_bot", "kick", "rematch", "chat",
    ):
        assert rig.run(getattr(rig.ns, f"on_{event}")("s1", data))["ok"] is False


def test_lobby_is_live_and_hides_private_games():
    rig = Rig()
    rig.connect("s1", "a")
    rig.connect("s2", "b")
    for sid in ("s1", "s2"):
        assert rig.run(rig.ns.on_lobby(sid))["ok"]

    def latest(sid):
        return [d for e, to, d in rig.events if e == "lobby" and to == sid][-1]

    assert latest("s2") == {"online": 2, "games": []}
    bad = rig.run(rig.ns.on_create("s1", {"max_players": 9}))
    assert bad == {"ok": False, "error": "Invalid request"}
    assert rig.run(rig.ns.on_create("s1", None))["ok"] is False
    open_id = rig.run(rig.ns.on_create("s1", {"name": "Open"}))["game_id"]
    hidden_id = rig.run(rig.ns.on_create("s1", {"private": True}))["game_id"]
    assert [g["id"] for g in latest("s2")["games"]] == [open_id]
    assert {g["id"] for g in latest("s1")["games"]} == {open_id, hidden_id}
    count = len(rig.events)
    rig.run(rig.ns._notify_lobby())
    assert len(rig.events) == count  # nothing changed, nothing sent
    rig.run(rig.ns.on_disconnect("s1"))
    assert latest("s2")["online"] == 1


def test_chat_reaches_only_its_room_and_is_kept():
    rig, table = seated()
    rig.connect("s3", "c")
    rig.run(rig.ns.on_lobby("s3"))
    assert rig.call("s1", "chat", table, text="  hi\nthere ")["ok"]
    got = [(to, d["text"], d["user_id"]) for e, to, d in rig.events if e == "chat"]
    assert sorted(got) == [("s1", "hi there", "a"), ("s2", "hi there", "a")]
    assert not rig.call("s3", "chat", table, text="let me in")["ok"]
    assert not rig.run(rig.ns.on_chat("s1", {"text": "not in lobby"}))["ok"]
    assert rig.run(rig.ns.on_chat("s3", {"text": "lobby"}))["ok"]
    for bad in ("", "   ", None, 5, ["x"]):
        assert not rig.call("s1", "chat", table, text=bad)["ok"]
    rig.events.clear()
    rig.call("s2", "watch", table)
    history = [d for e, to, d in rig.events if e == "chat_history" and to == "s2"]
    assert [m["text"] for m in history[0]] == ["hi there"]
    results = [rig.call("s2", "chat", table, text="spam")["ok"] for _ in range(8)]
    assert results == [True] * 5 + [False] * 3
    rig.now = 100
    assert rig.call("s2", "chat", table, text="x" * 900)["ok"]
    assert len(table.chat[-1]["text"]) == 300


def test_closing_a_table_tells_its_viewers():
    rig = Rig()
    rig.connect("s1", "a")
    rig.connect("s2", "b")
    table = rig.service.create(rig.ns.users["s1"], CreateGameRequest())
    rig.call("s1", "watch", table)
    rig.call("s2", "watch", table)
    assert rig.call("s1", "leave", table)["ok"]
    closed = {to for e, to, _ in rig.events if e == "closed"}
    assert closed == {"s1", "s2"}


def test_bots_play_until_a_human_is_needed_and_stop_when_alone():
    rig = Rig()
    rig.connect("s1", "a")
    table = rig.service.create(rig.ns.users["s1"], CreateGameRequest(solo=True))
    game = table.game

    async def play(watch):
        if watch:
            await rig.ns.on_watch("s1", {"game_id": table.id})
        for _ in range(500):
            await asyncio.sleep(0)
            if not rig.ns.bot_tasks:
                break

    asyncio.run(play(True))
    assert game.waiting_on() == [game.seat("a")]
    me = game.seat("a")
    while game.waiting_on() == [me]:
        action = bot.choose(game, "a")
        assert rig.call("s1", "action", table, action=action)["ok"]
    before = len(game.log), game.current
    rig.run(rig.ns.on_disconnect("s1"))
    asyncio.run(play(False))
    assert (len(game.log), game.current) == before


def test_bots_cannot_be_removed_as_absent():
    rig, table = seated()
    rig.call("s1", "add_bot", table)
    rig.call("s1", "start", table)
    bot_id = next(p.id for p in table.players if p.bot)
    rig.now = ABSENT_SECONDS * 5
    ack = rig.call("s1", "remove_absent", table, player_id=bot_id)
    assert ack["error"] == "That player is connected"
    assert bot_id in rig.sent["s1"]["connected"]
