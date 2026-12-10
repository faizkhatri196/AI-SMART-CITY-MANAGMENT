import asyncio
import time
from datetime import datetime, timezone
from typing import Any, Dict, List

import httpx

from app.config import settings


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# Strictly curated allowlist of reviewed public APIs (derived from official provider docs & public-apis catalogue review).
# Never execute arbitrary or unvetted external URLs.
ALLOWLISTED_PROVIDERS: List[Dict[str, Any]] = [
    {
        "id": "osm-overpass",
        "provider_name": "OpenStreetMap Overpass API",
        "category": "Mapping & Geospatial Infrastructure",
        "purpose": "Query real roads, building footprints/heights, hospitals, police, fire stations, hydrants, and shelters",
        "docs_url": "https://wiki.openstreetmap.org/wiki/Overpass_API",
        "endpoint": "https://overpass-api.de/api/interpreter",
        "health_url": "https://overpass-api.de/api/status",
        "auth_type": "None (Open Public API)",
        "env_var_name": None,
        "rate_limit": "Fair-use query timeout + backend SQLite cache",
        "data_freshness": "Continuous OSM edits",
        "license_url": "https://www.openstreetmap.org/copyright",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "osm-nominatim",
        "provider_name": "OpenStreetMap Nominatim",
        "category": "Geocoding & Reverse Geocoding",
        "purpose": "Resolve coordinates to addresses and search manual city/street queries",
        "docs_url": "https://nominatim.org/release-docs/latest/api/Overview/",
        "endpoint": "https://nominatim.openstreetmap.org/reverse",
        "health_url": "https://nominatim.openstreetmap.org/status.php?format=json",
        "auth_type": "None (User-Agent header required, 1 req/s limit)",
        "env_var_name": None,
        "rate_limit": "Max 1 req/s (enforced + cached in SQLite)",
        "data_freshness": "Continuous OSM edits",
        "license_url": "https://operations.osmfoundation.org/policies/nominatim/",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "osrm",
        "provider_name": "OSRM (Open Source Routing Machine)",
        "category": "Road-Network Routing",
        "purpose": "Calculate turn-by-turn road routes, distances, and static free-flow ETAs (not live traffic)",
        "docs_url": "https://project-osrm.org/docs/v5.24.0/api/",
        "endpoint": "https://router.project-osrm.org/route/v1/driving",
        "health_url": "https://router.project-osrm.org/route/v1/driving/72.5714,23.0225;72.5814,23.0325?overview=false",
        "auth_type": "None (Demo Public Router)",
        "env_var_name": None,
        "rate_limit": "Best-effort public server",
        "data_freshness": "Static OSM road graph",
        "license_url": "https://github.com/Project-OSRM/osrm-backend/blob/master/LICENSE.TXT",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "open-meteo-weather",
        "provider_name": "Open-Meteo Forecast API",
        "category": "Weather & Wind",
        "purpose": "Live temperature, wind speed/direction (critical for smoke plumes), humidity, precipitation",
        "docs_url": "https://open-meteo.com/en/docs",
        "endpoint": "https://api.open-meteo.com/v1/forecast",
        "health_url": "https://api.open-meteo.com/v1/forecast?latitude=23.0225&longitude=72.5714&current=temperature_2m",
        "auth_type": "None (Non-commercial free tier)",
        "env_var_name": None,
        "rate_limit": "10,000 calls/day free tier",
        "data_freshness": "15-min / hourly updates",
        "license_url": "https://open-meteo.com/en/terms",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "openweathermap",
        "provider_name": "OpenWeatherMap Current Weather",
        "category": "Weather Fallback & Visibility",
        "purpose": "Authenticated weather & visibility fallback when primary forecast endpoint is unreachable",
        "docs_url": "https://openweathermap.org/current",
        "endpoint": "https://api.openweathermap.org/data/2.5/weather",
        "health_url": "https://api.openweathermap.org/data/2.5/weather",
        "health_params": {"lat": "23.0225", "lon": "72.5714", "units": "metric"},
        "auth_type": "API Key (Backend env)",
        "env_var_name": "OPENWEATHER_API_KEY",
        "rate_limit": "60 calls/min (Free tier)",
        "data_freshness": "Real-time / 10 min",
        "license_url": "https://openweathermap.org/terms",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "open-meteo-aqi",
        "provider_name": "Open-Meteo Air Quality (CAMS)",
        "category": "Air Quality",
        "purpose": "Live PM2.5, PM10, US AQI, and atmospheric pollutant dispersion",
        "docs_url": "https://open-meteo.com/en/docs/air-quality-api",
        "endpoint": "https://air-quality-api.open-meteo.com/v1/air-quality",
        "health_url": "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=23.0225&longitude=72.5714&current=pm2_5,us_aqi",
        "auth_type": "None (Open)",
        "env_var_name": None,
        "rate_limit": "10,000 calls/day",
        "data_freshness": "Hourly forecast/analysis",
        "license_url": "https://open-meteo.com/en/terms",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "openaq-v3",
        "provider_name": "OpenAQ v3",
        "category": "Air Quality (Ground Stations)",
        "purpose": "Physical air-quality sensor station readings where ground monitors exist",
        "docs_url": "https://docs.openaq.org/",
        "endpoint": "https://api.openaq.org/v3/locations",
        "health_url": "https://api.openaq.org/v3/locations?limit=1",
        "auth_type": "API Key Header (X-API-Key)",
        "env_var_name": "OPENAQ_API_KEY",
        "rate_limit": "Standard API key quota",
        "data_freshness": "Station dependent",
        "license_url": "https://docs.openaq.org/about/about",
        "geo_coverage": "Global (sensor dependent)",
        "real_data": True,
    },
    {
        "id": "usgs-earthquake",
        "provider_name": "USGS Earthquake Hazards Program",
        "category": "Seismic & Earthquakes",
        "purpose": "Real-time global earthquake events, magnitudes, depths, and coordinates",
        "docs_url": "https://earthquake.usgs.gov/fdsnws/event/1/",
        "endpoint": "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson",
        "health_url": "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_day.geojson",
        "auth_type": "None (US Government Public Domain)",
        "env_var_name": None,
        "rate_limit": "Cached every 3 minutes",
        "data_freshness": "Near real-time (~1-5 min)",
        "license_url": "https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "gdacs",
        "provider_name": "GDACS Global Disaster Alert System",
        "category": "Disaster Monitoring",
        "purpose": "Cyclone, flood, drought, and volcano alerts from UN/EC coordination feeds",
        "docs_url": "https://www.gdacs.org/Alerts/default.aspx",
        "endpoint": "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH",
        "health_url": "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH",
        "health_params": {},
        "auth_type": "None (Open Feed)",
        "env_var_name": None,
        "rate_limit": "Cached every 15 minutes",
        "data_freshness": "Event-driven",
        "license_url": "https://www.gdacs.org/About/disclaimer.aspx",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "tomtom-traffic",
        "provider_name": "TomTom Traffic Flow v4, Incidents v5 & Tiles",
        "category": "Traffic & Transportation",
        "purpose": "Real-time road speed, free-flow benchmarks, road closures, live traffic incidents, and flow map tiles",
        "docs_url": "https://developer.tomtom.com/traffic-api/documentation/product-information/introduction",
        "endpoint": "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json",
        "health_url": "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json",
        "health_params": {"point": "23.0225,72.5714"},
        "auth_type": "API Key (Backend proxy only)",
        "env_var_name": "TOMTOM_API_KEY",
        "rate_limit": "Developer free tier (2,500 req/day non-tile, 50k tiles/day)",
        "data_freshness": "Real-time (~1-2 min)",
        "license_url": "https://developer.tomtom.com/terms-and-conditions",
        "geo_coverage": "Global (major & urban roads)",
        "real_data": True,
    },
    {
        "id": "nasa-firms",
        "provider_name": "NASA FIRMS Active Fire Data",
        "category": "Fire & Thermal Observations",
        "purpose": "VIIRS/MODIS satellite thermal anomaly and active fire detections",
        "docs_url": "https://firms.modaps.eosdis.nasa.gov/api/",
        "endpoint": "https://firms.modaps.eosdis.nasa.gov/api/area/csv",
        "health_url": None,
        "auth_type": "MAP_KEY (NASA Earthdata)",
        "env_var_name": "NASA_FIRMS_KEY",
        "rate_limit": "5,000 transactions / 10 min",
        "data_freshness": "Satellite pass latency (~3 hours NRT)",
        "license_url": "https://www.earthdata.nasa.gov/learn/use-data/data-use-policy",
        "geo_coverage": "Global",
        "real_data": True,
    },
    {
        "id": "python-faker",
        "provider_name": "Python Faker (joke2k/faker)",
        "category": "Synthetic Test Data Generator",
        "purpose": "Generate isolated synthetic citizen profiles and demo workflows (strictly labelled DEMO DATA — SYNTHETIC)",
        "docs_url": "https://faker.readthedocs.io/",
        "endpoint": "python -m app.seed_demo --count 1000",
        "health_url": None,
        "auth_type": "Local Python Package (MIT)",
        "env_var_name": None,
        "rate_limit": "Local offline generation",
        "data_freshness": "Static reproducible seed",
        "license_url": "https://github.com/joke2k/faker/blob/master/LICENSE.txt",
        "geo_coverage": "Demo Sandbox Bounding Box",
        "real_data": False,
    },
]


class APIRegistryService:
    def __init__(self) -> None:
        self._health_cache: Dict[str, Dict[str, Any]] = {}

    def _is_env_configured(self, env_name: str | None) -> bool:
        if not env_name:
            return True
        val = getattr(settings, env_name, "")
        return bool(val and str(val).strip())

    def get_registry(self) -> List[Dict[str, Any]]:
        entries = []
        for p in ALLOWLISTED_PROVIDERS:
            env_name = p["env_var_name"]
            configured = self._is_env_configured(env_name)
            cached_health = self._health_cache.get(p["id"], {})
            status = cached_health.get("status")
            if not status:
                if not configured:
                    status = "UNCONFIGURED"
                elif not p["real_data"]:
                    status = "SYNTHETIC_LOCAL"
                else:
                    status = "CONFIGURED"

            entries.append({
                "id": p["id"],
                "provider_name": p["provider_name"],
                "category": p["category"],
                "purpose": p["purpose"],
                "docs_url": p["docs_url"],
                "endpoint": p["endpoint"],
                "auth_type": p["auth_type"],
                "env_var_name": env_name,
                "key_configured": configured,
                "rate_limit": p["rate_limit"],
                "data_freshness": p["data_freshness"],
                "license_url": p["license_url"],
                "geo_coverage": p["geo_coverage"],
                "real_data": p["real_data"],
                "integration_status": status,
                "last_successful_health_check": cached_health.get("last_success"),
                "last_checked": cached_health.get("last_checked"),
                "latency_ms": cached_health.get("latency_ms"),
                "error_detail": cached_health.get("error"),  # never includes secrets
            })
        return entries

    async def _check_one(self, client: httpx.AsyncClient, p: Dict[str, Any]) -> None:
        pid = p["id"]
        env_name = p["env_var_name"]
        if not self._is_env_configured(env_name):
            self._health_cache[pid] = {
                "status": "UNCONFIGURED",
                "last_checked": _now_iso(),
                "error": f"Missing environment variable: {env_name}",
            }
            return

        health_url = p.get("health_url")
        if not health_url:
            self._health_cache[pid] = {
                "status": "SYNTHETIC_LOCAL" if not p["real_data"] else "CONFIGURED",
                "last_success": _now_iso(),
                "last_checked": _now_iso(),
                "latency_ms": 0,
                "error": None,
            }
            return

        headers: Dict[str, str] = {"User-Agent": "CityVerseOS-HealthCheck/2.0"}
        params: Dict[str, str] = dict(p.get("health_params") or {})
        if pid == "tomtom-traffic":
            params["key"] = settings.TOMTOM_API_KEY
        elif pid == "openweathermap":
            params["appid"] = settings.OPENWEATHER_API_KEY
        elif pid == "openaq-v3":
            headers["X-API-Key"] = settings.OPENAQ_API_KEY

        started = time.perf_counter()
        try:
            resp = await client.get(health_url, params=params or None, headers=headers)
            latency_ms = round((time.perf_counter() - started) * 1000)
            if 200 <= resp.status_code < 300:
                self._health_cache[pid] = {
                    "status": "HEALTHY",
                    "last_success": _now_iso(),
                    "last_checked": _now_iso(),
                    "latency_ms": latency_ms,
                    "error": None,
                }
            else:
                self._health_cache[pid] = {
                    "status": "DEGRADED",
                    "last_success": self._health_cache.get(pid, {}).get("last_success"),
                    "last_checked": _now_iso(),
                    "latency_ms": latency_ms,
                    "error": f"HTTP {resp.status_code} from provider",
                }
        except Exception as exc:
            self._health_cache[pid] = {
                "status": "UNREACHABLE",
                "last_success": self._health_cache.get(pid, {}).get("last_success"),
                "last_checked": _now_iso(),
                "latency_ms": None,
                "error": type(exc).__name__,
            }

    async def run_health_checks(self) -> List[Dict[str, Any]]:
        async with httpx.AsyncClient(timeout=httpx.Timeout(12.0, connect=6.0)) as client:
            await asyncio.gather(*(self._check_one(client, p) for p in ALLOWLISTED_PROVIDERS))
        return self.get_registry()


api_registry_service = APIRegistryService()
