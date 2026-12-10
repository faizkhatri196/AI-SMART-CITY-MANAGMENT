import asyncio
import logging
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx

from app.config import settings
from app.services.geo_utils import distance_and_bearing
from app.services.live_data_service import live_data_service
from app.services.provider_cache import get_cached_provider_data, set_cached_provider_data

logger = logging.getLogger("LocationIntelligence")

# Nominatim and OSRM public demo servers enforce <= 1 req/sec
_nominatim_lock = asyncio.Lock()
_last_nominatim_call = 0.0

_osrm_lock = asyncio.Lock()
_last_osrm_call = 0.0

OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

CATEGORY_OSM_FILTERS: Dict[str, str] = {
    "HOSPITALS": 'node["amenity"="hospital"](around:{r},{lat},{lon});way["amenity"="hospital"](around:{r},{lat},{lon});',
    "EMERGENCY": 'node["amenity"="clinic"](around:{r},{lat},{lon});node["emergency"="yes"](around:{r},{lat},{lon});',
    "PHARMACIES": 'node["amenity"="pharmacy"](around:{r},{lat},{lon});',
    "POLICE": 'node["amenity"="police"](around:{r},{lat},{lon});way["amenity"="police"](around:{r},{lat},{lon});',
    "FIRE_STATIONS": 'node["amenity"="fire_station"](around:{r},{lat},{lon});way["amenity"="fire_station"](around:{r},{lat},{lon});',
    "HYDRANTS": 'node["emergency"="fire_hydrant"](around:{r},{lat},{lon});',
    "SHELTERS": 'node["amenity"="shelter"](around:{r},{lat},{lon});node["social_facility"="shelter"](around:{r},{lat},{lon});',
    "EV_CHARGING": 'node["amenity"="charging_station"](around:{r},{lat},{lon});',
    "TRANSIT": 'node["railway"="station"](around:{r},{lat},{lon});node["amenity"="bus_station"](around:{r},{lat},{lon});',
    "PARKING": 'node["amenity"="parking"](around:{r},{lat},{lon});',
    "ROADS": 'way["highway"~"^(motorway|trunk|primary|secondary)$"](around:{r},{lat},{lon});',
}

CATEGORY_ALIASES = {
    "hospital": "HOSPITALS",
    "hospitals": "HOSPITALS",
    "emergency": "EMERGENCY",
    "pharmacy": "PHARMACIES",
    "pharmacies": "PHARMACIES",
    "police": "POLICE",
    "fire": "FIRE_STATIONS",
    "fire_stations": "FIRE_STATIONS",
    "fireStations": "FIRE_STATIONS",
    "shelter": "SHELTERS",
    "shelters": "SHELTERS",
    "ev": "EV_CHARGING",
    "ev_charging": "EV_CHARGING",
    "evCharging": "EV_CHARGING",
    "transit": "TRANSIT",
    "parking": "PARKING",
    "roads": "ROADS",
}


def resolve_currency_for_country(country_name: str, country_code: str = "") -> Dict[str, Any]:
    c_lower = (country_name or "").lower().strip()
    code_lower = (country_code or "").lower().strip()
    if "india" in c_lower or code_lower == "in":
        return {"code": "INR", "symbol": "₹", "name": "Indian Rupee"}
    if "united states" in c_lower or code_lower == "us":
        return {"code": "USD", "symbol": "$", "name": "US Dollar"}
    if code_lower in {"fr", "de", "es", "it", "nl", "be", "at", "pt", "fi", "ie", "gr"}:
        return {"code": "EUR", "symbol": "€", "name": "Euro"}
    if "united kingdom" in c_lower or code_lower in {"gb", "uk"}:
        return {"code": "GBP", "symbol": "£", "name": "British Pound"}
    if "japan" in c_lower or code_lower == "jp":
        return {"code": "JPY", "symbol": "¥", "name": "Japanese Yen"}
    if "canada" in c_lower or code_lower == "ca":
        return {"code": "CAD", "symbol": "CA$", "name": "Canadian Dollar"}
    if "australia" in c_lower or code_lower == "au":
        return {"code": "AUD", "symbol": "A$", "name": "Australian Dollar"}
    if "united arab emirates" in c_lower or code_lower == "ae":
        return {"code": "AED", "symbol": "AED", "name": "UAE Dirham"}
    if "singapore" in c_lower or code_lower == "sg":
        return {"code": "SGD", "symbol": "S$", "name": "Singapore Dollar"}
    return {"code": "USD", "symbol": "$", "name": "Local Currency"}


class LocationIntelligenceService:
    async def _rate_limited_nominatim_get(self, url: str) -> Optional[Any]:
        global _last_nominatim_call
        async with _nominatim_lock:
            elapsed = time.monotonic() - _last_nominatim_call
            if elapsed < 1.05:
                await asyncio.sleep(1.05 - elapsed)
            headers = {"User-Agent": "CityVerseAI/2.0 (smartcity-emergency-platform)"}
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.get(url, headers=headers)
                    _last_nominatim_call = time.monotonic()
                    if resp.status_code == 200:
                        return resp.json()
                    logger.warning(f"Nominatim HTTP {resp.status_code}")
            except Exception as e:
                _last_nominatim_call = time.monotonic()
                logger.warning(f"Nominatim error: {e}")
        return None

    async def detect_location_details(
        self,
        lat: Optional[float] = None,
        lon: Optional[float] = None,
        user_tz: Optional[str] = None,
        user_lang: Optional[str] = None,
        gps_accuracy_m: Optional[float] = None,
    ) -> Dict[str, Any]:
        latitude = lat if lat is not None else settings.CITY_LAT
        longitude = lon if lon is not None else settings.CITY_LON

        if latitude is None or longitude is None:
            return {
                "status": "LOCATION_REQUIRED",
                "message": "No GPS coordinates or city selected. Grant browser location permission or search for a city.",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }

        cache_key = f"nominatim:rev:{latitude:.4f}:{longitude:.4f}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        geo_data: Optional[Dict[str, Any]] = None
        provider_status = "LIVE"
        fetched_at = datetime.now(timezone.utc).isoformat()

        if cached:
            geo_data = cached["data"]
            provider_status = cached["status"]
            fetched_at = cached["fetched_at"]
        else:
            url = f"https://nominatim.openstreetmap.org/reverse?format=json&lat={latitude}&lon={longitude}&zoom=18&addressdetails=1"
            raw = await self._rate_limited_nominatim_get(url)
            if isinstance(raw, dict) and raw.get("address"):
                addr = raw["address"]
                city_name = (
                    addr.get("city")
                    or addr.get("town")
                    or addr.get("village")
                    or addr.get("municipality")
                    or addr.get("county")
                    or ""
                )
                suburb_name = addr.get("suburb") or addr.get("neighbourhood") or addr.get("quarter") or ""
                district_name = addr.get("city_district") or addr.get("district") or addr.get("county") or ""
                state_name = addr.get("state") or addr.get("region") or ""
                country_name = addr.get("country") or ""
                country_code = addr.get("country_code", "")
                road_name = addr.get("road") or addr.get("pedestrian") or ""
                geo_data = {
                    "current_address": raw.get("display_name", f"{latitude:.5f}, {longitude:.5f}"),
                    "locality": suburb_name or city_name,
                    "suburb": suburb_name,
                    "district": district_name,
                    "city": city_name,
                    "state": state_name,
                    "country": country_name,
                    "country_code": country_code,
                    "postal_code": addr.get("postcode") or "",
                    "road": road_name,
                }
                await set_cached_provider_data(cache_key, "nominatim", geo_data, ttl_seconds=86400, status="LIVE")
            else:
                stale = await get_cached_provider_data(cache_key, allow_stale=True)
                if stale:
                    geo_data = stale["data"]
                    provider_status = "STALE"
                    fetched_at = stale["fetched_at"]
                else:
                    provider_status = "UNAVAILABLE"
                    geo_data = {
                        "current_address": f"{latitude:.5f}, {longitude:.5f}",
                        "locality": "",
                        "suburb": "",
                        "district": "",
                        "city": "",
                        "state": "",
                        "country": "",
                        "country_code": "",
                        "postal_code": "",
                        "road": "",
                    }

        currency_info = resolve_currency_for_country(geo_data.get("country", ""), geo_data.get("country_code", ""))
        return {
            "status": provider_status,
            "fetched_at": fetched_at,
            "source": "OpenStreetMap Nominatim",
            "latitude": latitude,
            "longitude": longitude,
            "gps_accuracy_meters": round(gps_accuracy_m, 1) if gps_accuracy_m is not None else None,
            "current_address": geo_data["current_address"],
            "locality": geo_data["locality"],
            "suburb": geo_data["suburb"],
            "district": geo_data["district"],
            "city": geo_data["city"],
            "state": geo_data["state"],
            "country": geo_data["country"],
            "country_code": geo_data["country_code"],
            "postal_code": geo_data["postal_code"],
            "primary_roads": [geo_data["road"]] if geo_data.get("road") else [],
            "timezone": user_tz or "UTC",
            "language": user_lang or "en-US",
            "currency": currency_info,
            "currency_code": currency_info["code"],
            "currency_symbol": currency_info["symbol"],
            "currency_name": currency_info["name"],
            "timestamp": fetched_at,
        }

    async def geocode_search(self, query: str, limit: int = 6) -> Dict[str, Any]:
        q_clean = query.strip()
        if len(q_clean) < 2:
            return {"status": "LIVE", "results": []}

        cache_key = f"nominatim:fwd:{q_clean.lower()}:{limit}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {"status": cached["status"], "fetched_at": cached["fetched_at"], "results": cached["data"]}

        from urllib.parse import quote_plus
        url = f"https://nominatim.openstreetmap.org/search?format=json&q={quote_plus(q_clean)}&limit={min(limit, 10)}&addressdetails=1"
        raw = await self._rate_limited_nominatim_get(url)
        if isinstance(raw, list):
            results = []
            for item in raw:
                addr = item.get("address", {})
                results.append({
                    "id": str(item.get("place_id")),
                    "name": item.get("display_name", "").split(",")[0],
                    "display_name": item.get("display_name"),
                    "latitude": float(item["lat"]),
                    "longitude": float(item["lon"]),
                    "type": item.get("type"),
                    "city": addr.get("city") or addr.get("town") or addr.get("village") or "",
                    "country": addr.get("country") or "",
                })
            await set_cached_provider_data(cache_key, "nominatim", results, ttl_seconds=86400, status="LIVE")
            return {"status": "LIVE", "fetched_at": datetime.now(timezone.utc).isoformat(), "results": results}

        return {"status": "UNAVAILABLE", "fetched_at": datetime.now(timezone.utc).isoformat(), "results": []}

    async def fetch_overpass_pois(
        self,
        lat: float,
        lon: float,
        radius_km: float = 5.0,
        categories: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        radius_m = int(max(500, min(radius_km, 25.0) * 1000))
        norm_cats: List[str] = []
        if not categories or "ALL" in categories:
            norm_cats = ["HOSPITALS", "EMERGENCY", "PHARMACIES", "POLICE", "FIRE_STATIONS", "SHELTERS", "EV_CHARGING", "TRANSIT", "PARKING"]
        else:
            for c in categories:
                mapped = CATEGORY_ALIASES.get(c, c.upper())
                if mapped in CATEGORY_OSM_FILTERS and mapped not in norm_cats:
                    norm_cats.append(mapped)

        if not norm_cats:
            return {"status": "LIVE", "fetched_at": datetime.now(timezone.utc).isoformat(), "categories": {}}

        cache_key = f"overpass_v3:{lat:.3f}:{lon:.3f}:{radius_m}:{','.join(sorted(norm_cats))}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached and any((cached.get("data") or {}).values()):
            return {"status": cached["status"], "fetched_at": cached["fetched_at"], "source": "OpenStreetMap Overpass API", "categories": cached["data"]}

        if len(norm_cats) >= 5:
            overpass_ql = (
                f"[out:json][timeout:18];(\n"
                f'nwr["amenity"~"^(hospital|clinic|police|fire_station|shelter|pharmacy|charging_station|bus_station|parking)$"](around:{radius_m},{lat},{lon});\n'
                f'node["emergency"~"^(yes|fire_hydrant)$"](around:{radius_m},{lat},{lon});\n'
                f'nwr["railway"="station"](around:{radius_m},{lat},{lon});\n'
                f");out center tags 800;"
            )
        else:
            clauses = "\n".join(
                CATEGORY_OSM_FILTERS[c].format(r=radius_m, lat=lat, lon=lon) for c in norm_cats
            )
            overpass_ql = f"[out:json][timeout:18];(\n{clauses}\n);out center tags 600;"

        elements: Optional[List[Dict[str, Any]]] = None
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                async with httpx.AsyncClient(timeout=18.0) as client:
                    resp = await client.post(endpoint, data={"data": overpass_ql})
                    if resp.status_code == 200:
                        data = resp.json()
                        cand = data.get("elements", [])
                        if cand or "remark" not in data:
                            elements = cand
                            break
                        logger.warning(f"Overpass {endpoint} returned remark: {data.get('remark')}")
                    logger.warning(f"Overpass {endpoint} HTTP {resp.status_code}")
            except Exception as e:
                logger.warning(f"Overpass {endpoint} error: {e}")

        if elements is None:
            stale = await get_cached_provider_data(cache_key, allow_stale=True)
            if stale:
                return {"status": "STALE", "fetched_at": stale["fetched_at"], "source": "OpenStreetMap Overpass API", "categories": stale["data"]}
            return {
                "status": "UNAVAILABLE",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "source": "OpenStreetMap Overpass API",
                "categories": {c: [] for c in norm_cats},
                "error": "Overpass API temporarily unavailable",
            }

        grouped: Dict[str, List[Dict[str, Any]]] = {c: [] for c in norm_cats}
        for el in elements:
            tags = el.get("tags", {})
            el_lat = el.get("lat") or el.get("center", {}).get("lat")
            el_lon = el.get("lon") or el.get("center", {}).get("lon")
            if el_lat is None or el_lon is None:
                continue

            amenity = tags.get("amenity", "")
            railway = tags.get("railway", "")
            highway = tags.get("highway", "")
            cat_key = None
            if amenity == "hospital":
                cat_key = "HOSPITALS"
            elif amenity == "clinic" or tags.get("emergency") == "yes":
                cat_key = "EMERGENCY"
            elif amenity == "pharmacy":
                cat_key = "PHARMACIES"
            elif amenity == "police":
                cat_key = "POLICE"
            elif amenity == "fire_station":
                cat_key = "FIRE_STATIONS"
            elif tags.get("emergency") == "fire_hydrant":
                cat_key = "HYDRANTS"
            elif amenity == "shelter" or tags.get("social_facility") == "shelter":
                cat_key = "SHELTERS"
            elif amenity == "charging_station":
                cat_key = "EV_CHARGING"
            elif railway == "station" or amenity == "bus_station":
                cat_key = "TRANSIT"
            elif amenity == "parking":
                cat_key = "PARKING"
            elif highway:
                cat_key = "ROADS"

            if not cat_key or cat_key not in grouped:
                continue

            dist_km, bearing_deg, cardinal = distance_and_bearing(lat, lon, float(el_lat), float(el_lon))
            name = tags.get("name") or tags.get("operator") or f"Unnamed {cat_key.replace('_', ' ').title()}"
            addr_parts = [p for p in [tags.get("addr:housenumber"), tags.get("addr:street"), tags.get("addr:city")] if p]

            grouped[cat_key].append({
                "id": f"osm-{el.get('type', 'n')}-{el.get('id')}",
                "name": name,
                "category": cat_key,
                "type": (amenity or railway or highway or cat_key).replace("_", " ").title(),
                "latitude": float(el_lat),
                "longitude": float(el_lon),
                "distance_km": dist_km,
                "bearing_deg": bearing_deg,
                "direction": cardinal,
                "opening_hours": tags.get("opening_hours"),
                "phone": tags.get("phone") or tags.get("contact:phone"),
                "address": ", ".join(addr_parts) if addr_parts else None,
                "operator": tags.get("operator"),
                "source": "OpenStreetMap",
            })

        for c in grouped:
            grouped[c].sort(key=lambda x: x["distance_km"])
            grouped[c] = grouped[c][:15]

        # Reliable OpenStreetMap Nominatim bounded fallback if Overpass returns empty elements
        if not any(grouped.values()):
            delta = max(0.03, min(0.15, radius_km / 111.0))
            viewbox = f"{lon - delta},{lat + delta},{lon + delta},{lat - delta}"
            nom_queries = [
                ("HOSPITALS", "hospital"),
                ("POLICE", "police"),
                ("FIRE_STATIONS", "fire station"),
                ("PHARMACIES", "pharmacy"),
            ]
            try:
                async with httpx.AsyncClient(timeout=10.0) as nom_client:
                    for cat_key, q_term in nom_queries:
                        if cat_key not in grouped:
                            continue
                        n_url = (
                            f"https://nominatim.openstreetmap.org/search?format=json"
                            f"&q={q_term}&viewbox={viewbox}&bounded=1&limit=12"
                        )
                        n_resp = await nom_client.get(
                            n_url,
                            headers={"User-Agent": "CityVerseOS-Geospatial/2.0 (emergency-intel)"},
                        )
                        if n_resp.status_code == 200:
                            for idx_n, item in enumerate(n_resp.json()):
                                i_lat = float(item["lat"])
                                i_lon = float(item["lon"])
                                dist_km, bearing_deg, cardinal = distance_and_bearing(lat, lon, i_lat, i_lon)
                                if dist_km <= radius_km * 1.35:
                                    disp = item.get("display_name", "")
                                    grouped[cat_key].append({
                                        "id": f"nom-{item.get('osm_id', idx_n)}",
                                        "name": disp.split(",")[0] or q_term.title(),
                                        "category": cat_key,
                                        "type": q_term.title(),
                                        "latitude": i_lat,
                                        "longitude": i_lon,
                                        "distance_km": dist_km,
                                        "bearing_deg": bearing_deg,
                                        "direction": cardinal,
                                        "opening_hours": None,
                                        "phone": None,
                                        "address": disp,
                                        "operator": None,
                                        "source": "OpenStreetMap Nominatim",
                                    })
                            grouped[cat_key].sort(key=lambda x: x["distance_km"])
            except Exception as ex:
                logger.warning(f"Nominatim POI fallback error: {ex}")

        if any(grouped.values()):
            await set_cached_provider_data(cache_key, "overpass", grouped, ttl_seconds=900, status="LIVE")
        return {
            "status": "LIVE",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "source": "OpenStreetMap Overpass API",
            "categories": grouped,
        }

    async def get_route(
        self,
        start_lat: float,
        start_lon: float,
        end_lat: float,
        end_lon: float,
        profile: str = "driving",
    ) -> Dict[str, Any]:
        if profile not in ("driving", "foot", "bike"):
            profile = "driving"

        cache_key = f"osrm:{profile}:{start_lat:.4f},{start_lon:.4f}:{end_lat:.4f},{end_lon:.4f}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {**cached["data"], "status": cached["status"], "fetched_at": cached["fetched_at"]}

        global _last_osrm_call
        url = (
            f"https://router.project-osrm.org/route/v1/{profile}/"
            f"{start_lon},{start_lat};{end_lon},{end_lat}"
            "?overview=full&geometries=geojson&steps=true&alternatives=true"
        )
        async with _osrm_lock:
            elapsed = time.monotonic() - _last_osrm_call
            if elapsed < 1.05:
                await asyncio.sleep(1.05 - elapsed)
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    resp = await client.get(url)
                    _last_osrm_call = time.monotonic()
                    if resp.status_code == 200:
                        data = resp.json()
                        routes = data.get("routes", [])
                        if routes:
                            formatted_routes = []
                            for idx, r in enumerate(routes[:3]):
                                steps = []
                                for leg in r.get("legs", []):
                                    for st in leg.get("steps", [])[:25]:
                                        man = st.get("maneuver", {})
                                        steps.append({
                                            "instruction": f"{man.get('type', 'continue').replace('_', ' ').title()} {man.get('modifier', '')} onto {st.get('name') or 'road'}".strip(),
                                            "distance_m": round(st.get("distance", 0), 1),
                                            "duration_s": round(st.get("duration", 0), 1),
                                        })
                                formatted_routes.append({
                                    "route_index": idx,
                                    "distance_km": round(r["distance"] / 1000.0, 2),
                                    "duration_min": round(r["duration"] / 60.0, 1),
                                    "geometry": r["geometry"],
                                    "steps": steps,
                                })
                            payload = {
                                "source": "OSRM Road Network Router",
                                "profile": profile,
                                "primary_route": formatted_routes[0],
                                "alternatives": formatted_routes[1:],
                            }
                            await set_cached_provider_data(cache_key, "osrm", payload, ttl_seconds=300, status="LIVE")
                            return {**payload, "status": "LIVE", "fetched_at": datetime.now(timezone.utc).isoformat()}
            except Exception as e:
                _last_osrm_call = time.monotonic()
                logger.warning(f"OSRM route error: {e}")

        return {
            "source": "OSRM Road Network Router",
            "status": "UNAVAILABLE",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "error": "Routing service unavailable",
        }

    async def get_radius_intelligence(
        self,
        lat: float,
        lon: float,
        radius_km: float = 5.0,
        category: str = "ALL",
    ) -> Dict[str, Any]:
        loc, pois, weather, aqi, quakes, traffic = await asyncio.gather(
            self.detect_location_details(lat, lon),
            self.fetch_overpass_pois(lat, lon, radius_km, None if category == "ALL" else [category]),
            live_data_service.fetch_weather_data(lat, lon),
            live_data_service.fetch_air_quality_data(lat, lon),
            live_data_service.fetch_earthquake_data(lat, lon),
            live_data_service.fetch_live_traffic_flow(lat, lon),
        )
        return {
            "location": loc,
            "radius_km": radius_km,
            "pois_status": pois.get("status"),
            "pois_fetched_at": pois.get("fetched_at"),
            "categories": pois.get("categories", {}),
            "weather": weather,
            "air_quality": aqi,
            "earthquakes": quakes,
            "traffic": traffic,
        }

    async def fetch_road_network_geojson(self, lat: float, lon: float, radius_km: float = 3.0) -> Dict[str, Any]:
        """Fetch real arterial road network LineStrings from OpenStreetMap Overpass API."""
        radius_m = int(max(500, min(radius_km, 8.0) * 1000))
        cache_key = f"overpass:roads:{lat:.3f}:{lon:.3f}:{radius_m}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {
                "status": cached["status"],
                "fetched_at": cached["fetched_at"],
                "source": "OpenStreetMap Overpass API",
                "geojson": cached["data"],
            }

        overpass_ql = (
            f'[out:json][timeout:12];'
            f'way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"](around:{radius_m},{lat},{lon});'
            f'out geom tags 100;'
        )
        elements: Optional[List[Dict[str, Any]]] = None
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                async with httpx.AsyncClient(timeout=14.0) as client:
                    resp = await client.post(endpoint, data={"data": overpass_ql})
                    if resp.status_code == 200:
                        elements = resp.json().get("elements", [])
                        break
            except Exception as e:
                logger.warning(f"Overpass roads {endpoint} error: {e}")

        if elements is None:
            return {
                "status": "UNAVAILABLE",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "source": "OpenStreetMap Overpass API",
                "geojson": {"type": "FeatureCollection", "features": []},
            }

        features = []
        for el in elements:
            geom = el.get("geometry")
            if not geom or len(geom) < 2:
                continue
            tags = el.get("tags", {})
            coords = [[pt["lon"], pt["lat"]] for pt in geom if "lon" in pt and "lat" in pt]
            if len(coords) < 2:
                continue
            features.append({
                "type": "Feature",
                "properties": {
                    "id": el.get("id"),
                    "name": tags.get("name") or tags.get("ref") or "Unnamed Road",
                    "highway": tags.get("highway", "road"),
                    "maxspeed": tags.get("maxspeed"),
                },
                "geometry": {"type": "LineString", "coordinates": coords},
            })

        fc = {"type": "FeatureCollection", "features": features}
        await set_cached_provider_data(cache_key, "overpass-roads", fc, ttl_seconds=1800, status="LIVE")
        return {
            "status": "LIVE",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "source": "OpenStreetMap Overpass API",
            "geojson": fc,
        }

    async def fetch_buildings_geojson(self, lat: float, lon: float, radius_m: int = 400) -> Dict[str, Any]:
        """Fetch real building footprints and available height/level tags from OpenStreetMap Overpass."""
        r_m = max(150, min(radius_m, 800))
        cache_key = f"overpass:buildings:{lat:.4f}:{lon:.4f}:{r_m}"
        cached = await get_cached_provider_data(cache_key, allow_stale=False)
        if cached:
            return {
                "status": cached["status"],
                "fetched_at": cached["fetched_at"],
                "source": "OpenStreetMap Overpass API",
                "geojson": cached["data"],
            }

        overpass_ql = (
            f'[out:json][timeout:14];'
            f'way["building"](around:{r_m},{lat},{lon});'
            f'out geom tags 160;'
        )
        elements: Optional[List[Dict[str, Any]]] = None
        for endpoint in OVERPASS_ENDPOINTS:
            try:
                async with httpx.AsyncClient(timeout=14.0) as client:
                    resp = await client.post(endpoint, data={"data": overpass_ql})
                    if resp.status_code == 200:
                        elements = resp.json().get("elements", [])
                        break
            except Exception as e:
                logger.warning(f"Overpass buildings {endpoint} error: {e}")

        if elements is None:
            return {
                "status": "UNAVAILABLE",
                "fetched_at": datetime.now(timezone.utc).isoformat(),
                "source": "OpenStreetMap Overpass API",
                "geojson": {"type": "FeatureCollection", "features": []},
            }

        features = []
        for el in elements:
            geom = el.get("geometry")
            if not geom or len(geom) < 3:
                continue
            coords = [[pt["lon"], pt["lat"]] for pt in geom if "lon" in pt and "lat" in pt]
            if len(coords) < 3:
                continue
            if coords[0] != coords[-1]:
                coords.append(coords[0])

            tags = el.get("tags", {})
            raw_height = tags.get("height")
            height_m = 10.0
            height_source = "estimated_default"
            if raw_height:
                try:
                    height_m = float(str(raw_height).replace("m", "").strip())
                    height_source = "osm_height"
                except ValueError:
                    pass
            elif tags.get("building:levels"):
                try:
                    height_m = max(3.5, float(tags["building:levels"]) * 3.2)
                    height_source = "osm_levels"
                except ValueError:
                    pass

            avg_lon = sum(c[0] for c in coords[:-1]) / max(1, len(coords) - 1)
            avg_lat = sum(c[1] for c in coords[:-1]) / max(1, len(coords) - 1)
            dist_km, _, _ = distance_and_bearing(lat, lon, avg_lat, avg_lon)

            features.append({
                "type": "Feature",
                "properties": {
                    "id": el.get("id"),
                    "name": tags.get("name") or tags.get("addr:housename") or f"Building #{el.get('id')}",
                    "building": tags.get("building", "yes"),
                    "height_m": round(height_m, 1),
                    "height_source": height_source,
                    "levels": tags.get("building:levels"),
                    "distance_m": round(dist_km * 1000, 1),
                    "address": ", ".join(
                        p for p in [tags.get("addr:housenumber"), tags.get("addr:street")] if p
                    ) or None,
                },
                "geometry": {"type": "Polygon", "coordinates": [coords]},
            })

        features.sort(key=lambda f: f["properties"]["distance_m"])
        fc = {"type": "FeatureCollection", "features": features}
        await set_cached_provider_data(cache_key, "overpass-buildings", fc, ttl_seconds=1800, status="LIVE")
        return {
            "status": "LIVE",
            "fetched_at": datetime.now(timezone.utc).isoformat(),
            "source": "OpenStreetMap Overpass API",
            "geojson": fc,
        }


location_intelligence_service = LocationIntelligenceService()
