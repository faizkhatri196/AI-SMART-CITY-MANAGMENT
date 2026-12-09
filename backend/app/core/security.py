import json
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import ApprovalRequest


class HumanApprovalManager:
    async def request_approval(
        self,
        agent_name: str,
        action: str,
        reason: str,
        risk_level: str = "HIGH",
        payload: Optional[Dict[str, Any]] = None,
        incident_id: Optional[str] = None,
        db: Optional[Session] = None,
    ) -> Dict[str, Any]:
        req_id = f"APPR-{int(time.time() * 1000)}"
        record = ApprovalRequest(
            id=req_id,
            agent_name=agent_name,
            action=action,
            reason=reason,
            risk_level=risk_level,
            payload_json=json.dumps(payload or {}),
            status="PENDING",
            incident_id=incident_id,
        )
        if db is not None:
            db.add(record)
            db.commit()
            db.refresh(record)
        else:
            with SessionLocal() as session:
                session.add(record)
                session.commit()
                session.refresh(record)

        return self._serialize(record)

    async def process_approval(
        self,
        req_id: str,
        approved: bool,
        reviewer_id: str,
        reviewer_email: str,
        user_comment: str = "",
        db: Optional[Session] = None,
    ) -> Optional[Dict[str, Any]]:
        def _op(session: Session) -> Optional[Dict[str, Any]]:
            record = session.execute(select(ApprovalRequest).where(ApprovalRequest.id == req_id)).scalar_one_or_none()
            if not record:
                return None
            record.status = "APPROVED" if approved else "REJECTED"
            record.reviewed_by_id = reviewer_id
            record.reviewed_by_email = reviewer_email
            record.review_comment = user_comment
            record.processed_at = datetime.now(timezone.utc)
            session.commit()
            session.refresh(record)
            return self._serialize(record)

        if db is not None:
            return _op(db)
        with SessionLocal() as session:
            return _op(session)

    async def get_pending_requests(self, db: Optional[Session] = None) -> List[Dict[str, Any]]:
        def _op(session: Session) -> List[Dict[str, Any]]:
            res = session.execute(
                select(ApprovalRequest)
                .where(ApprovalRequest.status == "PENDING")
                .order_by(ApprovalRequest.created_at.desc())
            )
            return [self._serialize(r) for r in res.scalars().all()]

        if db is not None:
            return _op(db)
        with SessionLocal() as session:
            return _op(session)

    @staticmethod
    def _serialize(r: ApprovalRequest) -> Dict[str, Any]:
        return {
            "id": r.id,
            "agent_name": r.agent_name,
            "action": r.action,
            "reason": r.reason,
            "risk_level": r.risk_level,
            "payload": json.loads(r.payload_json) if r.payload_json else {},
            "status": r.status,
            "incident_id": r.incident_id,
            "reviewed_by": r.reviewed_by_email,
            "user_comment": r.review_comment,
            "timestamp": r.created_at.isoformat() if r.created_at else None,
            "processed_at": r.processed_at.isoformat() if r.processed_at else None,
        }


human_approval_manager = HumanApprovalManager()
