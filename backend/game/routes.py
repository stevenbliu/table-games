from typing import List

from fastapi import APIRouter, Depends, HTTPException

from backend.auth.routes import get_current_user
from backend.game.catan.engine import RuleError
from backend.game.models import CreateGameRequest, GamePlayer, GameSummary
from backend.game.service import game_service

# Mounted under /api by main.py.
router = APIRouter(prefix="/games", tags=["game"])


@router.get("", response_model=List[GameSummary])
async def list_games():
    return game_service.list()


@router.post("", response_model=GameSummary, status_code=201)
async def create_game(data: CreateGameRequest, user=Depends(get_current_user)):
    player = GamePlayer(id=user["id"], name=user["username"])
    try:
        return game_service.create(player, data.name, data.max_players).summary()
    except RuleError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/{game_id}", response_model=GameSummary)
async def get_game(game_id: str):
    try:
        return game_service.get(game_id).summary()
    except RuleError as e:
        raise HTTPException(status_code=404, detail=str(e))
