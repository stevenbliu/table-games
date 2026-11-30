# auth/routes.py
import secrets
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from pydantic import BaseModel, Field

from .service import (
    ACCESS_TOKEN_EXPIRE,
    create_access_token,
    generate_guest_id,
    verify_token,
)

router = APIRouter(prefix="/auth", tags=["auth"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")


class GuestRequest(BaseModel):
    username: Optional[str] = Field(default=None, max_length=60)


def clean_name(name: Optional[str]) -> str:
    """Collapse whitespace, drop control characters, cap the length."""
    printable = "".join(c for c in name or "" if c.isprintable())
    cleaned = " ".join(printable.split())[:20].strip()
    return cleaned or f"Guest {secrets.randbelow(9000) + 1000}"


@router.post("/guest")
async def create_guest_session(data: Optional[GuestRequest] = None):
    """Create a temporary guest account"""
    user_id = "guest_" + generate_guest_id()
    username = clean_name(data.username if data else None)
    return {
        "access_token": create_access_token(user_id, username, is_guest=True),
        "token_type": "bearer",
        "user_id": user_id,
        "username": username,
        "expires_in": int(ACCESS_TOKEN_EXPIRE.total_seconds()),
    }


@router.get("/")
async def auth_test():
    return {"status": "Auth Service is running."}


@router.post("/login")
async def login():
    """There is no account storage yet, so no password can be checked."""
    raise HTTPException(status_code=501, detail="Accounts aren't available yet")


async def get_current_user(token: str = Depends(oauth2_scheme)):
    """Dependency to get current user from JWT"""
    payload = verify_token(token)
    if not payload:
        raise HTTPException(
            status_code=401,
            detail="Invalid token",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return {
        "id": payload["sub"],
        "username": payload.get("name") or "Guest",
        "is_guest": payload.get("is_guest", False),
    }


@router.get("/me")
async def me(user=Depends(get_current_user)):
    return user
