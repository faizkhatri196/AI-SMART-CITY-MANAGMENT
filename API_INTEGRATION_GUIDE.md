# CityVerse OS — API Integration & Security Guide

## 1. Existing Configured Credentials
- **`TOMTOM_API_KEY`** *(Backend `backend/.env`)*: Already configured and proxied securely via `/api/v1/traffic/live` and `/api/v1/traffic/tile/{z}/{x}/{y}.png`. Never exposed in frontend bundles, Git commits, or responses.
- **`OPENWEATHER_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `LANGCHAIN_API_KEY`** *(Backend `backend/.env`)*: Active on backend only.

## 2. Zero-Key Features
OpenStreetMap Overpass, Nominatim, OSRM routing, Open-Meteo Weather & Air Quality, USGS Earthquakes, GDACS Disaster Alerts, MapLibre 2D OSM tiles, Esri World Imagery, and CesiumJS 3D globe + OSM building footprints all work without any paid API keys.

## 3. Optional Keys (Copy `.env.example` → `.env` / `.env.local`)
- `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` ([Map Tiles 3D API](https://developers.google.com/maps/documentation/tile/get-api-key)) — Google Photorealistic 3D Tiles in CesiumJS.
- `NEXT_PUBLIC_CESIUM_ION_TOKEN` ([Cesium ion](https://ion.cesium.com/tokens)) — Cesium World Terrain + Cesium OSM Buildings.
- `NEXT_PUBLIC_MAPTILER_KEY` ([MapTiler Cloud](https://cloud.maptiler.com/account/keys/)) — MapTiler Streets v2 high-DPI basemap.
- `OPENAQ_API_KEY` ([OpenAQ](https://explore.openaq.org/register)) — Ground sensor AQI monitoring.
- `NASA_FIRMS_KEY` ([NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/api/area/)) — Satellite thermal hotspot observations.

## 4. Synthetic Demo Seeding (`joke2k/faker`)
Generate an isolated, reproducible 1,000-citizen demo dataset + 150 demo entities + CSV/JSON exports:
```powershell
cd backend
.\venv\Scripts\python.exe -m app.seed_demo --count 1000
```
Clean up demo records without affecting real accounts or incidents:
```powershell
.\venv\Scripts\python.exe -m app.seed_demo --clean
```
