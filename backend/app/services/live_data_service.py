import asyncio
import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import func, select

from app.config import settings
from app.db.database import SessionLocal
from app.db.models import EmergencyResource, Incident
from app.services.geo_utils import haversine_km
from app.services.provider_cache import get_cached_provider_data, set_cached_provider_data

logger = logging.getLogger("LiveDataService")

WMO_CODES = {
    0: "Clear Sky",
    1: "Mainly Clear",
    2: "Partly Cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing Rime Fog",
    51: "Light Drizzle",
    53: "Moderate Drizzle",
    55: "Dense Drizzle",
    61: "Slight Rain",
    63: "Moderate Rain",
    65: "Heavy Rain",
    71: "Slight Snow",
    73: "Moderate Snow",
    75: "Heavy Snow",
    80: "Rain Showers",
    81: "Moderate Rain Showers",
    82: "Violent Rain Showers",
    95: "Thunderstorm",
    96: "Thunderstorm with Hail",
    99: "Severe Thunderstorm with Hail",
}


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class LiveDataService:
    async def fetch_weather_data(self, lat: float, lon: float) -> Dict[str, Any]:
        cache_key = f"weather:{lat:.3f}:{lon:.3f}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {**cached["data"], "status": cached["status"], "fetched_at": cached["fetched_at"]}

        url = (
            "https://api.open-meteo.com/v1/forecast"
            f"?latitude={lat}&longitude={lon}"
            "&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,"
            "weather_code,surface_pressure,wind_speed_10m,wind_direction_10m"
            "&timezone=auto"
        )
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(url)
                if resp.status_code == 200:
                    data = resp.json()
                    cur = data.get("current", {})
                    wmo = int(cur.get("weather_code", 0))
                    payload = {
                        "source": "Open-Meteo Forecast API",
                        "latitude": lat,
                        "longitude": lon,
                        "temp_c": cur.get("temperature_2m"),
                        "feels_like_c": cur.get("apparent_temperature"),
                        "humidity_pct": cur.get("relative_humidity_2m"),
                        "pressure_hpa": cur.get("surface_pressure"),
                        "wind_speed_kmh": cur.get("wind_speed_10m"),
                        "wind_direction_deg": cur.get("wind_direction_10m"),
                        "precipitation_mm": cur.get("precipitation"),
                        "weather_condition": WMO_CODES.get(wmo, f"WMO Code {wmo}"),
                        "timezone": data.get("timezone", "UTC"),
                    }
                    await set_cached_provider_data(cache_key, "open-meteo-weather", payload, ttl_seconds=600, status="LIVE")
                    return {**payload, "status": "LIVE", "fetched_at": _now_iso()}
                logger.warning(f"Open-Meteo Weather HTTP {resp.status_code}")
        except Exception as e:
            logger.warning(f"Open-Meteo Weather failed: {e}")

        if settings.OPENWEATHER_API_KEY:
            try:
                ow_url = (
                    "https://api.openweathermap.org/data/2.5/weather"
                    f"?lat={lat}&lon={lon}&appid={settings.OPENWEATHER_API_KEY}&units=metric"
                )
                async with httpx.AsyncClient(timeout=8.0) as client:
                    ow_resp = await client.get(ow_url)
                    if ow_resp.status_code == 200:
                        ow = ow_resp.json()
                        main = ow.get("main", {})
                        wind = ow.get("wind", {})
                        weather_desc = (ow.get("weather") or [{}])[0].get("description", "Clear").title()
                        payload = {
                            "source": "OpenWeatherMap Current Weather API",
                            "latitude": lat,
                            "longitude": lon,
                            "temp_c": main.get("temp"),
                            "feels_like_c": main.get("feels_like"),
                            "humidity_pct": main.get("humidity"),
                            "pressure_hpa": main.get("pressure"),
                            "wind_speed_kmh": round(float(wind.get("speed", 0)) * 3.6, 1),
                            "wind_direction_deg": wind.get("deg"),
                            "precipitation_mm": (ow.get("rain") or {}).get("1h", 0.0),
                            "visibility_m": ow.get("visibility"),
                            "weather_condition": weather_desc,
                            "timezone": "UTC",
                        }
                        await set_cached_provider_data(cache_key, "openweathermap", payload, ttl_seconds=600, status="LIVE")
                        return {**payload, "status": "LIVE", "fetched_at": _now_iso()}
            except Exception as e:
                logger.warning(f"OpenWeatherMap fallback failed: {e}")

        stale = await get_cached_provider_data(cache_key, allow_stale=True)
        if stale:
            return {**stale["data"], "status": "STALE", "fetched_at": stale["fetched_at"]}

        return {
            "source": "Open-Meteo Forecast API",
            "status": "UNAVAILABLE",
            "fetched_at": _now_iso(),
            "error": "Unable to reach weather telemetry provider",
        }

    async def fetch_air_quality_data(self, lat: float, lon: float) -> Dict[str, Any]:
        cache_key = f"aqi:{lat:.3f}:{lon:.3f}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {**cached["data"], "status": cached["status"], "fetched_at": cached["fetched_at"]}

        # Optional OpenAQ v3 if API key is configured
        if settings.OPENAQ_API_KEY:
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(
                        f"https://api.openaq.org/v3/locations?coordinates={lat},{lon}&radius=25000&limit=3",
                        headers={"X-API-Key": settings.OPENAQ_API_KEY},
                    )
                    if resp.status_code == 200:
                        locs = resp.json().get("results", [])
                        if locs:
                            loc_id = locs[0]["id"]
                            latest_resp = await client.get(
                                f"https://api.openaq.org/v3/locations/{loc_id}/latest",
                                headers={"X-API-Key": settings.OPENAQ_API_KEY},
                            )
                            if latest_resp.status_code == 200:
                                measurements = latest_resp.json().get("results", [])
                                if measurements:
                                    payload = {
                                        "source": "OpenAQ v3 Ground Stations",
                                        "station_name": locs[0].get("name"),
                                        "measurements": measurements[:6],
                                    }
                                    await set_cached_provider_data(cache_key, "openaq-v3", payload, ttl_seconds=600, status="LIVE")
                                    return {**payload, "status": "LIVE", "fetched_at": _now_iso()}
            except Exception as e:
                logger.warning(f"OpenAQ v3 failed, falling back to Open-Meteo Air Quality: {e}")

        url = (
            "https://air-quality-api.open-meteo.com/v1/air-quality"
            f"?latitude={lat}&longitude={lon}"
            "&current=pm2_5,pm10,us_aqi,european_aqi,ozone,nitrogen_dioxide,uv_index"
        )
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(url)
                if resp.status_code == 200:
                    cur = resp.json().get("current", {})
                    us_aqi = cur.get("us_aqi")
                    category = "Unknown"
                    if isinstance(us_aqi, (int, float)):
                        if us_aqi <= 50:
                            category = "Good"
                        elif us_aqi <= 100:
                            category = "Moderate"
                        elif us_aqi <= 150:
                            category = "Unhealthy for Sensitive Groups"
                        elif us_aqi <= 200:
                            category = "Unhealthy"
                        else:
                            category = "Very Unhealthy"

                    payload = {
                        "source": "Open-Meteo Air Quality API",
                        "aqi": us_aqi,
                        "european_aqi": cur.get("european_aqi"),
                        "pm25": cur.get("pm2_5"),
                        "pm10": cur.get("pm10"),
                        "ozone": cur.get("ozone"),
                        "no2": cur.get("nitrogen_dioxide"),
                        "uv_index": cur.get("uv_index"),
                        "category": category,
                    }
                    await set_cached_provider_data(cache_key, "open-meteo-aqi", payload, ttl_seconds=600, status="LIVE")
                    return {**payload, "status": "LIVE", "fetched_at": _now_iso()}
                logger.warning(f"Open-Meteo AQI HTTP {resp.status_code}")
        except Exception as e:
            logger.warning(f"Open-Meteo AQI failed: {e}")

        stale = await get_cached_provider_data(cache_key, allow_stale=True)
        if stale:
            return {**stale["data"], "status": "STALE", "fetched_at": stale["fetched_at"]}

        return {
            "source": "Open-Meteo Air Quality API",
            "status": "UNAVAILABLE",
            "fetched_at": _now_iso(),
            "error": "Air quality telemetry provider unavailable",
        }

    async def fetch_earthquake_data(self, lat: Optional[float] = None, lon: Optional[float] = None) -> Dict[str, Any]:
        cache_key = "usgs:earthquakes:all_day"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        raw_quakes: Optional[List[Dict[str, Any]]] = None
        status = "LIVE"
        fetched_at = _now_iso()

        if cached:
            raw_quakes = cached["data"]
            status = cached["status"]
            fetched_at = cached["fetched_at"]
        else:
            url = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(url)
                    if resp.status_code == 200:
                        features = resp.json().get("features", [])
                        raw_quakes = []
                        for feat in features[:25]:
                            props = feat.get("properties", {})
                            coords = feat.get("geometry", {}).get("coordinates", [None, None, None])
                            raw_quakes.append({
                                "id": feat.get("id"),
                                "title": props.get("title"),
                                "mag": props.get("mag"),
                                "place": props.get("place"),
                                "time_ms": props.get("time"),
                                "time": datetime.fromtimestamp(props["time"] / 1000, tz=timezone.utc).isoformat()
                                if props.get("time")
                                else None,
                                "url": props.get("url"),
                                "longitude": coords[0],
                                "latitude": coords[1],
                                "depth_km": coords[2],
                            })
                        await set_cached_provider_data(cache_key, "usgs-earthquake", raw_quakes, ttl_seconds=180, status="LIVE")
            except Exception as e:
                logger.warning(f"USGS Earthquake fetch failed: {e}")

        if raw_quakes is None:
            stale = await get_cached_provider_data(cache_key, allow_stale=True)
            if stale:
                raw_quakes = stale["data"]
                status = "STALE"
                fetched_at = stale["fetched_at"]
            else:
                return {
                    "source": "USGS Earthquake Hazards Program",
                    "status": "UNAVAILABLE",
                    "fetched_at": _now_iso(),
                    "events": [],
                    "error": "USGS feed unavailable",
                }

        events = []
        for q in raw_quakes:
            item = dict(q)
            if lat is not None and lon is not None and q.get("latitude") is not None and q.get("longitude") is not None:
                item["distance_km"] = haversine_km(lat, lon, q["latitude"], q["longitude"])
            events.append(item)

        if lat is not None and lon is not None:
            events.sort(key=lambda x: x.get("distance_km", 999999))

        return {
            "source": "USGS Earthquake Hazards Program",
            "status": status,
            "fetched_at": fetched_at,
            "events": events[:10],
        }

    async def fetch_gdacs_alerts(self, lat: Optional[float] = None, lon: Optional[float] = None) -> Dict[str, Any]:
        cache_key = "gdacs:events:latest"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        events: Optional[List[Dict[str, Any]]] = None
        status = "LIVE"
        fetched_at = _now_iso()

        if cached:
            events = cached["data"]
            status = cached["status"]
            fetched_at = cached["fetched_at"]
        else:
            url = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ,FL,TC,VO,DR&limit=10"
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(url, headers={"Accept": "application/json"})
                    if resp.status_code == 200:
                        data = resp.json()
                        features = data.get("features", [])
                        events = []
                        for feat in features[:10]:
                            props = feat.get("properties", {})
                            coords = feat.get("geometry", {}).get("coordinates", [None, None])
                            events.append({
                                "event_id": props.get("eventid"),
                                "title": props.get("name") or props.get("htmldescription") or props.get("eventtype"),
                                "event_type": props.get("eventtype"),
                                "alert_level": props.get("alertlevel"),
                                "country": props.get("country"),
                                "from_date": props.get("fromdate"),
                                "longitude": coords[0] if isinstance(coords, list) and len(coords) >= 2 else None,
                                "latitude": coords[1] if isinstance(coords, list) and len(coords) >= 2 else None,
                                "url": props.get("url", {}).get("report") if isinstance(props.get("url"), dict) else props.get("url"),
                            })
                        await set_cached_provider_data(cache_key, "gdacs", events, ttl_seconds=900, status="LIVE")
            except Exception as e:
                logger.warning(f"GDACS fetch failed: {e}")

        if events is None:
            stale = await get_cached_provider_data(cache_key, allow_stale=True)
            if stale:
                events = stale["data"]
                status = "STALE"
                fetched_at = stale["fetched_at"]
            else:
                return {
                    "source": "GDACS Global Disaster Alert and Coordination System",
                    "status": "UNAVAILABLE",
                    "fetched_at": _now_iso(),
                    "events": [],
                    "error": "GDACS feed unavailable",
                }

        enriched = []
        for ev in events:
            item = dict(ev)
            if lat is not None and lon is not None and ev.get("latitude") and ev.get("longitude"):
                item["distance_km"] = haversine_km(lat, lon, ev["latitude"], ev["longitude"])
            enriched.append(item)

        return {
            "source": "GDACS Global Disaster Alert and Coordination System",
            "status": status,
            "fetched_at": fetched_at,
            "events": enriched[:8],
        }

    async def fetch_live_traffic_flow(self, lat: float, lon: float) -> Dict[str, Any]:
        if not settings.TOMTOM_API_KEY:
            return {
                "source": "TomTom Traffic Flow API",
                "status": "UNAVAILABLE",
                "fetched_at": _now_iso(),
                "reason": "TOMTOM_API_KEY not configured. Live traffic speed telemetry requires a TomTom or HERE API key; OSRM road network routing remains LIVE.",
            }
        cache_key = f"tomtom:flow:{lat:.3f}:{lon:.3f}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {**cached["data"], "status": cached["status"], "fetched_at": cached["fetched_at"]}

        url = f"https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point={lat},{lon}&key={settings.TOMTOM_API_KEY}"
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(url)
                if resp.status_code == 200:
                    flow = resp.json().get("flowSegmentData", {})
                    cur_spd = flow.get("currentSpeed")
                    free_spd = flow.get("freeFlowSpeed")
                    ratio = (cur_spd / free_spd) if (cur_spd and free_spd) else 1.0
                    congestion = "Low" if ratio >= 0.8 else ("Moderate" if ratio >= 0.5 else "High")
                    payload = {
                        "source": "TomTom Traffic Flow API",
                        "current_speed_kmh": cur_spd,
                        "free_flow_speed_kmh": free_spd,
                        "congestion_level": congestion,
                        "confidence": flow.get("confidence"),
                        "road_closure": flow.get("roadClosure", False),
                    }
                    await set_cached_provider_data(cache_key, "tomtom-traffic", payload, ttl_seconds=120, status="LIVE")
                    return {**payload, "status": "LIVE", "fetched_at": _now_iso()}
        except Exception as e:
            logger.warning(f"TomTom Traffic failed: {e}")

        return {
            "source": "TomTom Traffic Flow API",
            "status": "UNAVAILABLE",
            "fetched_at": _now_iso(),
            "error": "TomTom Traffic API request failed",
        }

    async def get_emergency_ops_summary(self) -> Dict[str, Any]:
        with SessionLocal() as db:
            res_counts = db.execute(
                select(EmergencyResource.resource_type, EmergencyResource.status, func.count(EmergencyResource.id))
                .group_by(EmergencyResource.resource_type, EmergencyResource.status)
            )
            by_type: Dict[str, Dict[str, int]] = {}
            for rtype, rstatus, cnt in res_counts.all():
                by_type.setdefault(rtype, {})[rstatus] = cnt

            inc_counts = db.execute(
                select(Incident.status, func.count(Incident.id)).group_by(Incident.status)
            )
            incidents_by_status = {st: cnt for st, cnt in inc_counts.all()}

        return {
            "source": "CityVerse Operations Database",
            "status": "LIVE",
            "fetched_at": _now_iso(),
            "resources": by_type,
            "incidents_by_status": incidents_by_status,
        }

    async def get_city_state(self, lat: Optional[float] = None, lon: Optional[float] = None) -> Dict[str, Any]:
        target_lat = lat if lat is not None else settings.CITY_LAT
        target_lon = lon if lon is not None else settings.CITY_LON

        if target_lat is None or target_lon is None:
            ops = await self.get_emergency_ops_summary()
            earthquakes, gdacs = await asyncio.gather(
                self.fetch_earthquake_data(),
                self.fetch_gdacs_alerts(),
            )
            return {
                "location_status": "LOCATION_REQUIRED",
                "message": "Provide client GPS coordinates or select a city to load local weather, air quality, and spatial telemetry.",
                "timestamp": _now_iso(),
                "earthquakes": earthquakes,
                "gdacs_alerts": gdacs,
                "emergency_services": ops,
            }

        weather, air_quality, earthquakes, gdacs, traffic, ops = await asyncio.gather(
            self.fetch_weather_data(target_lat, target_lon),
            self.fetch_air_quality_data(target_lat, target_lon),
            self.fetch_earthquake_data(target_lat, target_lon),
            self.fetch_gdacs_alerts(target_lat, target_lon),
            self.fetch_live_traffic_flow(target_lat, target_lon),
            self.get_emergency_ops_summary(),
        )

        return {
            "location_status": "ACTIVE",
            "coordinates": {"lat": target_lat, "lon": target_lon},
            "timestamp": _now_iso(),
            "weather": weather,
            "air_quality": air_quality,
            "earthquakes": earthquakes,
            "gdacs_alerts": gdacs,
            "traffic": traffic,
            "emergency_services": ops,
        }


live_data_service = LiveDataService()
