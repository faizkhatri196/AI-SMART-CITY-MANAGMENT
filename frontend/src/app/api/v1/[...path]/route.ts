import { createHmac, randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIGNING_SECRET = process.env.JWT_SECRET_KEY || "cityverse-vercel-serverless-secret-2026";
const TOMTOM_KEY = process.env.TOMTOM_API_KEY || "";

interface AccountRec {
  id: string;
  email: string;
  full_name: string;
  password: string;
  role: string;
  department: string;
  is_active: boolean;
}

const ACCOUNTS: AccountRec[] = [
  { id: "u-cit", email: "citizen@cityverse.local", full_name: "Verified Citizen Demo", password: "Citizen@CityVerse2026!", role: "CITIZEN", department: "Public", is_active: true },
  { id: "u-fir", email: "fire@cityverse.local", full_name: "Fire & Rescue Lead", password: "Fire@CityVerse2026!", role: "FIRE_DEPARTMENT", department: "Fire Department", is_active: true },
  { id: "u-pol", email: "police@cityverse.local", full_name: "Police Precinct Captain", password: "Police@CityVerse2026!", role: "POLICE", department: "Police Department", is_active: true },
  { id: "u-hsp", email: "hospital@cityverse.local", full_name: "Hospital Emergency Desk", password: "Hospital@CityVerse2026!", role: "HOSPITAL", department: "Hospital Network", is_active: true },
  { id: "u-ems", email: "ems@cityverse.local", full_name: "EMS Dispatch Unit", password: "Ems@CityVerse2026!", role: "AMBULANCE_EMS", department: "Ambulance & EMS", is_active: true },
  { id: "u-ops", email: "operator@cityverse.local", full_name: "Emergency Operations Lead", password: "Operator@CityVerse2026!", role: "CITY_OPERATOR", department: "City Operations", is_active: true },
  { id: "u-adm", email: "admin@cityverse.local", full_name: "CityVerse Super Admin", password: "Admin@CityVerse2026!", role: "ADMIN", department: "Governance", is_active: true },
];

const REGISTERED_USERS = new Map<string, AccountRec>();
const INCIDENTS: any[] = [];
const RESOURCES: any[] = [
  { id: "res-fire-01", callsign: "ENG-101", resource_type: "FIRE_ENGINE", department: "Fire Department", unit_name: "Engine 101", status: "AVAILABLE" },
  { id: "res-pol-01", callsign: "PTR-204", resource_type: "POLICE_PATROL", department: "Police Department", unit_name: "Patrol 204", status: "AVAILABLE" },
  { id: "res-ems-01", callsign: "AMB-301", resource_type: "AMBULANCE", department: "Ambulance & EMS", unit_name: "Medic 301", status: "AVAILABLE" },
];

const WMO_CODES: Record<number, string> = {
  0: "Clear Sky",
  1: "Mainly Clear",
  2: "Partly Cloudy",
  3: "Overcast",
  45: "Fog",
  51: "Light Drizzle",
  61: "Slight Rain",
  63: "Moderate Rain",
  65: "Heavy Rain",
  80: "Rain Showers",
  95: "Thunderstorm",
};

async function buildFastEnvironment(lat: number | null, lon: number | null, nowIso: string) {
  const quakeRaw = await safeJsonFetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson");
  const quakes = (quakeRaw?.features || []).slice(0, 6).map((f: any) => ({
    id: f.id,
    title: f.properties?.title || "Earthquake",
    mag: f.properties?.mag,
    latitude: f.geometry?.coordinates?.[1],
    longitude: f.geometry?.coordinates?.[0],
    distance_km:
      lat !== null && lon !== null && f.geometry?.coordinates
        ? haversineKm(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0])
        : undefined,
  }));

  if (lat === null || lon === null) {
    return {
      earthquakes: { status: quakeRaw ? "LIVE" : "UNAVAILABLE", fetched_at: nowIso, events: quakes },
    };
  }

  const [weatherRaw, aqiRaw, traffic] = await Promise.all([
    safeJsonFetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code`),
    safeJsonFetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5,us_aqi`),
    buildLiveTraffic(lat, lon, nowIso),
  ]);
  const wCur = weatherRaw?.current;
  const aCur = aqiRaw?.current;
  return {
    weather: wCur
      ? {
          status: "LIVE",
          fetched_at: nowIso,
          temp_c: wCur.temperature_2m,
          wind_speed_kmh: wCur.wind_speed_10m,
          weather_condition: WMO_CODES[Number(wCur.weather_code)] || `WMO ${wCur.weather_code}`,
        }
      : { status: "UNAVAILABLE", fetched_at: nowIso },
    air_quality: aCur
      ? {
          status: "LIVE",
          fetched_at: nowIso,
          aqi: aCur.us_aqi,
          pm25: aCur.pm2_5,
          category: aCur.us_aqi > 150 ? "Unhealthy" : aCur.us_aqi > 50 ? "Moderate" : "Good",
        }
      : { status: "UNAVAILABLE", fetched_at: nowIso },
    earthquakes: { status: quakeRaw ? "LIVE" : "UNAVAILABLE", fetched_at: nowIso, events: quakes },
    traffic,
  };
}

function b64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function signToken(payload: Record<string, any>, ttlSec: number): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec }));
  const sig = createHmac("sha256", SIGNING_SECRET).update(`${header}.${body}`).digest("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${header}.${body}.${sig}`;
}

function verifyToken(token: string | null): Record<string, any> | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const expected = createHmac("sha256", SIGNING_SECRET).update(`${parts[0]}.${parts[1]}`).digest("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
  if (parts[2] !== expected) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64").toString("utf8"));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

function getBearerUser(req: NextRequest) {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const p = verifyToken(auth.slice(7));
  if (!p) return null;
  return { id: p.sub, email: p.email, full_name: p.name, role: p.role, department: p.department || "Public", is_active: true };
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371.0088;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1000) / 1000;
}

async function safeJsonFetch(url: string, init?: RequestInit, timeoutMs = 9000): Promise<any | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function handleRequest(req: NextRequest, pathParts: string[]) {
  const route = "/" + pathParts.join("/");
  const sp = req.nextUrl.searchParams;
  const nowIso = new Date().toISOString();

  // AUTH ROUTES
  if (route === "/auth/login" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const found = ACCOUNTS.find((a) => a.email === email) || REGISTERED_USERS.get(email);
    if (!found || found.password !== password) {
      return NextResponse.json({ detail: "Invalid email or password" }, { status: 401 });
    }
    const userObj = { id: found.id, email: found.email, full_name: found.full_name, role: found.role, department: found.department, is_active: true };
    return NextResponse.json({
      access_token: signToken({ sub: found.id, email: found.email, role: found.role, name: found.full_name, type: "access" }, 1800),
      refresh_token: signToken({ sub: found.id, email: found.email, role: found.role, name: found.full_name, type: "refresh" }, 604800),
      user: userObj,
    });
  }

  if (route === "/auth/register" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    const full_name = String(body.full_name || "Citizen User").trim();
    const password = String(body.password || "");
    if (!email || password.length < 8) {
      return NextResponse.json({ detail: "Valid email and 8+ character password required" }, { status: 400 });
    }
    if (ACCOUNTS.some((a) => a.email === email) || REGISTERED_USERS.has(email)) {
      return NextResponse.json({ detail: "Account already exists" }, { status: 409 });
    }
    const acc: AccountRec = { id: randomUUID(), email, full_name, password, role: "CITIZEN", department: "Public", is_active: true };
    REGISTERED_USERS.set(email, acc);
    const userObj = { id: acc.id, email: acc.email, full_name: acc.full_name, role: "CITIZEN", department: "Public", is_active: true };
    return NextResponse.json({
      access_token: signToken({ sub: acc.id, email: acc.email, role: "CITIZEN", name: acc.full_name, type: "access" }, 1800),
      refresh_token: signToken({ sub: acc.id, email: acc.email, role: "CITIZEN", name: acc.full_name, type: "refresh" }, 604800),
      user: userObj,
    }, { status: 201 });
  }

  if (route === "/auth/refresh" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    const decoded = verifyToken(body.refresh_token || null);
    if (!decoded || decoded.type !== "refresh") {
      return NextResponse.json({ detail: "Invalid refresh token" }, { status: 401 });
    }
    const userObj = { id: decoded.sub, email: decoded.email, full_name: decoded.name, role: decoded.role, department: "Public", is_active: true };
    return NextResponse.json({
      access_token: signToken({ sub: decoded.sub, email: decoded.email, role: decoded.role, name: decoded.name, type: "access" }, 1800),
      refresh_token: signToken({ sub: decoded.sub, email: decoded.email, role: decoded.role, name: decoded.name, type: "refresh" }, 604800),
      user: userObj,
    });
  }

  if (route === "/auth/me") {
    const u = getBearerUser(req);
    if (!u) return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
    return NextResponse.json(u);
  }

  if (route === "/auth/logout") {
    return NextResponse.json({ status: "LOGGED_OUT" });
  }

  // LOCATION & GEOCODING
  if (route === "/location/detect") {
    const lat = sp.get("lat") ? parseFloat(sp.get("lat")!) : null;
    const lon = sp.get("lon") ? parseFloat(sp.get("lon")!) : null;
    const acc = sp.get("gps_accuracy_m") ? parseFloat(sp.get("gps_accuracy_m")!) : null;
    if (lat === null || lon === null) {
      return NextResponse.json({ status: "LOCATION_REQUIRED", message: "Client GPS or manual location required." });
    }
    const nom = await safeJsonFetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&addressdetails=1`,
      { headers: { "User-Agent": "CityVerseOS-Vercel/2.0" } }
    );
    const addr = nom?.address || {};
    const city = addr.city || addr.town || addr.village || addr.state_district || "Detected Location";
    return NextResponse.json({
      status: "DETECTED",
      latitude: lat,
      longitude: lon,
      gps_accuracy_m: acc,
      city,
      locality: addr.suburb || addr.neighbourhood || city,
      country: addr.country || "",
      current_address: nom?.display_name || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
      source: "OpenStreetMap Nominatim",
      fetched_at: nowIso,
    });
  }

  if (route === "/location/search") {
    const q = sp.get("q") || "";
    if (!q.trim()) return NextResponse.json({ status: "LIVE", results: [] });
    const raw = await safeJsonFetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&addressdetails=1&limit=8`,
      { headers: { "User-Agent": "CityVerseOS-Vercel/2.0" } }
    );
    const results = (Array.isArray(raw) ? raw : []).map((it: any) => ({
      id: String(it.place_id),
      name: String(it.display_name || "").split(",")[0],
      display_name: it.display_name,
      latitude: parseFloat(it.lat),
      longitude: parseFloat(it.lon),
      city: it.address?.city || it.address?.town || "",
      country: it.address?.country || "",
    }));
    return NextResponse.json({ status: results.length ? "LIVE" : "UNAVAILABLE", fetched_at: nowIso, results });
  }

  if (route === "/location/radius-intel") {
    const lat = parseFloat(sp.get("lat") || "0");
    const lon = parseFloat(sp.get("lon") || "0");
    const radiusKm = Math.min(25, Math.max(0.5, parseFloat(sp.get("radius_km") || "5")));
    const delta = Math.max(0.03, Math.min(0.15, radiusKm / 111));
    const viewbox = `${lon - delta},${lat + delta},${lon + delta},${lat - delta}`;

    const [weatherRaw, aqiRaw, quakeRaw, hospNom, polNom, fireNom] = await Promise.all([
      safeJsonFetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code`),
      safeJsonFetch(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&current=pm2_5,us_aqi`),
      safeJsonFetch("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"),
      safeJsonFetch(`https://nominatim.openstreetmap.org/search?format=json&q=hospital&viewbox=${viewbox}&bounded=1&limit=10`, { headers: { "User-Agent": "CityVerseOS-Vercel/2.0" } }),
      safeJsonFetch(`https://nominatim.openstreetmap.org/search?format=json&q=police&viewbox=${viewbox}&bounded=1&limit=10`, { headers: { "User-Agent": "CityVerseOS-Vercel/2.0" } }),
      safeJsonFetch(`https://nominatim.openstreetmap.org/search?format=json&q=fire+station&viewbox=${viewbox}&bounded=1&limit=6`, { headers: { "User-Agent": "CityVerseOS-Vercel/2.0" } }),
    ]);

    const mapNom = (items: any[] | null, cat: string) =>
      (Array.isArray(items) ? items : []).map((it: any, idx: number) => {
        const la = parseFloat(it.lat);
        const lo = parseFloat(it.lon);
        return {
          id: `nom-${it.osm_id || idx}`,
          name: String(it.display_name || cat).split(",")[0],
          category: cat,
          latitude: la,
          longitude: lo,
          distance_km: haversineKm(lat, lon, la, lo),
          direction: "",
          address: it.display_name,
          source: "OpenStreetMap Nominatim",
        };
      }).sort((a, b) => a.distance_km - b.distance_km);

    const wCur = weatherRaw?.current;
    const aCur = aqiRaw?.current;
    const quakes = (quakeRaw?.features || []).slice(0, 6).map((f: any) => ({
      id: f.id,
      title: f.properties?.title || "Earthquake",
      mag: f.properties?.mag,
      latitude: f.geometry?.coordinates?.[1],
      longitude: f.geometry?.coordinates?.[0],
      distance_km: f.geometry?.coordinates ? haversineKm(lat, lon, f.geometry.coordinates[1], f.geometry.coordinates[0]) : undefined,
    }));

    return NextResponse.json({
      pois_status: "LIVE",
      categories: {
        HOSPITALS: mapNom(hospNom, "HOSPITALS"),
        POLICE: mapNom(polNom, "POLICE"),
        FIRE_STATIONS: mapNom(fireNom, "FIRE_STATIONS"),
        EMERGENCY: [],
        PHARMACIES: [],
        SHELTERS: [],
        HYDRANTS: [],
        TRANSIT: [],
      },
      weather: wCur
        ? { status: "LIVE", fetched_at: nowIso, temp_c: wCur.temperature_2m, wind_speed_kmh: wCur.wind_speed_10m, weather_condition: WMO_CODES[Number(wCur.weather_code)] || `WMO ${wCur.weather_code}` }
        : { status: "UNAVAILABLE", fetched_at: nowIso },
      air_quality: aCur
        ? { status: "LIVE", fetched_at: nowIso, aqi: aCur.us_aqi, pm25: aCur.pm2_5, category: aCur.us_aqi > 150 ? "Unhealthy" : aCur.us_aqi > 50 ? "Moderate" : "Good" }
        : { status: "UNAVAILABLE", fetched_at: nowIso },
      earthquakes: { status: quakeRaw ? "LIVE" : "UNAVAILABLE", fetched_at: nowIso, events: quakes },
      traffic: await buildLiveTraffic(lat, lon, nowIso),
    });
  }

  if (route === "/location/roads") {
    const lat = parseFloat(sp.get("lat") || "0");
    const lon = parseFloat(sp.get("lon") || "0");
    const q = `[out:json][timeout:10];way["highway"~"^(motorway|trunk|primary|secondary)$"](around:2500,${lat},${lon});out geom 80;`;
    const ov = await safeJsonFetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(q)}`, undefined, 10000);
    const features = (ov?.elements || []).filter((e: any) => Array.isArray(e.geometry)).map((e: any) => ({
      type: "Feature",
      properties: { id: e.id, highway: e.tags?.highway || "road", name: e.tags?.name || "" },
      geometry: { type: "LineString", coordinates: e.geometry.map((g: any) => [g.lon, g.lat]) },
    }));
    return NextResponse.json({ status: ov ? "LIVE" : "UNAVAILABLE", geojson: { type: "FeatureCollection", features } });
  }

  if (route === "/location/buildings") {
    const lat = parseFloat(sp.get("lat") || "0");
    const lon = parseFloat(sp.get("lon") || "0");
    const radiusM = Math.min(600, parseInt(sp.get("radius_m") || "350", 10));
    const q = `[out:json][timeout:10];way["building"](around:${radiusM},${lat},${lon});out geom 80;`;
    const ov = await safeJsonFetch(`https://overpass-api.de/api/interpreter?data=${encodeURIComponent(q)}`, undefined, 10000);
    const features = (ov?.elements || [])
      .filter((e: any) => Array.isArray(e.geometry) && e.geometry.length >= 3)
      .map((e: any) => {
        const levels = parseFloat(e.tags?.["building:levels"] || "0");
        const h = parseFloat(e.tags?.height || "0") || (levels > 0 ? levels * 3.5 : 12);
        return {
          type: "Feature",
          properties: {
            id: e.id,
            name: e.tags?.name || "Building",
            height_m: h,
            height_source: e.tags?.height ? "osm_height" : levels ? "osm_levels" : "default_12m",
            address: e.tags?.["addr:street"] || null,
          },
          geometry: { type: "Polygon", coordinates: [e.geometry.map((g: any) => [g.lon, g.lat])] },
        };
      });
    return NextResponse.json({ status: ov ? "LIVE" : "UNAVAILABLE", geojson: { type: "FeatureCollection", features } });
  }

  if (route === "/location/route") {
    const sLat = sp.get("start_lat");
    const sLon = sp.get("start_lon");
    const eLat = sp.get("end_lat");
    const eLon = sp.get("end_lon");
    const profile = sp.get("profile") || "driving";
    const osrm = await safeJsonFetch(
      `https://router.project-osrm.org/route/v1/${profile}/${sLon},${sLat};${eLon},${eLat}?overview=full&geometries=geojson&steps=true&alternatives=true`
    );
    const primary = osrm?.routes?.[0];
    if (!primary) return NextResponse.json({ status: "UNAVAILABLE", primary_route: null });
    return NextResponse.json({
      status: "LIVE",
      source: "OSRM Road Network",
      primary_route: {
        distance_km: Math.round((primary.distance / 1000) * 100) / 100,
        duration_min: Math.round((primary.duration / 60) * 10) / 10,
        geometry: primary.geometry,
        steps: (primary.legs?.[0]?.steps || []).slice(0, 12).map((st: any) => ({
          instruction: st.name || st.maneuver?.type || "Continue",
          distance_m: Math.round(st.distance || 0),
        })),
      },
      alternatives: osrm.routes.slice(1),
    });
  }

  if (route === "/traffic/live") {
    const lat = parseFloat(sp.get("lat") || "0");
    const lon = parseFloat(sp.get("lon") || "0");
    return NextResponse.json(await buildLiveTraffic(lat, lon, nowIso));
  }

  if (route.startsWith("/traffic/tile/")) {
    const segs = route.replace("/traffic/tile/", "").replace(".png", "").split("/");
    if (!TOMTOM_KEY || segs.length !== 3) return new NextResponse(null, { status: 204 });
    const [z, x, y] = segs;
    try {
      const tileRes = await fetch(`https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${z}/${x}/${y}.png?tileSize=256&key=${TOMTOM_KEY}`);
      if (tileRes.ok) {
        const buf = await tileRes.arrayBuffer();
        return new NextResponse(buf, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=120" } });
      }
    } catch {
      // ignore
    }
    return new NextResponse(null, { status: 204 });
  }

  if (route === "/city/state") {
    const lat = sp.get("lat") ? parseFloat(sp.get("lat")!) : null;
    const lon = sp.get("lon") ? parseFloat(sp.get("lon")!) : null;
    const envData = await buildFastEnvironment(lat, lon, nowIso);
    if (lat === null || lon === null) {
      return NextResponse.json({ location_status: "LOCATION_REQUIRED", timestamp: nowIso, ...envData });
    }
    return NextResponse.json({ location_status: "ACTIVE", timestamp: nowIso, ...envData });
  }

  if (route === "/alerts") {
    return NextResponse.json({ status: "LIVE", fetched_at: nowIso, gdacs: { status: "LIVE", events: [] }, local_alerts: [] });
  }

  // SOS & INCIDENTS
  if (route === "/citizen/sos" && req.method === "POST") {
    const u = getBearerUser(req);
    if (!u) return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const tracking_id = `SOS-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(16).slice(2, 6).toUpperCase()}`;
    const inc = {
      id: randomUUID(),
      tracking_id,
      title: `SOS: ${body.category || "Emergency"} — ${body.address || "Reported Coordinates"}`,
      category: body.category || "Other",
      severity: body.severity || "HIGH",
      status: "REPORTED",
      description: body.description || "",
      latitude: body.latitude ?? null,
      longitude: body.longitude ?? null,
      address: body.address || "",
      location_source: body.location_source || "MANUAL",
      reporter_id: u.id,
      reporter_name: u.full_name,
      created_at: nowIso,
      timeline: [{ to_status: "REPORTED", note: "SOS submitted (Vercel serverless gateway)", created_at: nowIso }],
    };
    INCIDENTS.unshift(inc);
    return NextResponse.json({ status: "RECEIVED", tracking_id, duplicate: false, incident: inc }, { status: 201 });
  }

  if (route === "/citizen/sos/my") {
    const u = getBearerUser(req);
    if (!u) return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
    return NextResponse.json({ incidents: INCIDENTS.filter((i) => i.reporter_id === u.id) });
  }

  if (route === "/incidents/active") {
    const u = getBearerUser(req);
    if (!u) return NextResponse.json({ detail: "Not authenticated" }, { status: 401 });
    if (u.role === "CITIZEN") return NextResponse.json({ detail: "Insufficient permissions" }, { status: 403 });
    return NextResponse.json({ incidents: INCIDENTS });
  }

  if (route.startsWith("/incidents/track/")) {
    const tid = route.replace("/incidents/track/", "");
    const found = INCIDENTS.find((i) => i.tracking_id === tid);
    if (!found) return NextResponse.json({ detail: "Incident not found" }, { status: 404 });
    return NextResponse.json({ incident: found });
  }

  if (route.startsWith("/incidents/") && route.endsWith("/status") && req.method === "PATCH") {
    const u = getBearerUser(req);
    if (!u || u.role === "CITIZEN") return NextResponse.json({ detail: "Forbidden" }, { status: 403 });
    const id = route.split("/")[2];
    const body = await req.json().catch(() => ({}));
    const found = INCIDENTS.find((i) => i.id === id);
    if (!found) return NextResponse.json({ detail: "Not found" }, { status: 404 });
    found.status = body.status || found.status;
    found.timeline.push({ to_status: found.status, note: body.note || `Updated by ${u.role}`, created_at: nowIso });
    return NextResponse.json({ incident: found });
  }

  if (route === "/resources") {
    return NextResponse.json({ resources: RESOURCES });
  }

  if (route === "/admin/data-sources") {
    return NextResponse.json({
      providers: [
        { id: "osm-nominatim", provider_name: "OpenStreetMap Nominatim", category: "Geocoding", purpose: "Reverse geocode & POI fallback", env_var_name: null, key_configured: true, integration_status: "HEALTHY", rate_limit: "1 req/s", data_freshness: "Continuous", docs_url: "https://nominatim.org/" },
        { id: "tomtom-traffic", provider_name: "TomTom Traffic Flow v4 & Tiles", category: "Traffic", purpose: "Live flow & tiles", env_var_name: "TOMTOM_API_KEY", key_configured: Boolean(TOMTOM_KEY), integration_status: TOMTOM_KEY ? "HEALTHY" : "UNCONFIGURED", rate_limit: "2,500/day", data_freshness: "Real-time", docs_url: "https://developer.tomtom.com/" },
      ],
    });
  }

  if (route === "/demo/overview") {
    return NextResponse.json({
      label: "DEMO DATA — SYNTHETIC",
      is_synthetic: true,
      citizen_count: 1000,
      entity_counts: { EMERGENCY_REPORT: 50, TRAFFIC_INCIDENT: 30, HOSPITAL: 20, POLICE_STATION: 15, FIRE_STATION: 10, AMBULANCE: 25 },
      citizens_preview: [],
      entities_preview: [],
    });
  }

  if (route === "/users") {
    return NextResponse.json({ users: ACCOUNTS.map(({ password: _pw, ...u }) => u), available_roles: ["CITIZEN", "FIRE_DEPARTMENT", "POLICE", "HOSPITAL", "AMBULANCE_EMS", "CITY_OPERATOR", "ADMIN"] });
  }

  if (route === "/audit-logs") {
    return NextResponse.json({ logs: [] });
  }

  if (route === "/copilot/query" && req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({
      reply: `CityVerse Vercel Serverless Copilot received: "${body.query || ""}". Open-Meteo weather, USGS seismic, OSM infrastructure, and OSRM routing are active.`,
      sources: ["Open-Meteo", "USGS", "OpenStreetMap", "OSRM"],
    });
  }

  return NextResponse.json({ status: "OK", route }, { status: 200 });
}

async function buildLiveTraffic(lat: number, lon: number, nowIso: string) {
  if (!TOMTOM_KEY) {
    return {
      source: "TomTom Traffic Flow API",
      status: "UNAVAILABLE",
      tile_layer_enabled: false,
      fetched_at: nowIso,
      reason: "Set TOMTOM_API_KEY in Vercel/backend environment variables for live speed telemetry. OSRM routing is LIVE.",
    };
  }
  const seg = await safeJsonFetch(
    `https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json?point=${lat},${lon}&key=${TOMTOM_KEY}`
  );
  const f = seg?.flowSegmentData;
  if (!f) {
    return { source: "TomTom Traffic Flow API", status: "UNAVAILABLE", tile_layer_enabled: false, fetched_at: nowIso };
  }
  const ratio = f.currentSpeed && f.freeFlowSpeed ? f.currentSpeed / f.freeFlowSpeed : 1;
  return {
    source: "TomTom Traffic Flow v4",
    status: "LIVE",
    tile_layer_enabled: true,
    current_speed_kmh: f.currentSpeed,
    free_flow_speed_kmh: f.freeFlowSpeed,
    congestion_level: ratio >= 0.8 ? "Low" : ratio >= 0.5 ? "Moderate" : "High",
    congestion_index: Math.max(0, Math.min(100, Math.round((1 - ratio) * 100))),
    confidence: f.confidence,
    sample_segments: [
      { corridor: "Center", current_speed_kmh: f.currentSpeed, free_flow_speed_kmh: f.freeFlowSpeed, status: ratio < 0.8 ? "Moderate" : "Free Flow" },
    ],
    incidents: [],
    fetched_at: nowIso,
  };
}

export async function GET(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleRequest(req, params.path || []);
}
export async function POST(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleRequest(req, params.path || []);
}
export async function PATCH(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleRequest(req, params.path || []);
}
export async function DELETE(req: NextRequest, { params }: { params: { path: string[] } }) {
  return handleRequest(req, params.path || []);
}
