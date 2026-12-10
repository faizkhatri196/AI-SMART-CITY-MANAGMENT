import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth_router import auth_router
from app.api.router import router as api_router
from app.api.websocket import ws_router
from app.config import settings
from app.core.auth import seed_default_users
from app.core.event_bus import event_bus
from app.core.rate_limit import RateLimitMiddleware, SecurityHeadersMiddleware
from app.db.database import SessionLocal, init_db
from app.services.emergency_service import seed_default_resources
from app.services.live_data_service import live_data_service

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)
logger = logging.getLogger("CityVerseApp")


async def background_telemetry_loop():
    """Periodically broadcast operational summary to authenticated WebSocket clients."""
    logger.info("Starting background telemetry broadcaster loop...")
    while True:
        try:
            ops = await live_data_service.get_emergency_ops_summary()
            await event_bus.broadcast_event(
                event_type="TELEMETRY_UPDATE",
                source="CityVerse Operations",
                data={"emergency_services": ops},
            )
        except Exception as e:
            logger.warning(f"Error in telemetry loop: {e}")
        await asyncio.sleep(15.0)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    with SessionLocal() as db:
        seed_default_users(db)
        seed_default_resources(db)
    telemetry_task = asyncio.create_task(background_telemetry_loop())
    yield
    telemetry_task.cancel()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.VERSION,
    lifespan=lifespan,
)

app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RateLimitMiddleware, default_limit=150, window_sec=60)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth_router)
app.include_router(api_router)
app.include_router(ws_router)


@app.get("/")
def root_status():
    return {
        "system": settings.APP_NAME,
        "status": "ONLINE",
        "version": settings.VERSION,
        "docs": "/docs",
    }


@app.get("/health")
def health_check():
    return {"status": "healthy", "version": settings.VERSION}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
