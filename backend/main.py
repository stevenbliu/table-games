import sys
import logging
import asyncio
from pathlib import Path
from collections import defaultdict

import uvicorn
import socketio
from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from prometheus_fastapi_instrumentator import Instrumentator
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from dotenv import load_dotenv

load_dotenv()  # before backend imports, which read JWT_SECRET

from backend.auth.routes import router as auth_router
from backend.game.routes import router as game_router
from backend.chat.routes import router as chat_router
from backend.auth.service import user_from_auth
from backend.MockManagers import MockSessionManager, MockConnectionManager
from backend.chat.namespace import ChatNamespace
from backend.game.namespace import GameNamespace

# -----------------------------
# Logging
# -----------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(filename)s:%(lineno)d - %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)],
    force=True,
)

logging.getLogger("chat.chat_namespace").setLevel(logging.INFO)
logging.getLogger("chat.connection_manager").setLevel(logging.INFO)
logging.getLogger(__name__).setLevel(logging.INFO)

# -----------------------------
# FastAPI + SocketIO
# -----------------------------
app = FastAPI()  # API endpoints under /api
sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins="*",
    engineio_logging=True,
    transports=["websocket", "polling"],
    async_handlers=True,
    logger=True,
    ping_timeout=60,
    ping_interval=25,
    socketio_path="socket.io",
)

# Prometheus metrics
instrumentator = Instrumentator()
instrumentator.instrument(app).expose(app)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
    allow_credentials=True,
)

# Include routers
api_app = FastAPI()

api_app.include_router(auth_router)
api_app.include_router(game_router)
api_app.include_router(chat_router)

# Managers
session_manager = MockSessionManager()
connection_manager = MockConnectionManager(sio)

# Namespaces
chat_namespace = ChatNamespace(
    namespace="/chat",
    session_manager=session_manager,
    connection_manager=connection_manager,
)
game_namespace = GameNamespace("/game")
sio.register_namespace(chat_namespace)
sio.register_namespace(game_namespace)

# -----------------------------
# Static frontend (React SPA)
# -----------------------------

app.mount("/api", api_app)
app.mount("/socket.io", socketio.ASGIApp(sio, socketio_path="socket.io"))


# -----------------------------
# WebSocket events
# -----------------------------
subscriptions = defaultdict(set)


@sio.event
async def connect(sid, environ, auth=None):
    user = user_from_auth(auth)
    if not user:
        return False
    await asyncio.gather(
        sio.save_session(sid, {**user, "authenticated": True}),
        session_manager.create_session(sid, auth["token"]),
        connection_manager.add_connection(sid=sid),
    )
    return True


@sio.event
async def disconnect(sid):
    for sids in subscriptions.values():
        sids.discard(sid)
    await session_manager.delete_session(sid)
    await connection_manager.remove_connection(sid)


@sio.event
async def subscribe(sid, data):
    event = data.get("event") if isinstance(data, dict) else None
    if not isinstance(event, str) or not event:
        return {"success": False, "reason": "Invalid event"}
    subscriptions[event].add(sid)
    return {"success": True, "event": event, "sid": sid}


@sio.on("*")
async def unknown_event(event, sid, data=None):
    return {"success": False, "error": f"No handler for event: {event}"}


# -----------------------------
# API endpoints
# -----------------------------


# @app.get("/")
# async def is_running():
#     return {"API IS RUNNING": "ok"}


@app.get("/healthcheck")
async def healthcheck():
    return {"status": "ok"}


@app.get("/connections/stats")
async def get_connection_stats():
    return connection_manager.get_stats()


@app.middleware("http")
async def catch_websocket_errors(request, call_next):
    try:
        return await call_next(request)
    except ValueError as e:
        if "Invalid transport" in str(e):
            return Response(
                status_code=400, content={"detail": "WebSocket transport required"}
            )


# -----------------------------
# Prometheus metrics
# -----------------------------
metrics_router = FastAPI().router


@metrics_router.get("/metrics")
async def custom_metrics():
    data = generate_latest()
    return Response(content=data, media_type=CONTENT_TYPE_LATEST)


app.include_router(metrics_router, prefix="")


project_root = Path(__file__).resolve().parent.parent
frontend_dist_path = project_root / "frontend" / "dist"


# Catch-all route for the React app. It serves a built file when one matches;
# otherwise index.html, so reloading or sharing a page like /lobby works.
@app.get("/{full_path:path}", include_in_schema=False)
async def serve_spa(full_path: str):
    requested_file = (frontend_dist_path / full_path).resolve()
    if requested_file.is_relative_to(frontend_dist_path) and requested_file.is_file():
        return FileResponse(requested_file)
    if full_path.startswith("assets/"):
        # A missing script must not come back as HTML.
        return Response(status_code=404)
    return FileResponse(
        frontend_dist_path / "index.html", headers={"Cache-Control": "no-cache"}
    )


# -----------------------------
# Run server
# -----------------------------
if __name__ == "__main__":
    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, ws="websockets")
