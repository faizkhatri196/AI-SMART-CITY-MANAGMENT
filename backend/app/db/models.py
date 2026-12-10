import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column, String, Integer, Float, Boolean, DateTime, Text, ForeignKey, Index
)
from sqlalchemy.orm import relationship
from app.db.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=new_uuid)
    email = Column(String(255), unique=True, nullable=False, index=True)
    full_name = Column(String(120), nullable=False)
    password_hash = Column(String(256), nullable=False)
    role = Column(String(40), nullable=False, default="CITIZEN", index=True)
    department = Column(String(80), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    last_login_at = Column(DateTime(timezone=True), nullable=True)

    sessions = relationship("UserSession", back_populates="user", cascade="all, delete-orphan")


class UserSession(Base):
    __tablename__ = "sessions"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    refresh_token_hash = Column(String(128), nullable=False, index=True)
    user_agent = Column(String(255), nullable=True)
    ip_address = Column(String(64), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    user = relationship("User", back_populates="sessions")


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(String(36), primary_key=True, default=new_uuid)
    tracking_id = Column(String(32), unique=True, nullable=False, index=True)
    title = Column(String(255), nullable=False)
    category = Column(String(40), nullable=False, index=True)
    severity = Column(String(20), nullable=False, default="HIGH", index=True)
    status = Column(String(24), nullable=False, default="RECEIVED", index=True)
    description = Column(Text, nullable=False)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    address = Column(String(500), nullable=True)
    location_source = Column(String(24), nullable=False, default="MANUAL")
    gps_accuracy_m = Column(Float, nullable=True)
    image_data = Column(Text, nullable=True)
    reporter_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    reporter_name = Column(String(120), nullable=True)
    assigned_department = Column(String(80), nullable=True)
    assigned_responder_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    ai_triage_summary = Column(Text, nullable=True)
    is_simulated = Column(Boolean, default=False, nullable=False)
    client_submission_id = Column(String(64), unique=True, nullable=True, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)

    events = relationship("IncidentEvent", back_populates="incident", cascade="all, delete-orphan", order_by="IncidentEvent.created_at")


class IncidentEvent(Base):
    __tablename__ = "incident_events"

    id = Column(String(36), primary_key=True, default=new_uuid)
    incident_id = Column(String(36), ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True)
    actor_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name = Column(String(120), nullable=True)
    actor_role = Column(String(40), nullable=True)
    from_status = Column(String(24), nullable=True)
    to_status = Column(String(24), nullable=False)
    note = Column(Text, nullable=True)
    metadata_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    incident = relationship("Incident", back_populates="events")


class EmergencyResource(Base):
    __tablename__ = "emergency_resources"

    id = Column(String(36), primary_key=True, default=new_uuid)
    callsign = Column(String(40), unique=True, nullable=False)
    resource_type = Column(String(40), nullable=False, index=True)
    department = Column(String(80), nullable=False, index=True)
    status = Column(String(24), nullable=False, default="AVAILABLE", index=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    assigned_incident_id = Column(String(36), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class ApprovalRequest(Base):
    __tablename__ = "approval_requests"

    id = Column(String(40), primary_key=True)
    agent_name = Column(String(80), nullable=False)
    action = Column(String(160), nullable=False)
    reason = Column(Text, nullable=False)
    risk_level = Column(String(20), nullable=False, default="HIGH")
    payload_json = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="PENDING", index=True)
    incident_id = Column(String(36), ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    reviewed_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_by_email = Column(String(255), nullable=True)
    review_comment = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    processed_at = Column(DateTime(timezone=True), nullable=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), nullable=True, index=True)
    user_email = Column(String(255), nullable=True)
    role = Column(String(40), nullable=True)
    action = Column(String(100), nullable=False, index=True)
    resource = Column(String(255), nullable=False)
    ip_address = Column(String(64), nullable=True)
    status_code = Column(Integer, nullable=True)
    details_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False, index=True)


class ProviderCache(Base):
    __tablename__ = "provider_cache"

    cache_key = Column(String(255), primary_key=True)
    provider = Column(String(60), nullable=False, index=True)
    payload_json = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="LIVE")
    fetched_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)


class CityAlert(Base):
    __tablename__ = "city_alerts"

    id = Column(String(36), primary_key=True, default=new_uuid)
    title = Column(String(255), nullable=False)
    category = Column(String(40), nullable=False)
    severity = Column(String(20), nullable=False, default="WARNING")
    source = Column(String(80), nullable=False)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    radius_km = Column(Float, default=5.0)
    description = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="LIVE")
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


Index("idx_incidents_status_created", Incident.status, Incident.created_at)


class SyntheticCitizen(Base):
    __tablename__ = "synthetic_citizens"

    citizen_id = Column(String(40), primary_key=True)
    first_name = Column(String(80), nullable=False)
    last_name = Column(String(80), nullable=False)
    full_name = Column(String(160), nullable=False)
    age = Column(Integer, nullable=False)
    city = Column(String(80), nullable=False)
    area = Column(String(120), nullable=False)
    synthetic_address = Column(String(300), nullable=False)
    email = Column(String(200), unique=True, nullable=False, index=True)
    masked_phone = Column(String(40), nullable=False)
    registration_date = Column(String(40), nullable=False)
    account_status = Column(String(32), nullable=False, default="ACTIVE")
    preferred_language = Column(String(32), nullable=False)
    demo_user = Column(Boolean, default=True, nullable=False)
    is_synthetic = Column(Boolean, default=True, nullable=False, index=True)
    seed_namespace = Column(String(40), nullable=False, default="demo_v1", index=True)


class SyntheticEntity(Base):
    __tablename__ = "synthetic_entities"

    id = Column(String(48), primary_key=True)
    entity_type = Column(String(40), nullable=False, index=True)  # EMERGENCY_REPORT, TRAFFIC_INCIDENT, HOSPITAL, POLICE_STATION, FIRE_STATION, AMBULANCE
    title = Column(String(200), nullable=False)
    category = Column(String(60), nullable=False)
    severity = Column(String(24), nullable=False, default="MODERATE")
    status = Column(String(32), nullable=False, default="DEMO_READY")
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    area = Column(String(120), nullable=False)
    details_json = Column(Text, nullable=True)
    is_synthetic = Column(Boolean, default=True, nullable=False, index=True)
    seed_namespace = Column(String(40), nullable=False, default="demo_v1", index=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
