# CityVerse OS — Environment & API Setup Guide

CityVerse OS is engineered to work **out of the box** using open, zero-key geospatial and environmental providers, while unlocking **Photorealistic 3D Tiles**, **Cesium World Terrain**, and **Live Traffic Flow** when optional API credentials are supplied.

---

## 1. Zero-Key Features (Work Immediately Without Any API Keys)

| Capability | Provider | Notes |
| --- | --- | --- |
| **2D Street Map** | OpenStreetMap Raster Tiles (`tile.openstreetmap.org`) | Real streets, labels, zoom 0–19 |
| **Satellite Imagery** | Esri World Imagery | Global aerial/satellite raster tiles |
| **3D Globe & OSM Buildings** | CesiumJS + Overpass API | Real 3D Earth + extruded OSM building footprints (`height` / `building:levels` where tagged) |
| **Geocoding & Search** | Nominatim (OpenStreetMap) | Reverse geocoding & city/address search (rate-limited & cached in SQLite) |
| **Nearby Facilities & Roads** | Overpass API (OpenStreetMap) | Hospitals, pharmacies, police, fire stations, hydrants, shelters, road network GeoJSON |
| **Routing & Travel Times** | OSRM (`router.project-osrm.org`) | Real road-network emergency & alternative routes (not live congestion) |
| **Weather & Air Quality** | Open-Meteo Forecast & Air Quality API | Temperature, wind speed/direction, precipitation, PM2.5, US AQI |
| **Earthquakes & Disasters** | USGS Earthquake API & GDACS | Real seismic events and global disaster alerts |

---

## 2. Optional Credentials (Unlock Enhanced 3D & Live Traffic)

### Frontend (`frontend/.env.local`)

Copy `frontend/.env.local.example` to `frontend/.env.local`:

1. **`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`** *(Optional — Photorealistic 3D City)*
   - **Enables**: Google Photorealistic 3D Tiles inside the CesiumJS 3D Digital Twin where Google has photogrammetric coverage.
   - **Official Docs**: https://developers.google.com/maps/documentation/tile/3d-tiles
   - **Get API Key**: https://developers.google.com/maps/documentation/tile/get-api-key (Enable *Map Tiles API* + billing).
2. **`NEXT_PUBLIC_CESIUM_ION_TOKEN`** *(Optional — 3D Terrain & Cesium OSM Buildings)*
   - **Enables**: Cesium World Terrain elevation mesh and Cesium ion OSM Buildings 3D Tileset.
   - **Official Docs**: https://cesium.com/learn/cesiumjs-learn/
   - **Signup**: https://ion.cesium.com/tokens
3. **`NEXT_PUBLIC_MAPTILER_KEY`** *(Optional — MapTiler Streets v2)*
   - **Enables**: High-DPI MapTiler Streets v2 basemap for 2D MapLibre (otherwise falls back to OpenStreetMap).
   - **Signup**: https://cloud.maptiler.com/account/keys/

### Backend (`backend/.env`)

Copy `backend/.env.example` to `backend/.env`:

1. **`JWT_SECRET_KEY`** *(Recommended for production)*
   - Random secret string used to sign JWT access and refresh tokens. In development, an ephemeral secret is generated if omitted.
2. **`TOMTOM_API_KEY`** *(Optional — Live Traffic Flow)*
   - **Enables**: Real-time road speed, free-flow speed, and congestion ratio from TomTom Flow Segment Data.
   - **Official Docs**: https://developer.tomtom.com/traffic-api/documentation/traffic-flow/flow-segment-data
3. **`OPENAQ_API_KEY`** *(Optional — Ground Station Air Quality)*
   - **Enables**: OpenAQ v3 ground-station PM2.5/NO2 measurements alongside Open-Meteo CAMS.
   - **Signup**: https://explore.openaq.org/register
4. **`NASA_FIRMS_KEY`** *(Optional — Satellite Thermal Anomalies)*
   - **Enables**: NASA FIRMS VIIRS/MODIS active fire hotspot observations.
   - **Signup**: https://firms.modaps.eosdis.nasa.gov/api/area/
5. **`GROQ_API_KEY` / `GEMINI_API_KEY` / `OPENAI_API_KEY`** *(Optional — LLM Copilot Synthesis)*
   - **Enables**: Natural-language reasoning in `/agents` over live backend geospatial & incident data.

---

## 3. Running Locally

```powershell
# Terminal 1 — Backend (http://127.0.0.1:8000)
cd backend
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal 2 — Frontend (http://localhost:3000)
cd frontend
npm run build
npm run start -- -H 0.0.0.0 -p 3000
```
