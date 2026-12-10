# CityVerse OS — Vetted Public API & Data Sources (`public-apis` Review)

Every external API in CityVerse OS is strictly reviewed and allowlisted in `backend/app/services/api_registry_service.py`. No arbitrary third-party URLs are executed dynamically.

## Reviewed Allowlist

| Category | Provider | Auth | Env Var | Rate Limit / Caching | Coverage | Real vs Synthetic |
| --- | --- | --- | --- | --- | --- | --- |
| Mapping & Buildings | OpenStreetMap Overpass API | None | — | 600s SQLite cache | Global | Real OSM data |
| Geocoding | OpenStreetMap Nominatim | User-Agent | — | 1 req/sec + SQLite cache | Global | Real OSM data |
| Road Routing | OSRM (`router.project-osrm.org`) | None | — | Best-effort demo router | Global | Real static road graph (NOT live traffic) |
| Traffic Flow & Incidents | TomTom Flow v4, Incidents v5 & Tiles | Backend API Key | `TOMTOM_API_KEY` | 2,500 req/day + 90s cache | Global (major/urban roads) | **Real live speed & incidents** |
| Weather & Wind | Open-Meteo Forecast API | None | — | 10,000 req/day + 600s cache | Global | Real forecast/analysis |
| Weather Fallback | OpenWeatherMap Current | Backend API Key | `OPENWEATHER_API_KEY` | 60 req/min + 600s cache | Global | Real weather observations |
| Air Quality (Model) | Open-Meteo CAMS Air Quality | None | — | 10,000 req/day + 600s cache | Global | Real CAMS model |
| Air Quality (Sensors) | OpenAQ v3 | `X-API-Key` | `OPENAQ_API_KEY` | API key quota | Sensor-dependent | Real ground monitors |
| Seismic / Earthquakes | USGS Earthquake Hazards Program | None | — | 180s SQLite cache | Global | Real seismic feed |
| Disasters | GDACS Disaster Alerts | None | — | 900s SQLite cache | Global | Real UN/EC feed |
| Fire Observations | NASA FIRMS | `MAP_KEY` | `NASA_FIRMS_KEY` | 5,000/10 min | Global | Real satellite hotspots |
| Test / Demo Data | Python Faker (`joke2k/faker`) | Local MIT package | — | Local offline seed | Bounded Demo Zone | **Synthetic (`is_synthetic=true`, `DEMO DATA — SYNTHETIC`)** |

## Honest Data Labelling Policy
- **LIVE**: Directly verified from upstream provider within cache TTL.
- **STALE**: Upstream temporarily unavailable; serving timestamped last-known response.
- **UNAVAILABLE**: Provider unreachable or credential unconfigured; never replaced by fake numbers.
- **DEMO DATA — SYNTHETIC**: Isolated Faker test records (`@cityverse.invalid` emails, non-dialable phones, cannot trigger real dispatch).
- **SIMULATION**: Visual 3D fire spread, flood depth, seismic rings, and simulated ambulance route animations when vehicle GPS is absent.
