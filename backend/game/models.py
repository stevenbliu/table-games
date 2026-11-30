from typing import List, Optional

from pydantic import BaseModel, Field


class CreateGameRequest(BaseModel):
    name: str = Field(default="", max_length=40)
    max_players: int = Field(default=4, ge=2, le=4)


class GamePlayer(BaseModel):
    id: str
    name: str


class GameSummary(BaseModel):
    id: str
    name: str
    host_id: Optional[str]
    max_players: int
    status: str  # waiting | playing | finished
    players: List[GamePlayer]
    created_at: float
