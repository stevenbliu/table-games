import asyncio
import logging
import time
from typing import Any, Callable, Dict, List, Optional, Set

from pydantic import ValidationError
from socketio import AsyncNamespace

from backend.auth.service import user_from_auth
from backend.game.catan.engine import RuleError
from backend.game.models import CreateGameRequest, GamePlayer
from backend.game.service import (
    CHAT_HISTORY,
    GameService,
    Table,
    clean_chat,
    game_service,
)

logger = logging.getLogger(__name__)

# How long a player must be gone before others may remove them.
ABSENT_SECONDS = 60
BOT_DELAY = 0.9
# After a roll bots also wait, in units of BOT_DELAY, for players to watch it.
ROLL_PAUSE, PAYOUT_PAUSE = 1, 2.5
CHAT_LIMIT, CHAT_WINDOW = 5, 8.0  # messages per seconds


class GameNamespace(AsyncNamespace):
    """The live lobby and game tables.

    Client events are acknowledged with {"ok": bool, "error": str | None}. After
    every change each viewer is sent `state`, filtered to what they may see, and
    the lobby gets a fresh list if it changed.
    """

    def __init__(
        self,
        namespace: str = "/game",
        service: GameService = game_service,
        clock: Callable[[], float] = time.time,
        bot_delay: float = BOT_DELAY,
    ):
        super().__init__(namespace)
        self.service = service
        self.clock = clock
        self.bot_delay = bot_delay
        self.users: Dict[str, GamePlayer] = {}  # sid -> user
        self.watching: Dict[str, str] = {}  # sid -> table id
        self.in_lobby: Dict[str, Any] = {}  # sid -> last list sent
        self.lobby_chat: List[dict] = []
        self.chat_times: Dict[str, List[float]] = {}  # user id -> recent sends
        self.gone_since: Dict[tuple, float] = {}  # (table id, user id) -> time
        self.bot_tasks: Dict[str, asyncio.Task] = {}

    async def on_connect(self, sid, environ, auth=None):
        user = user_from_auth(auth)
        if not user:
            raise ConnectionRefusedError("Unauthorized")
        self.users[sid] = GamePlayer(id=user["user_id"], name=user["username"])
        await self._notify_lobby()

    async def on_disconnect(self, sid, *args):
        user = self.users.pop(sid, None)
        table_id = self.watching.pop(sid, None)
        self.in_lobby.pop(sid, None)
        if user and not any(u.id == user.id for u in self.users.values()):
            self.chat_times.pop(user.id, None)
        if user and table_id:
            await self._left_room(table_id, user.id)
        await self._notify_lobby()

    # ------------------------------------------------------------------- lobby

    async def on_lobby(self, sid, data=None):
        """Subscribe to the lobby."""
        if sid not in self.users:
            return {"ok": False, "error": "Unauthorized"}
        self.in_lobby[sid] = None
        await self._notify_lobby()
        await self.emit("chat_history", self.lobby_chat, to=sid)
        return {"ok": True, "error": None}

    async def on_create(self, sid, data=None):
        user = self.users.get(sid)
        if not user:
            return {"ok": False, "error": "Unauthorized"}
        try:
            request = CreateGameRequest.model_validate(data)
            table = self.service.create(user, request)
        except ValidationError:
            return {"ok": False, "error": "Invalid request"}
        except RuleError as e:
            return {"ok": False, "error": str(e)}
        await self._close_missing()
        await self._notify_lobby()
        return {"ok": True, "error": None, "game_id": table.id}

    # ------------------------------------------------------------------- table

    async def on_watch(self, sid, data=None):
        ack = await self._handle(sid, data, lambda table, user, _: None)
        if ack["ok"]:
            table = self.service.tables.get(self.watching.get(sid))
            if table:
                await self.emit("chat_history", table.chat, to=sid)
        return ack

    async def on_join(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.join(table, user)
        )

    async def on_add_bot(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.add_bot(table, user.id)
        )

    async def on_kick(self, sid, data=None):
        return await self._handle(
            sid,
            data,
            lambda table, user, d: self.service.kick(
                table, user.id, d.get("player_id")
            ),
        )

    async def on_leave(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.leave(table, user.id)
        )

    async def on_start(self, sid, data=None):
        return await self._handle(
            sid, data, lambda table, user, _: self.service.start(table, user.id)
        )

    async def on_rematch(self, sid, data=None):
        return await self._handle(
            sid,
            data,
            lambda table, user, _: self.service.rematch(
                table, user.id, self._present(table.id) | {user.id}
            ),
        )

    async def on_action(self, sid, data=None):
        return await self._handle(
            sid,
            data,
            lambda table, user, d: self.service.act(table, user.id, d.get("action")),
        )

    async def on_remove_absent(self, sid, data=None):
        return await self._handle(sid, data, self._remove_absent)

    async def on_chat(self, sid, data=None):
        """Send to a table ({game_id, text}) or to the lobby ({text})."""
        user = self.users.get(sid)
        if not user:
            return {"ok": False, "error": "Unauthorized"}
        if not isinstance(data, dict):
            return {"ok": False, "error": "Invalid request"}
        try:
            text = clean_chat(data.get("text"))
            if "game_id" in data:
                table = self.service.get(data["game_id"])
                if self.watching.get(sid) != table.id:
                    raise RuleError("Open the game first")
                history = table.chat
                targets = [s for s, t in self.watching.items() if t == table.id]
            else:
                if sid not in self.in_lobby:
                    raise RuleError("Open the lobby first")
                history, targets = self.lobby_chat, list(self.in_lobby)
            self._limit_chat(user.id)
        except RuleError as e:
            return {"ok": False, "error": str(e)}
        message = {
            "user_id": user.id,
            "name": user.name,
            "text": text,
            "at": self.clock(),
        }
        history.append(message)
        del history[:-CHAT_HISTORY]
        for target in targets:
            await self.emit("chat", message, to=target)
        return {"ok": True, "error": None}

    # ----------------------------------------------------------------- helpers

    def _limit_chat(self, user_id: str) -> None:
        now = self.clock()
        recent = [t for t in self.chat_times.get(user_id, []) if now - t < CHAT_WINDOW]
        if len(recent) >= CHAT_LIMIT:
            raise RuleError("Slow down a little")
        self.chat_times[user_id] = recent + [now]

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
        await self._changed(table)
        return {"ok": True, "error": None}

    async def _changed(self, table: Table) -> None:
        if self.service.tables.get(table.id) is table:
            await self._broadcast(table)
            self._start_bots(table)
        else:
            await self._close_missing()
        await self._notify_lobby()

    async def _close_missing(self) -> None:
        """Tell anyone looking at a table that has been removed."""
        for sid, table_id in list(self.watching.items()):
            if table_id not in self.service.tables:
                self.watching.pop(sid, None)
                await self.emit("closed", {"id": table_id}, to=sid)

    def _present(self, table_id: str) -> Set[str]:
        return {
            self.users[sid].id
            for sid, t in self.watching.items()
            if t == table_id and sid in self.users
        }

    def _absent_for(self, table: Table, user_id: str) -> Optional[float]:
        is_bot = any(p.id == user_id and p.bot for p in table.players)
        if is_bot or user_id in self._present(table.id):
            return None
        since = self.gone_since.setdefault((table.id, user_id), self.clock())
        return self.clock() - since

    def _remove_absent(self, table: Table, user: GamePlayer, data: dict) -> None:
        target = data.get("player_id")
        if not table.seated(user.id):
            raise RuleError("You are not in this game")
        if not isinstance(target, str) or not table.seated(target):
            raise RuleError("Choose another player")
        if target == user.id:
            raise RuleError("Choose another player")
        away = self._absent_for(table, target)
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
            "connected": [p.id for p in table.players if p.bot or p.id in present],
            "game": table.game.view(user_id) if table.game else None,
        }

    async def _broadcast(self, table: Table) -> None:
        for sid, table_id in list(self.watching.items()):
            user = self.users.get(sid)
            if table_id == table.id and user:
                await self.emit("state", self.state_for(table, user.id), to=sid)

    async def _notify_lobby(self) -> None:
        """Send the lobby list to each subscriber whose list changed."""
        if not self.in_lobby:
            return
        online = len({u.id for u in self.users.values()})
        for sid in list(self.in_lobby):
            user = self.users.get(sid)
            if not user:
                continue
            games = [g.model_dump() for g in self.service.list(user.id)]
            state = {"online": online, "games": games}
            if sid in self.in_lobby and self.in_lobby[sid] != state:
                self.in_lobby[sid] = state
                await self.emit("lobby", state, to=sid)

    # -------------------------------------------------------------------- bots

    def _start_bots(self, table: Table) -> None:
        has_bots = any(p.bot for p in table.players)
        if has_bots and table.status == "playing" and table.id not in self.bot_tasks:
            self.bot_tasks[table.id] = asyncio.create_task(self._run_bots(table))

    @staticmethod
    def _watch_time(table: Table) -> float:
        last = table.game.log[-1] if table.game else {}
        if last.get("payouts"):
            return PAYOUT_PAUSE
        return ROLL_PAUSE if last.get("kind") == "rolled" else 0

    async def _run_bots(self, table: Table) -> None:
        """Play bot moves until a human is needed or every human has gone."""
        try:
            while True:
                await asyncio.sleep(self.bot_delay * (1 + self._watch_time(table)))
                present = self._present(table.id)
                if (
                    self.service.tables.get(table.id) is not table
                    or not any(p.id in present for p in table.humans)
                    or not self.service.bot_step(table)
                ):
                    return
                await self._broadcast(table)
                await self._notify_lobby()
        except Exception:
            logger.exception("Bot failed at table %s", table.id)
        finally:
            self.bot_tasks.pop(table.id, None)
