# game/service.py
"""Game tables: who is seated and the running game. In memory only."""

import secrets
import time
from typing import Callable, Dict, List, Optional

from backend.game.catan.engine import MIN_PLAYERS, Game, RuleError
from backend.game.models import GamePlayer, GameSummary

MAX_TABLES = 200
MAX_OPEN_PER_HOST = 3
IDLE_SECONDS = 6 * 60 * 60


class Table:
    def __init__(self, name: str, host: GamePlayer, max_players: int, now: float):
        self.id = secrets.token_urlsafe(6)
        self.name = name
        self.max_players = max_players
        self.players: List[GamePlayer] = [host]
        self.created_at = now
        self.touched_at = now
        self.game: Optional[Game] = None

    @property
    def status(self) -> str:
        if self.game is None:
            return "waiting"
        return "finished" if self.game.phase == "over" else "playing"

    @property
    def host_id(self) -> Optional[str]:
        return self.players[0].id if self.players else None

    def summary(self) -> GameSummary:
        return GameSummary(
            id=self.id,
            name=self.name,
            host_id=self.host_id,
            max_players=self.max_players,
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

    def list(self) -> List[GameSummary]:
        self._prune()
        order = {"waiting": 0, "playing": 1, "finished": 2}
        tables = sorted(
            self.tables.values(), key=lambda t: (order[t.status], -t.created_at)
        )
        return [t.summary() for t in tables]

    def get(self, table_id) -> Table:
        table = self.tables.get(table_id) if isinstance(table_id, str) else None
        if table is None:
            raise RuleError("That game no longer exists")
        return table

    def create(self, user: GamePlayer, name: str, max_players: int) -> Table:
        self._prune()
        if len(self.tables) >= MAX_TABLES:
            raise RuleError("Too many games are open right now")
        hosting = sum(
            t.host_id == user.id and t.status == "waiting"
            for t in self.tables.values()
        )
        if hosting >= MAX_OPEN_PER_HOST:
            raise RuleError("You already have open games. Start or leave one first")
        name = " ".join(name.split())[:40] or f"{user.name}'s game"
        table = Table(name, user, max_players, self.clock())
        self.tables[table.id] = table
        return table

    def join(self, table: Table, user: GamePlayer) -> None:
        if any(p.id == user.id for p in table.players):
            return
        if table.status != "waiting":
            raise RuleError("This game has already started")
        if len(table.players) >= table.max_players:
            raise RuleError("This game is full")
        table.players.append(user)
        table.touched_at = self.clock()

    def leave(self, table: Table, user_id: str) -> None:
        if not any(p.id == user_id for p in table.players):
            raise RuleError("You are not in this game")
        if table.status == "playing":
            table.game.apply(user_id, {"type": "resign"})
        elif table.status == "waiting":
            table.players = [p for p in table.players if p.id != user_id]
            if not table.players:
                self.tables.pop(table.id, None)
        table.touched_at = self.clock()

    def start(self, table: Table, user_id: str) -> None:
        if table.status != "waiting":
            raise RuleError("This game has already started")
        if table.host_id != user_id:
            raise RuleError("Only the host can start")
        if len(table.players) < MIN_PLAYERS:
            raise RuleError(f"You need at least {MIN_PLAYERS} players")
        seats = [{"id": p.id, "name": p.name} for p in table.players]
        secrets.SystemRandom().shuffle(seats)
        table.game = Game(seats)
        table.touched_at = self.clock()

    def act(self, table: Table, user_id: str, action) -> None:
        if table.game is None:
            raise RuleError("The game hasn't started")
        table.game.apply(user_id, action)
        table.touched_at = self.clock()


game_service = GameService()
