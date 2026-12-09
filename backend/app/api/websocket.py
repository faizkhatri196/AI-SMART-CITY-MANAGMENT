from typing import Optional
from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect
from app.core.auth import verify_ws_token
from app.core.event_bus import event_bus
from app.db.database import SessionLocal

ws_router = APIRouter()


@ws_router.websocket("/ws/city")
async def city_websocket_endpoint(websocket: WebSocket, token: Optional[str] = Query(default=None)):
    auth_header = websocket.headers.get("authorization", "")
    bearer_token = token
    if not bearer_token and auth_header.lower().startswith("bearer "):
        bearer_token = auth_header[7:].strip()

    with SessionLocal() as db:
        user = verify_ws_token(bearer_token, db)

    if not user:
        await websocket.close(code=1008, reason="Authentication required for WebSocket stream")
        return

    await event_bus.connect(websocket)
    try:
        recent = event_bus.get_recent_events(limit=20)
        await websocket.send_json({
            "event_type": "SNAPSHOT",
            "source": "CityVerse Telemetry",
            "data": {
                "recent_events": recent,
                "authenticated_as": {"email": user.email, "role": user.role},
            },
        })

        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_json({"event_type": "PONG"})
    except WebSocketDisconnect:
        event_bus.disconnect(websocket)
    except Exception:
        event_bus.disconnect(websocket)
