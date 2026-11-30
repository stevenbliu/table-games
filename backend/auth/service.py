import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional
from uuid import uuid4

import jwt

logger = logging.getLogger(__name__)

# Set JWT_SECRET in production so logins survive a restart. Without it a random
# key is generated, so tokens can never be forged with a known default.
SECRET_KEY = os.environ.get("JWT_SECRET") or ""
if not SECRET_KEY:
    SECRET_KEY = secrets.token_urlsafe(48)
    logger.warning("JWT_SECRET is not set: logins will reset when the server restarts")

ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE = timedelta(hours=24)


def create_access_token(user_id: str, username: str, is_guest: bool = False) -> str:
    return jwt.encode(
        {
            "sub": user_id,
            "name": username,
            "exp": datetime.now(timezone.utc) + ACCESS_TOKEN_EXPIRE,
            "is_guest": is_guest,
            "jti": str(uuid4()),
        },
        SECRET_KEY,
        algorithm=ALGORITHM,
    )


def verify_token(token: Any) -> Optional[Dict]:
    """Return the token's claims, or None if it is missing, forged or expired."""
    if not isinstance(token, str):
        return None
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    except jwt.PyJWTError:
        return None
    return payload if payload.get("sub") else None


def user_from_auth(auth: Any) -> Optional[Dict[str, str]]:
    """Identify a socket from its auth payload. Only the signed token is trusted."""
    payload = verify_token(auth.get("token")) if isinstance(auth, dict) else None
    if not payload:
        return None
    return {"user_id": payload["sub"], "username": payload.get("name") or "Guest"}


def generate_guest_id() -> str:
    return str(uuid4())
