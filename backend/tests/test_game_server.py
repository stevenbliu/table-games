import asyncio

import jwt
import pytest
from fastapi.testclient import TestClient

from backend.auth.service import create_access_token, user_from_auth
from backend.game.catan.engine import RuleError
from backend.game.models import GamePlayer
from backend.game.namespace import ABSENT_SECONDS, GameNamespace
from backend.game.service import IDLE_SECONDS, GameService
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


def test_create_and_list_games():
    user = guest("Host")
    assert client.post("/api/games", json={}).status_code == 401
    r = client.post(
        "/api/games", json={"name": "Mine", "max_players": 3}, headers=bearer(user)
    )
    assert r.status_code == 201
    game = r.json()
    assert game["players"] == [{"id": user["user_id"], "name": "Host"}]
    assert game["id"] in [g["id"] for g in client.get("/api/games").json()]
    assert client.get(f"/api/games/{game['id']}").json()["name"] == "Mine"
    assert client.get("/api/games/nope").status_code == 404
    bad = client.post("/api/games", json={"max_players": 9}, headers=bearer(user))
    assert bad.status_code == 422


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


def test_service_limits_and_cleanup():
    now = [0.0]
    s = GameService(clock=lambda: now[0])
    a, b = GamePlayer(id="a", name="A"), GamePlayer(id="b", name="B")
    t = s.create(a, "x", 2)
    s.create(a, "y", 2)
    s.create(a, "z", 2)
    with pytest.raises(RuleError):
        s.create(a, "w", 2)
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


# --- sockets ---


class Rig:
    """Drives GameNamespace handlers directly and records what is emitted."""

    def __init__(self):
        self.now = 0.0
        self.sent = {}
        self.service = GameService(clock=lambda: self.now)
        self.ns = GameNamespace("/game", self.service, clock=lambda: self.now)

        async def emit(event, data, to=None, **_):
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
    table = rig.service.create(rig.ns.users["s1"], "t", 4)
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
        "error": "Only the host can start",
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
    for event in ("watch", "join", "leave", "start", "action", "remove_absent"):
        assert rig.run(getattr(rig.ns, f"on_{event}")("s1", data))["ok"] is False
