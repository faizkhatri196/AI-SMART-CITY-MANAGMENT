import json
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

from sqlalchemy import select
from app.db.database import SessionLocal
from app.db.models import ProviderCache


async def get_cached_provider_data(cache_key: str, allow_stale: bool = True) -> Optional[Dict[str, Any]]:
    with SessionLocal() as db:
        res = db.execute(select(ProviderCache).where(ProviderCache.cache_key == cache_key))
        row = res.scalar_one_or_none()
        if not row:
            return None

        now = datetime.now(timezone.utc)
        expires_at = row.expires_at
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)

        is_fresh = expires_at > now
        if not is_fresh and not allow_stale:
            return None

        payload = json.loads(row.payload_json)
        return {
            "data": payload,
            "status": row.status if is_fresh else "STALE",
            "fetched_at": row.fetched_at.isoformat() if row.fetched_at else now.isoformat(),
            "is_fresh": is_fresh,
        }


async def set_cached_provider_data(
    cache_key: str,
    provider: str,
    data: Any,
    ttl_seconds: int = 300,
    status: str = "LIVE",
) -> None:
    now = datetime.now(timezone.utc)
    expires = now + timedelta(seconds=ttl_seconds)
    serialized = json.dumps(data)

    with SessionLocal() as db:
        res = db.execute(select(ProviderCache).where(ProviderCache.cache_key == cache_key))
        row = res.scalar_one_or_none()
        if row:
            row.provider = provider
            row.payload_json = serialized
            row.status = status
            row.fetched_at = now
            row.expires_at = expires
        else:
            db.add(
                ProviderCache(
                    cache_key=cache_key,
                    provider=provider,
                    payload_json=serialized,
                    status=status,
                    fetched_at=now,
                    expires_at=expires,
                )
            )
        db.commit()
