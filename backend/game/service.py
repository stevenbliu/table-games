# game/service.py
"""Game tables: who is seated and the running game. In memory only."""

import secrets
import time
from typing import Callable, Dict, List, Optional, Set

from backend.game.catan import bot
from backend.game.catan.engine import MIN_PLAYERS, Game, RuleError
from backend.game.models import CreateGameRequest, GamePlayer, GameSummary

MAX_TABLES = 200
MAX_OPEN_PER_HOST = 3
IDLE_SECONDS = 6 * 60 * 60
CHAT_HISTORY = 100


class Table:
    def __init__(self, data: CreateGameRequest, host: GamePlayer, now: float):
        self.id = secrets.token_urlsafe(6)
        self.name = " ".join(data.name.split()) or f"{host.name}'s game"
        self.max_players = data.max_players
        self.private = data.private
        self.players: List[GamePlayer] = [host]
        self.kicked: Set[str] = set()
        self.chat: List[dict] = []
        self.created_at = now
        self.touched_at = now
        self.game: Optional[Game] = None

    @property
    def status(self) -> str:
        if self.game is None:
            return "waiting"
        return "finished" if self.game.phase == "over" else "playing"

    @property
    def humans(self) -> List[GamePlayer]:
        return [p for p in self.players if not p.bot]

    @property
    def host_id(self) -> Optional[str]:
        return self.humans[0].id if self.humans else None

    def seated(self, user_id: str) -> bool:
        return any(p.id == user_id for p in self.players)

    def still_playing(self, user_id: str) -> bool:
        if not self.game:
            return self.seated(user_id)
        seat = self.game.seat(user_id)
        return seat is not None and self.game.players[seat]["active"]

    def summary(self) -> GameSummary:
        return GameSummary(
            id=self.id,
            name=self.name,
            host_id=self.host_id,
            max_players=self.max_players,
            private=self.private,
            status=self.status,
            players=self.players,
            created_at=self.created_at,
        )


class GameService:
    def __init__(self, clock: Callable[[], float] = time.time):
        self.clock = clock
        self.tables: Dict[str, Table] = {}

    def _prune(self) -> None:
        cutoff = self.clock() - IDLE_SECONDS
        self.tables = {k: t for k, t in self.tables.items() if t.touched_at > cutoff}

    def list(self, user_id: Optional[str] = None) -> List[GameSummary]:
        """Public tables, plus private ones this user is seated at."""
        self._prune()
        order = {"waiting": 0, "playing": 1, "finished": 2}
        tables = sorted(
            (t for t in self.tables.values() if not t.private or t.seated(user_id)),
            key=lambda t: (order[t.status], -t.created_at),
        )
        return [t.summary() for t in tables]

    def get(self, table_id) -> Table:
        table = self.tables.get(table_id) if isinstance(table_id, str) else None
        if table is None:
            raise RuleError("That game no longer exists")
        return table

    def create(self, user: GamePlayer, data: CreateGameRequest) -> Table:
        self._prune()
        # A new solo game replaces this player's unfinished ones.
        if data.solo:
            for t in list(self.tables.values()):
                if t.status == "playing" and [p.id for p in t.humans] == [user.id]:
                    del self.tables[t.id]
        if len(self.tables) >= MAX_TABLES:
            raise RuleError("Too many games are open right now")
        hosting = sum(
            t.host_id == user.id and t.status == "waiting"
            for t in self.tables.values()
        )
        if hosting >= MAX_OPEN_PER_HOST:
            raise RuleError("You already have open games. Start or leave one first")
        table = Table(data, user, self.clock())
        self.tables[table.id] = table
        if data.solo:
            table.private = True
            while len(table.players) < table.max_players:
                self.add_bot(table, user.id)
            self.start(table, user.id)
        return table

    def _need_host(self, table: Table, user_id: str) -> None:
        if table.status != "waiting":
            raise RuleError("This game has already started")
        if table.host_id != user_id:
            raise RuleError("Only the host can do that")

    def join(self, table: Table, user: GamePlayer) -> None:
        if table.seated(user.id):
            return
        if user.id in table.kicked:
            raise RuleError("The host removed you from this game")
        if table.status != "waiting":
            raise RuleError("This game has already started")
        if len(table.players) >= table.max_players:
            raise RuleError("This game is full")
        table.players.append(user)
        table.touched_at = self.clock()

    def add_bot(self, table: Table, user_id: str) -> None:
        self._need_host(table, user_id)
        if len(table.players) >= table.max_players:
            raise RuleError("This game is full")
        used = {p.name for p in table.players}
        name = next(n for n in bot.NAMES if f"{n} (bot)" not in used)
        table.players.append(
            GamePlayer(id=f"bot_{secrets.token_hex(6)}", name=f"{name} (bot)", bot=True)
        )
        table.touched_at = self.clock()

    def kick(self, table: Table, user_id: str, target) -> None:
        self._need_host(table, user_id)
        player = next((p for p in table.players if p.id == target), None)
        if player is None or player.id == user_id:
            raise RuleError("Choose another player")
        table.players.remove(player)
        if not player.bot:
            table.kicked.add(player.id)
        table.touched_at = self.clock()

    def leave(self, table: Table, user_id: str) -> None:
        if not table.seated(user_id):
            raise RuleError("You are not in this game")
        if table.status == "playing":
            table.game.apply(user_id, {"type": "resign"})
            if not any(table.still_playing(p.id) for p in table.humans):
                self.tables.pop(table.id, None)  # nobody left to play for
        elif table.status == "waiting":
            table.players = [p for p in table.players if p.id != user_id]
            if not table.humans:
                self.tables.pop(table.id, None)
        table.touched_at = self.clock()

    def start(self, table: Table, user_id: str) -> None:
        self._need_host(table, user_id)
        if len(table.players) < MIN_PLAYERS:
            raise RuleError(f"You need at least {MIN_PLAYERS} players")
        seats = [{"id": p.id, "name": p.name} for p in table.players]
        secrets.SystemRandom().shuffle(seats)
        table.game = Game(seats)
        table.touched_at = self.clock()

    def rematch(self, table: Table, user_id: str, present: Set[str]) -> None:
        """Back to the waiting room with the bots and the players still here."""
        if table.status != "finished":
            raise RuleError("This game isn't over")
        if not table.seated(user_id):
            raise RuleError("You are not in this game")
        table.players = [p for p in table.players if p.bot or p.id in present]
        table.game = None
        table.touched_at = self.clock()

    def act(self, table: Table, user_id: str, action) -> None:
        if table.game is None:
            raise RuleError("The game hasn't started")
        # Leaving has to go through `leave` so empty tables are closed.
        if isinstance(action, dict) and action.get("type") == "resign":
            raise RuleError("Unknown action")
        table.game.apply(user_id, action)
        table.touched_at = self.clock()

    def bot_step(self, table: Table) -> bool:
        """Let one bot act. False if no bot has anything to do."""
        game = table.game
        if game is None or game.phase == "over":
            return False
        bots = {
            seat: p["id"]
            for seat, p in enumerate(game.players)
            if p["active"] and p["id"].startswith("bot_")
        }
        action = None
        offer = game.offer
        for seat, bot_id in bots.items():
            if offer and seat != offer["from"] and seat not in offer["declined"]:
                action = bot.answer_offer(game, bot_id)
                break
        else:
            seat = next((s for s in game.waiting_on() if s in bots), None)
            if seat is None:
                return False
            bot_id = bots[seat]
            action = bot.choose(game, bot_id)
        try:
            game.apply(bot_id, action)
        except RuleError:
            game.apply(bot_id, bot.fallback(game, bot_id))
        table.touched_at = self.clock()
        return True


def clean_chat(text) -> str:
    if not isinstance(text, str):
        raise RuleError("Invalid message")
    text = "".join(c if c.isprintable() else " " for c in text).strip()[:300]
    if not text:
        raise RuleError("Type a message first")
    return text


game_service = GameService()
