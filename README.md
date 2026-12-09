# CityVerse OS — AI-Powered Smart City Intelligence & Emergency Response Platform

CityVerse OS is a full-stack Smart City Command Centre, 2D/3D Geospatial Digital Twin, Emergency Operations Centre, and Offline-First Citizen SOS Platform built with **Next.js 14**, **MapLibre GL JS**, **FastAPI**, **SQLAlchemy**, and **Multi-Agent AI Orchestration**.

---

## Architecture Overview

```mermaid
flowchart LR
    Citizen["Citizen PWA (IndexedDB Offline Queue)"] -->|JWT + HTTPS| API["FastAPI API Gateway + RBAC + Rate Limiter"]
    Operator["Command Centre & 3D Digital Twin (MapLibre GL)"] -->|JWT + WSS| WS["WebSocket Event Bus"]
    API --> DB["SQLAlchemy DB (SQLite / PostgreSQL)"]
    API --> Geo["Geospatial Engine (Nominatim, Overpass, OSRM)"]
    API --> Live["Live Telemetry (Open-Meteo, USGS, GDACS, TomTom*)"]
    API --> AI["Multi-Agent Orchestrator & RAG (Groq / Gemini / OpenAI)"]
    WS --> Operator
```

> `*` Optional commercial adapter (`TOMTOM_API_KEY` / `OPENAQ_API_KEY` / `NASA_FIRMS_KEY`). When unconfigured, the platform reports `UNAVAILABLE` rather than fabricating data.

---

## Key Capabilities

1. **Authentication, RBAC & Security**:
   - PBKDF2-HMAC-SHA256 password hashing (310,000 iterations), JWT access tokens, rotating refresh tokens with reuse detection & revocation.
   - 8-role RBAC: `SUPER_ADMIN`, `CITY_ADMIN`, `EMERGENCY_OPERATOR`, `DEPARTMENT_MANAGER`, `POLICE_OFFICER`, `FIRE_RESPONDER`, `MEDICAL_RESPONDER`, `CITIZEN`.
   - Protected REST endpoints, authenticated WebSocket (`/ws/city?token=...`), rate-limiting, security headers, and persistent `AuditLog`.
2. **Real Location & Geospatial Intelligence**:
   - Zero hardcoded city defaults: requires browser GPS (with real `coords.accuracy`) or explicit user city/address search.
   - Exact Haversine distance, compass bearing, and cardinal directions.
   - Rate-limited & DB-cached Nominatim geocoding, OpenStreetMap Overpass API facility queries, and OSRM road network routing.
3. **Live Real-World Data Providers (with Freshness Badges)**:
   - Every data source displays `LIVE`, `DELAYED`, `STALE`, `SIMULATED`, or `UNAVAILABLE` with ISO timestamps:
     - **Open-Meteo Weather & Air Quality** (no key required)
     - **USGS Earthquake Hazards** & **GDACS Global Disaster Alerts** (no key required)
     - **OpenStreetMap Overpass & Nominatim & OSRM** (no key required)
     - **OpenAQ v3 & TomTom Traffic Flow** (optional API keys)
4. **Emergency Operations Centre & Citizen SOS**:
   - Citizen SOS intake with GPS/Manual location, photo attachment, unique tracking ID (`SOS-YYYYMMDD-XXXX`), and full lifecycle (`RECEIVED → UNDER_REVIEW → VERIFIED → ASSIGNED → RESPONDING → ON_SCENE → RESOLVED → CLOSED`).
   - Dispatch & status transitions require authorized operator/responder roles.
5. **2D/3D Geospatial Digital Twin (MapLibre GL JS)**:
   - Real extruded 3D OSM buildings (`fill-extrusion`), interactive facility layers, incident markers, OSRM route overlays, and 2D/3D pitch toggle.
6. **Offline-First PWA & Mesh Architecture**:
   - Service Worker app-shell caching + IndexedDB offline SOS queue with automatic synchronization, duplicate prevention (`client_submission_id`), and explicit local-queue status.
   - Companion native BLE / Wi-Fi Direct mesh specification in [docs/MESH_ARCHITECTURE.md](docs/MESH_ARCHITECTURE.md).
7. **Tool-Equipped Multi-Agent AI & RAG**:
   - 7 specialized agents (`Traffic`, `Emergency Analysis`, `Geospatial`, `Weather & Disaster`, `Environmental`, `Resource Recommendation`, `Citizen Support`) running in parallel with RAG over persistent incident history, structured JSON outputs, and human-in-the-loop approval gates.

---

## Local Setup

### 1. Environment Configuration
Copy `.env.example` to `backend/.env` and set `JWT_SECRET_KEY` and any optional AI/API keys (`GROQ_API_KEY`, `GEMINI_API_KEY`, `TOMTOM_API_KEY`, `OPENAQ_API_KEY`).

### 2. Backend (FastAPI)
```bash
cd backend
python -m venv venv
# Windows: venv\Scripts\activate | Linux/macOS: source venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 3. Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000`.

### 4. Development Seed Accounts
On first startup on an empty database, development accounts are seeded (`citizen@cityverse.local`, `operator@cityverse.local`, `admin@cityverse.local`). Quick-fill buttons are available on `/login` for testing.

### 5. Running Tests
```bash
backend/venv/Scripts/python.exe -m pytest backend/tests/test_platform.py -v
cd frontend && npm run build
```
