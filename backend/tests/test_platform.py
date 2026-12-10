import os
import sys
import tempfile
import pytest
import pytest_asyncio
import httpx

BACKEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

TEST_DB_PATH = os.path.join(tempfile.gettempdir(), "test_cityverse.db")
if os.path.exists(TEST_DB_PATH):
    os.remove(TEST_DB_PATH)

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"
os.environ["JWT_SECRET_KEY"] = "test-secret-key-for-pytest-only-32chars"
os.environ["CITY_LAT"] = ""
os.environ["CITY_LON"] = ""
os.environ["DEFAULT_CITY"] = ""

from app.main import app  # noqa: E402
from app.db.database import SessionLocal, init_db  # noqa: E402
from app.core.auth import seed_default_users  # noqa: E402
from app.services.emergency_service import seed_default_resources  # noqa: E402
from app.services.geo_utils import bearing_to_cardinal, compass_bearing_deg, haversine_km  # noqa: E402


@pytest.fixture(scope="module", autouse=True)
def setup_test_db():
    init_db()
    with SessionLocal() as db:
        seed_default_users(db)
        seed_default_resources(db)
    yield
    if os.path.exists(TEST_DB_PATH):
        try:
            os.remove(TEST_DB_PATH)
        except OSError:
            pass


@pytest_asyncio.fixture
async def client():
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as c:
        yield c


@pytest.mark.asyncio
async def test_health_and_security_headers(client: httpx.AsyncClient):
    res = await client.get("/health")
    assert res.status_code == 200
    assert res.json()["status"] == "healthy"
    assert res.headers.get("X-Content-Type-Options") == "nosniff"
    assert res.headers.get("X-Frame-Options") == "DENY"


def test_geospatial_math():
    dist = haversine_km(37.7749, -122.4194, 34.0522, -118.2437)
    assert 550.0 < dist < 570.0
    brg = compass_bearing_deg(37.7749, -122.4194, 34.0522, -118.2437)
    assert 130.0 < brg < 145.0
    assert bearing_to_cardinal(brg) == "SE"


@pytest.mark.asyncio
async def test_no_new_york_fallback_on_detect(client: httpx.AsyncClient):
    res = await client.get("/api/v1/location/detect")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "LOCATION_REQUIRED"
    assert "latitude" not in body


@pytest.mark.asyncio
async def test_register_ignores_role_and_enforces_rbac(client: httpx.AsyncClient):
    reg = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "testcitizen@example.com",
            "full_name": "Test Citizen",
            "password": "StrongPassword123!",
            "role": "SUPER_ADMIN",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["user"]["role"] == "CITIZEN"
    citizen_token = data["access_token"]
    refresh_token = data["refresh_token"]

    headers = {"Authorization": f"Bearer {citizen_token}"}
    assert (await client.get("/api/v1/incidents/active", headers=headers)).status_code == 403
    assert (await client.get("/api/v1/users", headers=headers)).status_code == 403
    assert (await client.get("/api/v1/human-approval/pending", headers=headers)).status_code == 403

    ref1 = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert ref1.status_code == 200
    new_refresh = ref1.json()["refresh_token"]
    assert new_refresh != refresh_token

    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert reuse.status_code == 401


@pytest.mark.asyncio
async def test_sos_lifecycle_and_duplicate_prevention(client: httpx.AsyncClient):
    login_c = await client.post(
        "/api/v1/auth/login",
        json={"email": "citizen@cityverse.local", "password": "Citizen@CityVerse2026!"},
    )
    assert login_c.status_code == 200
    c_headers = {"Authorization": f"Bearer {login_c.json()['access_token']}"}

    unauth = await client.post("/api/v1/citizen/sos", json={"category": "Medical", "description": "Help needed"})
    assert unauth.status_code == 401

    sos_payload = {
        "category": "Medical",
        "description": "Chest pain emergency near station entrance",
        "latitude": 19.0760,
        "longitude": 72.8777,
        "address": "Central Station Road",
        "location_source": "GPS",
        "gps_accuracy_m": 12.4,
        "severity": "CRITICAL",
        "client_submission_id": "offline-uuid-001",
    }
    sos1 = await client.post("/api/v1/citizen/sos", json=sos_payload, headers=c_headers)
    assert sos1.status_code == 201
    b1 = sos1.json()
    assert b1["status"] == "RECEIVED"
    assert b1["incident"]["status"] == "REPORTED"
    assert b1["duplicate"] is False
    tracking_id = b1["tracking_id"]
    inc_id = b1["incident"]["id"]

    sos2 = await client.post("/api/v1/citizen/sos", json=sos_payload, headers=c_headers)
    assert sos2.status_code == 201
    assert sos2.json()["duplicate"] is True
    assert sos2.json()["tracking_id"] == tracking_id

    login_op = await client.post(
        "/api/v1/auth/login",
        json={"email": "operator@cityverse.local", "password": "Operator@CityVerse2026!"},
    )
    assert login_op.status_code == 200
    op_headers = {"Authorization": f"Bearer {login_op.json()['access_token']}"}

    resources = (await client.get("/api/v1/resources", headers=op_headers)).json()["resources"]
    med_unit = next(r for r in resources if r["resource_type"] == "AMBULANCE")

    upd = await client.patch(
        f"/api/v1/incidents/{inc_id}/status",
        json={
            "status": "DISPATCHED",
            "note": "Verified by operator and dispatched MED-UNIT-01",
            "resource_id": med_unit["id"],
        },
        headers=op_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["incident"]["status"] == "DISPATCHED"
    assert len(upd.json()["incident"]["timeline"]) == 2

    trk = await client.get(f"/api/v1/incidents/track/{tracking_id}", headers=c_headers)
    assert trk.status_code == 200
    assert trk.json()["incident"]["status"] == "DISPATCHED"

    res_upd = await client.patch(
        f"/api/v1/incidents/{inc_id}/status",
        json={"status": "RESOLVED", "note": "Patient stabilized and transported"},
        headers=op_headers,
    )
    assert res_upd.status_code == 200
    resources_after = (await client.get("/api/v1/resources", headers=op_headers)).json()["resources"]
    med_after = next(r for r in resources_after if r["id"] == med_unit["id"])
    assert med_after["status"] == "AVAILABLE"


@pytest.mark.asyncio
async def test_api_registry_and_no_secret_leakage(client: httpx.AsyncClient):
    login_op = await client.post(
        "/api/v1/auth/login",
        json={"email": "operator@cityverse.local", "password": "Operator@CityVerse2026!"},
    )
    assert login_op.status_code == 200
    headers = {"Authorization": f"Bearer {login_op.json()['access_token']}"}

    reg_resp = await client.get("/api/v1/admin/data-sources", headers=headers)
    assert reg_resp.status_code == 200
    providers = reg_resp.json()["providers"]
    assert len(providers) >= 10
    raw_text = reg_resp.text
    from app.config import settings
    if settings.TOMTOM_API_KEY:
        assert settings.TOMTOM_API_KEY not in raw_text
        tt = next(p for p in providers if p["id"] == "tomtom-traffic")
        assert tt["key_configured"] is True
    if settings.OPENWEATHER_API_KEY:
        assert settings.OPENWEATHER_API_KEY not in raw_text


@pytest.mark.asyncio
async def test_faker_1000_citizens_idempotent_and_isolated(client: httpx.AsyncClient):
    from app.seed_demo import get_demo_summary, seed_demo_data
    from app.db.database import SessionLocal
    from app.db.models import User, SyntheticCitizen
    from sqlalchemy import func, select

    with SessionLocal() as db:
        prod_users_before = db.execute(select(func.count(User.id))).scalar()

    first_run = seed_demo_data(citizen_count=1000, export_files=False)
    second_run = seed_demo_data(citizen_count=1000, export_files=False)
    assert first_run["citizens"] == 1000
    assert second_run["citizens"] == 1000
    assert second_run["emergency_reports"] == 50
    assert second_run["traffic_incidents"] == 30
    assert second_run["hospitals"] == 20
    assert second_run["police_stations"] == 15
    assert second_run["fire_stations"] == 10
    assert second_run["ambulances"] == 25

    with SessionLocal() as db:
        prod_users_after = db.execute(select(func.count(User.id))).scalar()
        total_synth = db.execute(select(func.count(SyntheticCitizen.citizen_id))).scalar()
        unique_ids = db.execute(select(func.count(func.distinct(SyntheticCitizen.citizen_id)))).scalar()
        sample = db.execute(select(SyntheticCitizen).limit(5)).scalars().all()
        assert prod_users_before == prod_users_after
        assert total_synth == 1000
        assert unique_ids == 1000
        assert all(c.is_synthetic and c.email.endswith(".invalid") for c in sample)

    login_c = await client.post(
        "/api/v1/auth/login",
        json={"email": "citizen@cityverse.local", "password": "Citizen@CityVerse2026!"},
    )
    c_headers = {"Authorization": f"Bearer {login_c.json()['access_token']}"}
    demo_resp = await client.get("/api/v1/demo/overview", headers=c_headers)
    assert demo_resp.status_code == 200
    body = demo_resp.json()
    assert body["label"] == "DEMO DATA — SYNTHETIC"
    assert body["citizen_count"] == 1000


@pytest.mark.asyncio
async def test_synthetic_incident_cannot_dispatch_real_units():
    from app.db.database import SessionLocal
    from app.db.models import EmergencyResource, Incident, User
    from app.services.emergency_service import emergency_service
    from sqlalchemy import select

    with SessionLocal() as db:
        op = db.execute(select(User).where(User.email == "operator@cityverse.local")).scalar_one()
        unit = db.execute(select(EmergencyResource)).scalars().first()
        sim_inc = Incident(
            tracking_id="SYN-TEST-001",
            title="[DEMO] Simulated Fire Drill",
            category="Fire",
            severity="HIGH",
            status="REPORTED",
            description="Synthetic dispatch guard test",
            is_simulated=True,
        )
        db.add(sim_inc)
        db.commit()

        with pytest.raises(ValueError, match="Synthetic or simulated incidents"):
            await emergency_service.transition_incident(
                db=db,
                incident_id=sim_inc.id,
                actor=op,
                new_status="DISPATCHED",
                resource_id=unit.id,
            )
