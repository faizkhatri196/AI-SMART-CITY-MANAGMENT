import json
import secrets
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.core.event_bus import event_bus
from app.db.models import EmergencyResource, Incident, IncidentEvent, User

VALID_CATEGORIES = (
    "Fire",
    "Road Accident",
    "Medical",
    "Flood",
    "Earthquake",
    "Building Collapse",
    "Industrial Accident",
    "Chemical Hazard",
    "Public Safety",
    "Natural Disaster",
    "Other",
)

VALID_SEVERITIES = ("LOW", "MODERATE", "HIGH", "CRITICAL")

LIFECYCLE_STATUSES = (
    "REPORTED",
    "UNDER_REVIEW",
    "VERIFIED",
    "DISPATCHED",
    "RESPONDING",
    "ON_SCENE",
    "CONTAINED",
    "RESOLVED",
    "REJECTED",
    "CANCELLED",
    "ESCALATED",
)

CATEGORY_DEFAULT_DEPT = {
    "Fire": "Fire Department",
    "Road Accident": "Police Department",
    "Medical": "Ambulance & EMS",
    "Flood": "City Operations",
    "Earthquake": "City Operations",
    "Building Collapse": "Fire Department",
    "Industrial Accident": "Fire Department",
    "Chemical Hazard": "Fire Department",
    "Public Safety": "Police Department",
    "Natural Disaster": "City Operations",
    "Other": "City Operations",
}


def _generate_tracking_id() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    rand_part = secrets.token_hex(2).upper()
    return f"SOS-{date_part}-{rand_part}"


def serialize_incident(inc: Incident, include_events: bool = True) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "id": inc.id,
        "tracking_id": inc.tracking_id,
        "title": inc.title,
        "category": inc.category,
        "severity": inc.severity,
        "status": inc.status,
        "description": inc.description,
        "latitude": inc.latitude,
        "longitude": inc.longitude,
        "address": inc.address,
        "location_source": inc.location_source,
        "gps_accuracy_m": inc.gps_accuracy_m,
        "has_image": bool(inc.image_data),
        "image_data": inc.image_data if include_events else None,
        "reporter_id": inc.reporter_id,
        "reporter_name": inc.reporter_name,
        "assigned_department": inc.assigned_department,
        "assigned_responder_id": inc.assigned_responder_id,
        "ai_triage_summary": inc.ai_triage_summary,
        "is_simulated": inc.is_simulated,
        "client_submission_id": inc.client_submission_id,
        "created_at": inc.created_at.isoformat() if inc.created_at else None,
        "updated_at": inc.updated_at.isoformat() if inc.updated_at else None,
    }
    if include_events:
        data["timeline"] = [
            {
                "id": ev.id,
                "actor_name": ev.actor_name,
                "actor_role": ev.actor_role,
                "from_status": ev.from_status,
                "to_status": ev.to_status,
                "note": ev.note,
                "metadata": json.loads(ev.metadata_json) if ev.metadata_json else None,
                "created_at": ev.created_at.isoformat() if ev.created_at else None,
            }
            for ev in (inc.events or [])
        ]
    return data


def seed_default_resources(db: Session) -> None:
    if db.execute(select(EmergencyResource).limit(1)).scalar_one_or_none() is not None:
        return

    units = [
        ("MED-UNIT-01", "AMBULANCE", "Healthcare & Emergency", "AVAILABLE"),
        ("MED-UNIT-02", "AMBULANCE", "Healthcare & Emergency", "AVAILABLE"),
        ("FIRE-ENG-04", "FIRE_ENGINE", "Fire Department", "AVAILABLE"),
        ("FIRE-ENG-07", "FIRE_ENGINE", "Fire Department", "AVAILABLE"),
        ("POL-PATROL-12", "POLICE_UNIT", "Police & Security", "AVAILABLE"),
        ("POL-PATROL-19", "POLICE_UNIT", "Police & Security", "AVAILABLE"),
        ("RESCUE-TAC-01", "RESCUE_TEAM", "Emergency & Catastrophe Management", "AVAILABLE"),
    ]
    for callsign, rtype, dept, status in units:
        db.add(EmergencyResource(callsign=callsign, resource_type=rtype, department=dept, status=status))
    db.commit()


class EmergencyService:
    async def create_sos_incident(
        self,
        db: Session,
        reporter: User,
        category: str,
        description: str,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
        address: Optional[str] = None,
        location_source: str = "MANUAL",
        gps_accuracy_m: Optional[float] = None,
        image_data: Optional[str] = None,
        severity: str = "HIGH",
        client_submission_id: Optional[str] = None,
        ai_triage_summary: Optional[str] = None,
    ) -> Dict[str, Any]:
        if client_submission_id:
            existing = db.execute(
                select(Incident)
                .options(selectinload(Incident.events))
                .where(Incident.client_submission_id == client_submission_id)
            ).scalar_one_or_none()
            if existing:
                return {"duplicate": True, "incident": serialize_incident(existing)}

        norm_cat = category if category in VALID_CATEGORIES else "Other"
        norm_sev = severity if severity in VALID_SEVERITIES else "HIGH"
        dept = CATEGORY_DEFAULT_DEPT.get(norm_cat, "Civic Services")
        tracking_id = _generate_tracking_id()

        inc = Incident(
            tracking_id=tracking_id,
            title=f"SOS: {norm_cat}" + (f" — {address[:80]}" if address else ""),
            category=norm_cat,
            severity=norm_sev,
            status="REPORTED",
            description=description.strip(),
            latitude=latitude,
            longitude=longitude,
            address=address,
            location_source=location_source,
            gps_accuracy_m=gps_accuracy_m,
            image_data=image_data,
            reporter_id=reporter.id,
            reporter_name=reporter.full_name,
            assigned_department=dept,
            ai_triage_summary=ai_triage_summary,
            is_simulated=False,
            client_submission_id=client_submission_id,
        )
        db.add(inc)
        db.flush()

        ev = IncidentEvent(
            incident_id=inc.id,
            actor_id=reporter.id,
            actor_name=reporter.full_name,
            actor_role=reporter.role,
            from_status=None,
            to_status="REPORTED",
            note="Incident reported and queued for operator verification. Dispatch has not occurred yet.",
        )
        db.add(ev)
        db.commit()

        saved = db.execute(
            select(Incident).options(selectinload(Incident.events)).where(Incident.id == inc.id)
        ).scalar_one()
        serialized = serialize_incident(saved)

        await event_bus.broadcast_event(
            event_type="INCIDENT_RECEIVED",
            source="Emergency Operations",
            severity="CRITICAL" if norm_sev == "CRITICAL" else "WARNING",
            data={"incident": serialized},
        )
        return {"duplicate": False, "incident": serialized}

    async def transition_incident(
        self,
        db: Session,
        incident_id: str,
        actor: User,
        new_status: str,
        note: str = "",
        assigned_department: Optional[str] = None,
        severity: Optional[str] = None,
        resource_id: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        if new_status not in LIFECYCLE_STATUSES:
            raise ValueError(f"Invalid status '{new_status}'")

        inc = db.execute(
            select(Incident).options(selectinload(Incident.events)).where(Incident.id == incident_id)
        ).scalar_one_or_none()
        if not inc:
            return None

        if resource_id and (inc.is_simulated or (inc.tracking_id or "").startswith("SYN-")):
            raise ValueError("Synthetic or simulated incidents cannot dispatch live emergency resources.")

        old_status = inc.status
        inc.status = new_status
        if assigned_department:
            inc.assigned_department = assigned_department
        if severity and severity in VALID_SEVERITIES:
            inc.severity = severity

        metadata: Dict[str, Any] = {}
        if resource_id:
            resource = db.execute(select(EmergencyResource).where(EmergencyResource.id == resource_id)).scalar_one_or_none()
            if resource:
                resource.assigned_incident_id = inc.id
                resource.status = "ON_SCENE" if new_status == "ON_SCENE" else (
                    "AVAILABLE" if new_status in ("RESOLVED", "CLOSED") else "DISPATCHED"
                )
                metadata["resource_callsign"] = resource.callsign

        if new_status in ("RESOLVED", "CLOSED"):
            linked_res = db.execute(
                select(EmergencyResource).where(EmergencyResource.assigned_incident_id == inc.id)
            )
            for unit in linked_res.scalars().all():
                unit.status = "AVAILABLE"
                unit.assigned_incident_id = None

        db.add(
            IncidentEvent(
                incident_id=inc.id,
                actor_id=actor.id,
                actor_name=actor.full_name,
                actor_role=actor.role,
                from_status=old_status,
                to_status=new_status,
                note=note or f"Status updated from {old_status} to {new_status}",
                metadata_json=json.dumps(metadata) if metadata else None,
            )
        )
        db.commit()
        db.expire(inc)

        refreshed = db.execute(
            select(Incident).options(selectinload(Incident.events)).where(Incident.id == inc.id)
        ).scalar_one()
        serialized = serialize_incident(refreshed)

        await event_bus.broadcast_event(
            event_type="INCIDENT_UPDATED",
            source="Command Centre",
            severity="CRITICAL" if inc.severity == "CRITICAL" else "INFO",
            data={"incident": serialized},
        )
        return serialized

    def list_incidents(
        self,
        db: Session,
        status_filter: Optional[str] = None,
        reporter_id: Optional[str] = None,
        limit: int = 50,
    ) -> List[Dict[str, Any]]:
        stmt = select(Incident).options(selectinload(Incident.events)).order_by(Incident.created_at.desc()).limit(min(limit, 200))
        if status_filter:
            stmt = stmt.where(Incident.status == status_filter)
        if reporter_id:
            stmt = stmt.where(Incident.reporter_id == reporter_id)
        res = db.execute(stmt)
        return [serialize_incident(i) for i in res.scalars().all()]

    def get_by_tracking_id(self, db: Session, tracking_id: str) -> Optional[Dict[str, Any]]:
        inc = db.execute(
            select(Incident)
            .options(selectinload(Incident.events))
            .where(Incident.tracking_id == tracking_id.strip().upper())
        ).scalar_one_or_none()
        return serialize_incident(inc) if inc else None

    def list_resources(self, db: Session) -> List[Dict[str, Any]]:
        res = db.execute(select(EmergencyResource).order_by(EmergencyResource.department, EmergencyResource.callsign))
        return [
            {
                "id": r.id,
                "callsign": r.callsign,
                "resource_type": r.resource_type,
                "department": r.department,
                "status": r.status,
                "latitude": r.latitude,
                "longitude": r.longitude,
                "assigned_incident_id": r.assigned_incident_id,
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in res.scalars().all()
        ]


emergency_service = EmergencyService()
