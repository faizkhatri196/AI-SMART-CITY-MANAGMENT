"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  CloudSun,
  Compass,
  Crosshair,
  Layers,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Wind,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  createCityWebSocket,
  fetchActiveIncidents,
  fetchPublicAlerts,
  fetchRadiusIntel,
  fetchRoadNetwork,
  fetchRoute,
} from "@/lib/api";
import { cacheFacilitiesLocally, getCachedFacilitiesLocally } from "@/lib/offlineQueue";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre, MapPOI } from "@/components/CityMapLibre";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { StatusBadge } from "@/components/StatusBadge";

const ALL_17_LAYERS = [
  { key: "SATELLITE", label: "Satellite" },
  { key: "TERRAIN", label: "3D Terrain" },
  { key: "BUILDINGS_3D", label: "3D Buildings" },
  { key: "ROADS", label: "Roads" },
  { key: "TRAFFIC", label: "Traffic" },
  { key: "HOSPITALS", label: "Hospitals" },
  { key: "EMERGENCY", label: "Emergency" },
  { key: "POLICE", label: "Police" },
  { key: "FIRE_STATIONS", label: "Fire" },
  { key: "PHARMACIES", label: "Pharmacies" },
  { key: "SHELTERS", label: "Shelters" },
  { key: "EARTHQUAKES", label: "Earthquakes" },
  { key: "FLOOD_ALERTS", label: "Disaster Alerts" },
  { key: "WEATHER", label: "Weather" },
  { key: "AIR_QUALITY", label: "Air Quality" },
  { key: "INCIDENTS", label: "Incidents" },
  { key: "TRANSIT", label: "Public Infra" },
];

export default function CommandCentrePage() {
  const { location, requestBrowserGPS, isOperator } = useAuth();
  const [intel, setIntel] = useState<any>(null);
  const [roadsGeoJson, setRoadsGeoJson] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [gdacsAlerts, setGdacsAlerts] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [selectedCat, setSelectedCat] = useState("HOSPITALS");
  const [routeInfo, setRouteInfo] = useState<any>(null);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [mobileSheet, setMobileSheet] = useState<"none" | "layers" | "telemetry">("none");
  const [engineMode, setEngineMode] = useState<"MAPLIBRE" | "CESIUM">("MAPLIBRE");

  const [activeLayers, setActiveLayers] = useState<Record<string, boolean>>({
    SATELLITE: false,
    TERRAIN: true,
    BUILDINGS_3D: true,
    ROADS: true,
    TRAFFIC: true,
    HOSPITALS: true,
    EMERGENCY: true,
    POLICE: true,
    FIRE_STATIONS: true,
    PHARMACIES: false,
    SHELTERS: true,
    EARTHQUAKES: true,
    FLOOD_ALERTS: true,
    WEATHER: true,
    AIR_QUALITY: true,
    INCIDENTS: true,
    TRANSIT: true,
  });

  // Phase 1: Automatically attempt browser GPS detection on homepage mount
  useEffect(() => {
    if (location.status === "PERMISSION_REQUIRED" && location.lat === null) {
      requestBrowserGPS();
    }
  }, []);

  const loadGeospatialContext = async (lat: number, lon: number, r: number) => {
    setLoading(true);
    setError(null);
    const cacheKey = `radius:${lat.toFixed(2)}:${lon.toFixed(2)}:${r}`;
    try {
      const [intelData, roadsData, alertsData] = await Promise.all([
        fetchRadiusIntel(lat, lon, r, "ALL"),
        fetchRoadNetwork(lat, lon, Math.min(r, 4)).catch(() => null),
        fetchPublicAlerts(lat, lon).catch(() => null),
      ]);
      setIntel(intelData);
      if (roadsData?.geojson) setRoadsGeoJson(roadsData.geojson);
      if (alertsData?.gdacs) setGdacsAlerts(alertsData.gdacs);
      await cacheFacilitiesLocally(cacheKey, intelData);
    } catch (err: any) {
      const cached = await getCachedFacilitiesLocally(cacheKey);
      if (cached) {
        setIntel({ ...cached.data, pois_status: "STALE", pois_fetched_at: cached.cached_at });
      } else {
        setError(err?.message || "Failed to load spatial intelligence");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      loadGeospatialContext(location.lat, location.lon, radiusKm);
    }
  }, [location.lat, location.lon, radiusKm]);

  useEffect(() => {
    if (!isOperator) return;
    fetchActiveIncidents()
      .then((res) => setIncidents(res.incidents || []))
      .catch(() => {});

    const ws = createCityWebSocket((evt) => {
      if (evt?.event_type === "INCIDENT_RECEIVED" || evt?.event_type === "INCIDENT_UPDATED") {
        fetchActiveIncidents()
          .then((res) => setIncidents(res.incidents || []))
          .catch(() => {});
      }
    });
    return () => {
      ws?.close();
    };
  }, [isOperator]);

  const handleRouteToPOI = async (poi: MapPOI) => {
    if (location.lat === null || location.lon === null) return;
    try {
      const res = await fetchRoute(location.lat, location.lon, poi.latitude, poi.longitude, "driving");
      if (res.primary_route) {
        setRouteInfo({ target: poi.name, ...res.primary_route, status: res.status });
      }
    } catch {
      // ignore
    }
  };

  const weather = intel?.weather;
  const aqi = intel?.air_quality;
  const quakes = intel?.earthquakes;
  const traffic = intel?.traffic;
  const categories: Record<string, MapPOI[]> = intel?.categories || {};
  const activeList = categories[selectedCat] || [];

  return (
    <div className="relative flex flex-col gap-2.5 h-[calc(100dvh-8.5rem)] lg:h-[calc(100vh-5rem)] min-h-[460px]">
      {/* Top Geospatial Command Bar */}
      <div className="surface-panel rounded-xl p-2.5 flex flex-col gap-2 z-20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-[260px]">
            <LocationSelectorBar compact />
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setEngineMode("MAPLIBRE")}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  engineMode === "MAPLIBRE" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"
                }`}
              >
                2D / Vector 3D
              </button>
              <button
                type="button"
                onClick={() => setEngineMode("CESIUM")}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  engineMode === "CESIUM" ? "bg-purple-500/25 text-purple-200" : "text-slate-400 hover:text-white"
                }`}
              >
                Cesium 3D Globe
              </button>
            </div>
            <Link
              href="/citizen"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-xs font-semibold text-white"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Emergency SOS</span>
            </Link>
            {location.lat !== null && location.lon !== null && (
              <button
                type="button"
                onClick={() => loadGeospatialContext(location.lat!, location.lon!, radiusKm)}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">Refresh</span>
              </button>
            )}
          </div>
        </div>
        {error && <div className="text-xs text-rose-300 bg-rose-500/10 px-2.5 py-1 rounded">{error}</div>}
      </div>

      {/* Main Dominant Map Viewport with Floating Contextual Panels */}
      <div className="relative flex-1 min-h-0 rounded-xl overflow-hidden">
        {engineMode === "CESIUM" ? (
          <CesiumGlobe3D
            lat={location.lat}
            lon={location.lon}
            pois={categories}
            incidents={incidents}
            earthquakes={quakes?.events || []}
            routeGeoJson={routeInfo?.geometry || null}
            activeLayers={activeLayers}
            heightClass="h-full w-full"
          />
        ) : (
          <CityMapLibre
            lat={location.lat}
            lon={location.lon}
            pois={categories}
            incidents={incidents}
            earthquakes={quakes?.events || []}
            roadsGeoJson={roadsGeoJson}
            routeGeoJson={routeInfo?.geometry || null}
            activeLayers={activeLayers}
            initial3D={true}
            heightClass="h-full w-full"
          />
        )}

        {/* Non-blocking Location Onboarding Card (keeps live map/globe visible behind it) */}
        {location.lat === null && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-md pointer-events-auto">
            <div className="surface-elevated rounded-2xl p-4 text-center space-y-2.5 shadow-2xl border border-cyan-500/30">
              <div className="flex items-center justify-center gap-2">
                <Crosshair className="w-4 h-4 text-cyan-400" />
                <h1 className="text-sm font-semibold text-white">Location Intelligence Initialization</h1>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {location.status === "DETECTING"
                  ? "Requesting your browser GPS coordinates to load local 3D terrain, roads, weather, and emergency facilities..."
                  : location.errorMessage ||
                    "Grant browser GPS permission or search for any city in the bar above."}
              </p>
              <button
                type="button"
                onClick={() => requestBrowserGPS()}
                disabled={location.status === "DETECTING"}
                className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-2"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{location.status === "DETECTING" ? "Detecting Location..." : "Use My Current GPS Location"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Left Floating Panel: 17 Layers & Nearby Infrastructure */}
        <div
          className={`hidden md:flex flex-col absolute top-14 left-3 bottom-12 z-10 transition-all duration-200 ${
            showLeftPanel ? "w-72 xl:w-80" : "w-9"
          }`}
        >
          {showLeftPanel ? (
            <div className="surface-panel rounded-xl p-3 flex flex-col gap-2.5 h-full overflow-hidden shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Map Layers &amp; Facilities</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowLeftPanel(false)}
                  className="p-1 rounded hover:bg-slate-800 text-slate-400"
                  title="Collapse Left Panel"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto pr-1">
                {ALL_17_LAYERS.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    onClick={() => setActiveLayers((prev) => ({ ...prev, [l.key]: !prev[l.key] }))}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                      activeLayers[l.key]
                        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
                        : "bg-slate-900/80 border-slate-800 text-slate-400"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-cyan-400" /> Nearby OSM
                </span>
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option value={2}>2 km</option>
                  <option value={5}>5 km</option>
                  <option value={10}>10 km</option>
                  <option value={20}>20 km</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-1">
                {["HOSPITALS", "POLICE", "FIRE_STATIONS", "SHELTERS", "PHARMACIES", "TRANSIT"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedCat(c)}
                    className={`px-1.5 py-0.5 rounded text-[10px] ${
                      selectedCat === c ? "bg-slate-800 text-cyan-300" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {c.replace("_", " ")} ({(categories[c] || []).length})
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {activeList.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-4 text-center">
                    {location.lat === null ? "Waiting for location..." : `No ${selectedCat.toLowerCase()} within ${radiusKm} km.`}
                  </div>
                ) : (
                  activeList.map((poi) => (
                    <div key={poi.id} className="p-2 rounded-lg bg-slate-900/85 border border-slate-800 text-[11px] space-y-0.5">
                      <div className="flex justify-between gap-1">
                        <span className="font-medium text-white truncate">{poi.name}</span>
                        <span className="font-mono text-cyan-300 shrink-0">
                          {poi.distance_km}km {poi.direction}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-[10px] text-slate-400">
                        <span>{poi.opening_hours || "OpenStreetMap"}</span>
                        <button
                          type="button"
                          onClick={() => handleRouteToPOI(poi)}
                          className="text-cyan-400 hover:text-cyan-300 font-medium"
                        >
                          Route →
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowLeftPanel(true)}
              className="surface-panel rounded-lg p-2 text-cyan-300 hover:text-white"
              title="Expand Layers & Facilities"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right Floating Panel: Live Weather, AQI, Traffic, Seismic, GDACS */}
        <div
          className={`hidden lg:flex flex-col absolute top-14 right-12 bottom-12 z-10 transition-all duration-200 ${
            showRightPanel ? "w-64 xl:w-[300px]" : "w-9"
          }`}
        >
          {showRightPanel ? (
            <div className="surface-panel rounded-xl p-3 flex flex-col gap-2.5 h-full overflow-y-auto shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Live Environmental &amp; Hazard Feed</span>
                <button
                  type="button"
                  onClick={() => setShowRightPanel(false)}
                  className="p-1 rounded hover:bg-slate-800 text-slate-400"
                  title="Collapse Right Panel"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {activeLayers.WEATHER && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <CloudSun className="w-3.5 h-3.5 text-cyan-400" /> Open-Meteo
                    </span>
                    <StatusBadge status={weather?.status || "UNAVAILABLE"} timestamp={weather?.fetched_at} />
                  </div>
                  {weather?.temp_c !== undefined && (
                    <div className="text-sm font-semibold text-white">
                      {weather.temp_c}°C • <span className="text-xs font-normal text-slate-300">{weather.weather_condition}</span>
                    </div>
                  )}
                </div>
              )}

              {activeLayers.AIR_QUALITY && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Wind className="w-3.5 h-3.5 text-emerald-400" /> Air Quality
                    </span>
                    <StatusBadge status={aqi?.status || "UNAVAILABLE"} timestamp={aqi?.fetched_at} />
                  </div>
                  {aqi?.aqi !== undefined && (
                    <div className="text-xs text-slate-200">
                      US AQI <strong className="text-white">{aqi.aqi}</strong> ({aqi.category}) • PM2.5: {aqi.pm25}
                    </div>
                  )}
                </div>
              )}

              {activeLayers.TRAFFIC && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5 text-purple-400" /> Traffic Flow
                    </span>
                    <StatusBadge status={traffic?.status || "UNAVAILABLE"} timestamp={traffic?.fetched_at} />
                  </div>
                  <div className="text-[11px] text-slate-300">
                    {traffic?.status === "LIVE"
                      ? `${traffic.current_speed_kmh} km/h (${traffic.congestion_level})`
                      : "Traffic speed unavailable (no TOMTOM_API_KEY). OSM Roads & OSRM Routing active."}
                  </div>
                </div>
              )}

              {activeLayers.EARTHQUAKES && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" /> USGS Seismic
                    </span>
                    <StatusBadge status={quakes?.status || "UNAVAILABLE"} timestamp={quakes?.fetched_at} />
                  </div>
                  {(quakes?.events || []).slice(0, 2).map((q: any, i: number) => (
                    <div key={i} className="text-[11px] text-slate-300 truncate">
                      {q.title} {q.distance_km !== undefined ? `(${q.distance_km} km)` : ""}
                    </div>
                  ))}
                </div>
              )}

              {activeLayers.FLOOD_ALERTS && gdacsAlerts && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">GDACS Disasters</span>
                    <StatusBadge status={gdacsAlerts.status || "UNAVAILABLE"} timestamp={gdacsAlerts.fetched_at} />
                  </div>
                  {(gdacsAlerts.events || []).slice(0, 2).map((ev: any, i: number) => (
                    <div key={i} className="text-[11px] text-amber-300 truncate">
                      {ev.title} ({ev.alert_level})
                    </div>
                  ))}
                </div>
              )}

              {routeInfo && (
                <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-xs space-y-1">
                  <div className="font-semibold text-cyan-300">OSRM Route → {routeInfo.target}</div>
                  <div className="text-white">
                    {routeInfo.distance_km} km • {routeInfo.duration_min} min
                  </div>
                  <button
                    type="button"
                    onClick={() => setRouteInfo(null)}
                    className="text-[10px] text-slate-400 hover:text-white"
                  >
                    Clear Route
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowRightPanel(true)}
              className="surface-panel rounded-lg p-2 text-cyan-300 hover:text-white"
              title="Expand Telemetry Feed"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Mobile / Tablet Floating Drawer Triggers (< 1024px) */}
        <div className="lg:hidden absolute bottom-14 left-3 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileSheet((s) => (s === "layers" ? "none" : "layers"))}
            className={`md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border backdrop-blur-md shadow-lg ${
              mobileSheet === "layers"
                ? "bg-cyan-500/25 border-cyan-400/50 text-cyan-200"
                : "bg-slate-900/90 border-slate-700 text-slate-200"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Layers &amp; OSM</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileSheet((s) => (s === "telemetry" ? "none" : "telemetry"))}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border backdrop-blur-md shadow-lg ${
              mobileSheet === "telemetry"
                ? "bg-purple-500/25 border-purple-400/50 text-purple-200"
                : "bg-slate-900/90 border-slate-700 text-slate-200"
            }`}
          >
            <CloudSun className="w-3.5 h-3.5" />
            <span>Live Telemetry</span>
          </button>
        </div>

        {/* Mobile / Tablet Slide-Up Sheet */}
        {mobileSheet !== "none" && (
          <div className="lg:hidden absolute inset-x-2 bottom-12 z-30 max-h-[65%] surface-elevated rounded-xl p-3.5 overflow-y-auto shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-semibold text-white">
                {mobileSheet === "layers" ? "17 Map Layers & Nearby Infrastructure" : "Live Environmental & Hazard Feed"}
              </span>
              <button
                type="button"
                onClick={() => setMobileSheet("none")}
                className="text-xs text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-800"
              >
                Close
              </button>
            </div>

            {mobileSheet === "layers" ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {ALL_17_LAYERS.map((l) => (
                    <button
                      key={l.key}
                      type="button"
                      onClick={() => setActiveLayers((prev) => ({ ...prev, [l.key]: !prev[l.key] }))}
                      className={`px-2 py-1 rounded text-[11px] font-medium border ${
                        activeLayers[l.key]
                          ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
                          : "bg-slate-900 border-slate-800 text-slate-400"
                      }`}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <div className="space-y-1.5">
                  {activeList.slice(0, 8).map((poi) => (
                    <div key={poi.id} className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-xs flex justify-between items-center gap-2">
                      <span className="text-white truncate">{poi.name}</span>
                      <button
                        type="button"
                        onClick={() => {
                          handleRouteToPOI(poi);
                          setMobileSheet("none");
                        }}
                        className="text-cyan-400 text-[11px] shrink-0 font-medium"
                      >
                        {poi.distance_km}km →
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="text-slate-400 text-[11px]">Weather (Open-Meteo)</div>
                    <div className="text-white font-semibold">
                      {weather?.temp_c !== undefined ? `${weather.temp_c}°C • ${weather.weather_condition}` : "No data"}
                    </div>
                  </div>
                  <StatusBadge status={weather?.status || "UNAVAILABLE"} />
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="text-slate-400 text-[11px]">Air Quality</div>
                    <div className="text-white font-semibold">
                      {aqi?.aqi !== undefined ? `US AQI ${aqi.aqi} (${aqi.category})` : "No data"}
                    </div>
                  </div>
                  <StatusBadge status={aqi?.status || "UNAVAILABLE"} />
                </div>
                <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="text-slate-400 text-[11px]">Traffic Flow</div>
                    <div className="text-slate-300 text-[11px]">
                      {traffic?.status === "LIVE" ? `${traffic.current_speed_kmh} km/h` : "Requires TOMTOM_API_KEY"}
                    </div>
                  </div>
                  <StatusBadge status={traffic?.status || "UNAVAILABLE"} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
