from typing import List

from fastapi import APIRouter, HTTPException

from backend.game.catan.engine import RuleError
from backend.game.models import GameSummary
from backend.game.service import game_service

# Mounted under /api by main.py. Everything that changes a game goes through the
# /game socket namespace so that viewers are updated.
router = APIRouter(prefix="/games", tags=["game"])


@router.get("", response_model=List[GameSummary])
async def list_games():
    return game_service.list()


@router.get("/{game_id}", response_model=GameSummary)
async def get_game(game_id: str):
    try:
        return game_service.get(game_id).summary()
    except RuleError as e:
        raise HTTPException(status_code=404, detail=str(e))
