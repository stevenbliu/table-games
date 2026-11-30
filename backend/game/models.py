from typing import List, Optional

from pydantic import BaseModel, Field


class CreateGameRequest(BaseModel):
    name: str = Field(default="", max_length=40)
    max_players: int = Field(default=4, ge=2, le=4)
    private: bool = False
    # Fill the other seats with bots and start at once.
    solo: bool = False


class GamePlayer(BaseModel):
    id: str
    name: str
    bot: bool = False


class GameSummary(BaseModel):
    id: str
    name: str
    host_id: Optional[str]
    max_players: int
    private: bool
    status: str  # waiting | playing | finished
    players: List[GamePlayer]
    created_at: float
