import httpx
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response

from app.config import settings
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.department_agents import agent_orchestrator
from app.core.ai_gateway import ai_gateway
from app.core.auth import (
    DISPATCH_ROLES,
    OPERATOR_ROLES,
    get_current_user,
    record_audit,
    require_roles,
)
from app.core.security import human_approval_manager
from app.db.database import get_db
from app.db.models import CityAlert, User
from app.services.api_registry_service import api_registry_service
from app.services.copilot_service import copilot_service
from app.services.disaster_simulator import disaster_simulator
from app.seed_demo import get_demo_summary, seed_demo_data
from app.services.emergency_service import (
    LIFECYCLE_STATUSES,
    VALID_CATEGORIES,
    emergency_service,
)
from app.services.global_search_service import global_search_service
from app.services.live_data_service import live_data_service
from app.services.location_intelligence_service import location_intelligence_service
from app.services.scenario_engine import scenario_engine

router = APIRouter(prefix="/api/v1")


class SOSSubmitRequest(BaseModel):
    category: str = Field(..., min_length=2, max_length=40)
    description: str = Field(..., min_length=5, max_length=2000)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    address: Optional[str] = Field(default=None, max_length=500)
    location_source: str = Field(default="MANUAL", max_length=24)
    gps_accuracy_m: Optional[float] = Field(default=None, ge=0)
    image_data: Optional[str] = Field(default=None, max_length=1_500_000)
    severity: str = Field(default="HIGH", max_length=20)
    client_submission_id: Optional[str] = Field(default=None, max_length=64)


class IncidentStatusUpdateRequest(BaseModel):
    status: str
    note: str = ""
    assigned_department: Optional[str] = None
    severity: Optional[str] = None
    resource_id: Optional[str] = None


class CopilotQueryRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=600)
    user_lat: Optional[float] = Field(default=None, ge=-90, le=90)
    user_lon: Optional[float] = Field(default=None, ge=-180, le=180)


class ApprovalProcessRequest(BaseModel):
    req_id: str
    approved: bool = True
    comment: str = ""


# ----------------------------------------------------------------------
# Location & Geospatial Intelligence (No hardcoded New York fallbacks)
# ----------------------------------------------------------------------

@router.get("/location/detect")
async def detect_location(
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lon: Optional[float] = Query(default=None, ge=-180, le=180),
    user_tz: Optional[str] = None,
    user_lang: Optional[str] = None,
    gps_accuracy_m: Optional[float] = Query(default=None, ge=0),
):
    return await location_intelligence_service.detect_location_details(
        lat, lon, user_tz, user_lang, gps_accuracy_m
    )


@router.get("/location/search")
async def geocode_search(q: str = Query(..., min_length=2, max_length=120), limit: int = Query(6, ge=1, le=10)):
    return await location_intelligence_service.geocode_search(q, limit)


@router.get("/location/radius-intel")
async def get_radius_intelligence(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(5.0, ge=0.5, le=25.0),
    category: str = Query("ALL"),
):
    return await location_intelligence_service.get_radius_intelligence(lat, lon, radius_km, category)


@router.get("/location/roads")
async def get_road_network(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(3.0, ge=0.5, le=8.0),
):
    return await location_intelligence_service.fetch_road_network_geojson(lat, lon, radius_km)


@router.get("/location/buildings")
async def get_buildings(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_m: int = Query(400, ge=150, le=800),
):
    return await location_intelligence_service.fetch_buildings_geojson(lat, lon, radius_m)


@router.get("/location/route")
async def get_route(
    start_lat: float = Query(..., ge=-90, le=90),
    start_lon: float = Query(..., ge=-180, le=180),
    end_lat: float = Query(..., ge=-90, le=90),
    end_lon: float = Query(..., ge=-180, le=180),
    profile: str = Query("driving"),
):
    return await location_intelligence_service.get_route(start_lat, start_lon, end_lat, end_lon, profile)


@router.get("/city/state")
async def get_city_state(
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lon: Optional[float] = Query(default=None, ge=-180, le=180),
):
    return await live_data_service.get_city_state(lat, lon)


@router.get("/traffic/live")
async def get_live_traffic(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    return await live_data_service.fetch_live_traffic_flow(lat, lon)


@router.get("/traffic/tile/{z}/{x}/{y}.png")
async def proxy_tomtom_traffic_tile(z: int, x: int, y: int):
    """Server-side TomTom traffic flow raster tile proxy so TOMTOM_API_KEY stays off the browser."""
    if not settings.TOMTOM_API_KEY or z < 0 or z > 22:
        return Response(status_code=204)
    tile_url = (
        f"https://api.tomtom.com/traffic/map/4/tile/flow/relative0/{z}/{x}/{y}.png"
        f"?tileSize=256&key={settings.TOMTOM_API_KEY}"
    )
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(tile_url)
            if resp.status_code == 200 and resp.content:
                return Response(
                    content=resp.content,
                    media_type="image/png",
                    headers={"Cache-Control": "public, max-age=120"},
                )
    except Exception:
        pass
    return Response(status_code=204)


@router.get("/alerts")
async def get_public_alerts(
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lon: Optional[float] = Query(default=None, ge=-180, le=180),
    db: Session = Depends(get_db),
):
    res = db.execute(select(CityAlert).where(CityAlert.is_active.is_(True)).order_by(CityAlert.created_at.desc()).limit(20))
    db_alerts = [
        {
            "id": a.id,
            "title": a.title,
            "category": a.category,
            "severity": a.severity,
            "source": a.source,
            "description": a.description,
            "status": a.status,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in res.scalars().all()
    ]
    quakes = await live_data_service.fetch_earthquake_data(lat, lon)
    gdacs = await live_data_service.fetch_gdacs_alerts(lat, lon)
    return {
        "city_alerts": db_alerts,
        "earthquakes": quakes,
        "gdacs": gdacs,
    }


@router.get("/search")
async def global_search(q: str = Query(""), category: Optional[str] = None):
    results = global_search_service.search(q, category)
    return {"query": q, "count": len(results), "results": results}


# ----------------------------------------------------------------------
# Citizen SOS & Emergency Operations (Authenticated & Persisted)
# ----------------------------------------------------------------------

@router.post("/citizen/sos", status_code=201)
async def submit_citizen_sos(
    payload: SOSSubmitRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.category not in VALID_CATEGORIES:
        raise HTTPException(status_code=400, detail=f"Invalid category. Allowed: {', '.join(VALID_CATEGORIES)}")
    if payload.latitude is None and not payload.address:
        raise HTTPException(status_code=400, detail="Either GPS coordinates or manual address is required")

    result = await emergency_service.create_sos_incident(
        db=db,
        reporter=current_user,
        category=payload.category,
        description=payload.description,
        latitude=payload.latitude,
        longitude=payload.longitude,
        address=payload.address,
        location_source=payload.location_source,
        gps_accuracy_m=payload.gps_accuracy_m,
        image_data=payload.image_data,
        severity=payload.severity,
        client_submission_id=payload.client_submission_id,
    )
    record_audit(
        db,
        action="SOS_SUBMITTED",
        resource="/api/v1/citizen/sos",
        user=current_user,
        ip_address=request.client.host if request.client else None,
        status_code=201,
        details={"tracking_id": result["incident"]["tracking_id"], "duplicate": result["duplicate"]},
    )
    return {
        "status": "RECEIVED",
        "duplicate": result["duplicate"],
        "tracking_id": result["incident"]["tracking_id"],
        "incident": result["incident"],
        "message": "SOS received and queued for verified operator triage. Emergency dispatch requires operator confirmation.",
    }


@router.get("/citizen/sos/my")
async def my_sos_reports(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    incidents = emergency_service.list_incidents(db, reporter_id=current_user.id, limit=50)
    return {"incidents": incidents}


@router.get("/incidents/track/{tracking_id}")
async def track_incident(
    tracking_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    inc = emergency_service.get_by_tracking_id(db, tracking_id)
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    if current_user.role == "CITIZEN" and inc.get("reporter_id") != current_user.id:
        raise HTTPException(status_code=403, detail="Not authorized to view this incident")
    return {"incident": inc}


@router.get("/incidents/active")
async def get_active_incidents(
    status: Optional[str] = None,
    current_user: User = Depends(require_roles(OPERATOR_ROLES)),
    db: Session = Depends(get_db),
):
    incidents = emergency_service.list_incidents(db, status_filter=status, limit=100)
    return {
        "incidents": incidents,
        "lifecycle_statuses": list(LIFECYCLE_STATUSES),
        "active_disaster_simulation": disaster_simulator.active_disaster,
    }


@router.patch("/incidents/{incident_id}/status")
async def update_incident_status(
    incident_id: str,
    payload: IncidentStatusUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles(OPERATOR_ROLES)),
    db: Session = Depends(get_db),
):
    if payload.status in ("VERIFIED", "DISPATCHED") and current_user.role not in DISPATCH_ROLES:
        raise HTTPException(status_code=403, detail="Dispatch/verification requires operator or admin role")

    try:
        updated = await emergency_service.transition_incident(
            db=db,
            incident_id=incident_id,
            actor=current_user,
            new_status=payload.status,
            note=payload.note,
            assigned_department=payload.assigned_department,
            severity=payload.severity,
            resource_id=payload.resource_id,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    if not updated:
        raise HTTPException(status_code=404, detail="Incident not found")

    record_audit(
        db,
        action="INCIDENT_STATUS_CHANGED",
        resource=f"/api/v1/incidents/{incident_id}/status",
        user=current_user,
        ip_address=request.client.host if request.client else None,
        status_code=200,
        details={"tracking_id": updated["tracking_id"], "new_status": payload.status},
    )
    return {"incident": updated}


@router.get("/resources")
async def list_emergency_resources(
    current_user: User = Depends(require_roles(OPERATOR_ROLES)),
    db: Session = Depends(get_db),
):
    return {"resources": emergency_service.list_resources(db)}


# ----------------------------------------------------------------------
# AI Copilot, Agents & Simulations (Protected)
# ----------------------------------------------------------------------

@router.post("/copilot/query")
async def process_copilot_query(
    payload: CopilotQueryRequest,
    current_user: User = Depends(get_current_user),
):
    return await copilot_service.process_copilot_query(payload.query, payload.user_lat, payload.user_lon)


@router.get("/agents/status")
async def get_agents_status(current_user: User = Depends(require_roles(OPERATOR_ROLES))):
    return {"agents": agent_orchestrator.get_all_statuses()}


@router.post("/agents/run-cycle")
async def trigger_agent_cycle(
    lat: Optional[float] = Query(default=None, ge=-90, le=90),
    lon: Optional[float] = Query(default=None, ge=-180, le=180),
    current_user: User = Depends(require_roles(DISPATCH_ROLES)),
):
    city_data = await live_data_service.get_city_state(lat, lon)
    results = await agent_orchestrator.run_city_optimization_cycle(city_data)
    return {"status": "COMPLETED", "results": results}


@router.post("/scenario/simulate")
async def simulate_scenario(
    payload: Dict[str, Any],
    current_user: User = Depends(require_roles(DISPATCH_ROLES)),
):
    scenario_key = payload.get("scenario_key", "major_accident")
    severity = int(payload.get("severity", 8))
    location = str(payload.get("location", "Selected Sector"))
    res = await scenario_engine.execute_scenario(scenario_key, severity, location)
    return {"status": "SIMULATED", "is_simulated": True, "scenario": res}


@router.post("/disaster/trigger")
async def trigger_disaster(
    payload: Dict[str, Any],
    current_user: User = Depends(require_roles(DISPATCH_ROLES)),
):
    res = await disaster_simulator.trigger_disaster(
        disaster_type=str(payload.get("disaster_type", "Earthquake")),
        severity=int(payload.get("severity", 8)),
        location=str(payload.get("location", "Selected Sector")),
        lat=payload.get("lat"),
        lon=payload.get("lon"),
    )
    return {"status": "SIMULATED", "is_simulated": True, "disaster": res}


@router.post("/disaster/resolve")
async def resolve_disaster(current_user: User = Depends(require_roles(DISPATCH_ROLES))):
    res = await disaster_simulator.resolve_disaster()
    return {"status": "RESOLVED", "details": res}


@router.get("/human-approval/pending")
async def get_pending_approvals(
    current_user: User = Depends(require_roles(DISPATCH_ROLES)),
    db: Session = Depends(get_db),
):
    return {"pending": await human_approval_manager.get_pending_requests(db)}


@router.post("/human-approval/process")
async def process_approval(
    payload: ApprovalProcessRequest,
    request: Request,
    current_user: User = Depends(require_roles(DISPATCH_ROLES)),
    db: Session = Depends(get_db),
):
    res = await human_approval_manager.process_approval(
        req_id=payload.req_id,
        approved=payload.approved,
        reviewer_id=current_user.id,
        reviewer_email=current_user.email,
        user_comment=payload.comment,
        db=db,
    )
    if not res:
        raise HTTPException(status_code=404, detail="Approval request not found")

    record_audit(
        db,
        action="HUMAN_APPROVAL_PROCESSED",
        resource="/api/v1/human-approval/process",
        user=current_user,
        ip_address=request.client.host if request.client else None,
        status_code=200,
        details={"req_id": payload.req_id, "approved": payload.approved},
    )
    return {"status": "PROCESSED", "approval": res}


@router.get("/telemetry/ai-gateway")
async def get_ai_gateway_telemetry(current_user: User = Depends(require_roles(OPERATOR_ROLES))):
    return ai_gateway.get_telemetry()


@router.get("/admin/data-sources")
async def get_admin_data_sources(current_user: User = Depends(require_roles(OPERATOR_ROLES))):
    return {"providers": api_registry_service.get_registry()}


@router.post("/admin/data-sources/health-check")
async def check_admin_data_sources(current_user: User = Depends(require_roles(OPERATOR_ROLES))):
    providers = await api_registry_service.run_health_checks()
    return {"providers": providers}


@router.get("/demo/overview")
async def get_demo_mode_overview(
    limit: int = Query(default=25, ge=5, le=100),
    current_user: User = Depends(get_current_user),
):
    return get_demo_summary(limit_citizens=limit)


@router.post("/demo/seed")
async def trigger_demo_seed(
    count: int = Query(default=1000, ge=10, le=2000),
    current_user: User = Depends(require_roles(OPERATOR_ROLES)),
):
    if count != 1000:
        # allow test flexibility while defaulting to 1000
        pass
    summary = seed_demo_data(citizen_count=count, export_files=True)
    return {"label": "DEMO DATA — SYNTHETIC", "summary": summary}
