import logging
import time
from typing import Any, Callable, Dict, Optional

from socketio import AsyncNamespace

from backend.auth.service import user_from_auth
from backend.game.catan.engine import RuleError
from backend.game.models import GamePlayer
from backend.game.service import GameService, Table, game_service

logger = logging.getLogger(__name__)

# How long a player must be gone before others may remove them.
ABSENT_SECONDS = 60


class GameNamespace(AsyncNamespace):
    """Live game tables.

    Client events are acknowledged with {"ok": bool, "error": str | None}. After
    every change each viewer is sent `state`, filtered to what they may see.
    """

    def __init__(
        self,
        namespace: str = "/game",
        service: GameService = game_service,
        clock: Callable[[], float] = time.time,
    ):
        super().__init__(namespace)
        self.service = service
        self.clock = clock
        self.users: Dict[str, GamePlayer] = {}  # sid -> user
        self.watching: Dict[str, str] = {}  # sid -> table id
        self.gone_since: Dict[tuple, float] = {}  # (table id, user id) -> time

    async def on_connect(self, sid, environ, auth=None):
        user = user_from_auth(auth)
        if not user:
            raise ConnectionRefusedError("Unauthorized")
        self.users[sid] = GamePlayer(id=user["user_id"], name=user["username"])

    async def on_disconnect(self, sid, *args):
        user = self.users.pop(sid, None)
        table_id = self.watching.pop(sid, None)
        if user and table_id:
            await self._left_room(table_id, user.id)

    async def on_watch(self, sid, data=None):
        # _handle subscribes the sender and sends the state.
        return await self._handle(sid, data, lambda table, user, _: None)

    async def on_join(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.join(table, user)
        )

    async def on_leave(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.leave(table, user.id)
        )

    async def on_start(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.start(table, user.id)
        )

    async def on_action(self, sid, data=None):
        return await self._handle(
            sid,
            data,
            lambda table, user, d: self.service.act(table, user.id, d.get("action")),
        )

    async def on_remove_absent(self, sid, data=None):
        return await self._handle(sid, data, self._remove_absent)

    # ----------------------------------------------------------------- helpers

    async def _handle(self, sid, data: Any, change) -> dict:
        user = self.users.get(sid)
        if not user:
            return {"ok": False, "error": "Unauthorized"}
        if not isinstance(data, dict):
            return {"ok": False, "error": "Invalid request"}
        try:
            table = self.service.get(data.get("game_id"))
            change(table, user, data)
        except RuleError as e:
            return {"ok": False, "error": str(e)}
        except Exception:
            logger.exception("Game event failed")
            return {"ok": False, "error": "Something went wrong"}
        previous = self.watching.get(sid)
        if previous != table.id:
            self.watching[sid] = table.id
            if previous:
                await self._left_room(previous, user.id)
        self.gone_since.pop((table.id, user.id), None)
        await self._broadcast(table)
        return {"ok": True, "error": None}

    def _present(self, table_id: str) -> set:
        return {
            self.users[sid].id
            for sid, t in self.watching.items()
            if t == table_id and sid in self.users
        }

    def _absent_for(self, table_id: str, user_id: str) -> Optional[float]:
        if user_id in self._present(table_id):
            return None
        since = self.gone_since.setdefault((table_id, user_id), self.clock())
        return self.clock() - since

    def _remove_absent(self, table: Table, user: GamePlayer, data: dict) -> None:
        seats = {p.id for p in table.players}
        target = data.get("player_id")
        if user.id not in seats:
            raise RuleError("You are not in this game")
        if not isinstance(target, str) or target not in seats or target == user.id:
            raise RuleError("Choose another player")
        away = self._absent_for(table.id, target)
        if away is None:
            raise RuleError("That player is connected")
        if away < ABSENT_SECONDS:
            wait = int(ABSENT_SECONDS - away) + 1
            raise RuleError(f"Wait {wait}s for them to come back")
        self.service.leave(table, target)

    async def _left_room(self, table_id: str, user_id: str) -> None:
        if user_id in self._present(table_id):
            return  # another tab is still open
        self.gone_since[(table_id, user_id)] = self.clock()
        live = self.service.tables
        self.gone_since = {k: v for k, v in self.gone_since.items() if k[0] in live}
        table = live.get(table_id)
        if table:
            await self._broadcast(table)

    def state_for(self, table: Table, user_id: str) -> dict:
        present = self._present(table.id)
        return {
            **table.summary().model_dump(),
            "connected": [p.id for p in table.players if p.id in present],
            "game": table.game.view(user_id) if table.game else None,
        }

    async def _broadcast(self, table: Table) -> None:
        for sid, table_id in list(self.watching.items()):
            user = self.users.get(sid)
            if table_id == table.id and user:
                await self.emit("state", self.state_for(table, user.id), to=sid)
