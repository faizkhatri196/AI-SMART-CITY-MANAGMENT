from typing import Any, Dict, List
from sqlalchemy import or_, select
from app.db.database import SessionLocal
from app.db.models import Incident


class MemoryService:
    """Persistent incident & city knowledge retrieval backed by SQLAlchemy."""

    async def search_memory(self, query: str, limit: int = 10) -> List[Dict[str, Any]]:
        q = f"%{query.strip()}%"
        with SessionLocal() as db:
            stmt = (
                select(Incident)
                .where(
                    or_(
                        Incident.title.ilike(q),
                        Incident.category.ilike(q),
                        Incident.description.ilike(q),
                        Incident.assigned_department.ilike(q),
                    )
                )
                .order_by(Incident.created_at.desc())
                .limit(limit)
            )
            res = db.execute(stmt)
            return [
                {
                    "id": i.id,
                    "tracking_id": i.tracking_id,
                    "title": i.title,
                    "category": i.category,
                    "severity": i.severity,
                    "status": i.status,
                    "department": i.assigned_department,
                    "address": i.address,
                    "created_at": i.created_at.isoformat() if i.created_at else None,
                }
                for i in res.scalars().all()
            ]


memory_service = MemoryService()
