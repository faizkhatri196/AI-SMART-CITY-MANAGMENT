"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CloudSun,
  Compass,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Wind,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchRadiusIntel, fetchRoute } from "@/lib/api";
import { cacheFacilitiesLocally, getCachedFacilitiesLocally } from "@/lib/offlineQueue";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre, MapPOI } from "@/components/CityMapLibre";
import { StatusBadge } from "@/components/StatusBadge";

const LAYER_KEYS = [
  { key: "HOSPITALS", label: "Hospitals" },
  { key: "POLICE", label: "Police" },
  { key: "FIRE_STATIONS", label: "Fire" },
  { key: "SHELTERS", label: "Shelters" },
  { key: "PHARMACIES", label: "Pharmacies" },
  { key: "EV_CHARGING", label: "EV Charging" },
  { key: "TRANSIT", label: "Transit" },
  { key: "PARKING", label: "Parking" },
];

export default function CommandCentrePage() {
  const { location } = useAuth();
  const [intel, setIntel] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [selectedCat, setSelectedCat] = useState("HOSPITALS");
  const [activeLayers, setActiveLayers] = useState<Record<string, boolean>>({
    HOSPITALS: true,
    EMERGENCY: true,
    POLICE: true,
    FIRE_STATIONS: true,
    SHELTERS: true,
    PHARMACIES: false,
    EV_CHARGING: false,
    TRANSIT: true,
    PARKING: false,
  });
  const [routeInfo, setRouteInfo] = useState<any>(null);

  const loadIntelligence = async (lat: number, lon: number, r: number) => {
    setLoading(true);
    setError(null);
    const cacheKey = `radius:${lat.toFixed(2)}:${lon.toFixed(2)}:${r}`;
    try {
      const data = await fetchRadiusIntel(lat, lon, r, "ALL");
      setIntel(data);
      await cacheFacilitiesLocally(cacheKey, data);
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
      loadIntelligence(location.lat, location.lon, radiusKm);
    }
  }, [location.lat, location.lon, radiusKm]);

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
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight">
            Smart City Command Centre
          </h1>
          <p className="text-xs text-slate-400">
            Real-time geospatial intelligence, environmental telemetry, and emergency readiness
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/citizen"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-xs font-medium text-red-300"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Submit SOS</span>
          </Link>
          {location.lat !== null && location.lon !== null && (
            <button
              type="button"
              onClick={() => loadIntelligence(location.lat!, location.lon!, radiusKm)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Refresh</span>
            </button>
          )}
        </div>
      </div>

      <LocationSelectorBar />

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Live Telemetry Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="surface-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <CloudSun className="w-4 h-4 text-cyan-400" /> Weather
            </span>
            <StatusBadge status={weather?.status || "UNAVAILABLE"} timestamp={weather?.fetched_at} />
          </div>
          {weather?.status === "LIVE" || weather?.status === "STALE" ? (
            <div>
              <div className="text-2xl font-semibold text-white">{weather.temp_c}°C</div>
              <div className="text-xs text-slate-300">{weather.weather_condition}</div>
              <div className="text-[11px] text-slate-400 mt-1">
                Humidity {weather.humidity_pct}% • Wind {weather.wind_speed_kmh} km/h
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400">Select a location to load Open-Meteo weather.</div>
          )}
        </div>

        <div className="surface-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <Wind className="w-4 h-4 text-emerald-400" /> Air Quality
            </span>
            <StatusBadge status={aqi?.status || "UNAVAILABLE"} timestamp={aqi?.fetched_at} />
          </div>
          {aqi?.status === "LIVE" || aqi?.status === "STALE" ? (
            <div>
              <div className="text-2xl font-semibold text-white">
                {aqi.aqi ?? "—"} <span className="text-xs font-normal text-slate-400">US AQI</span>
              </div>
              <div className="text-xs text-emerald-300">{aqi.category}</div>
              <div className="text-[11px] text-slate-400 mt-1">
                PM2.5: {aqi.pm25} µg/m³ • PM10: {aqi.pm10} µg/m³
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400">Select a location to load Open-Meteo AQI.</div>
          )}
        </div>

        <div className="surface-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-400" /> Seismic (USGS)
            </span>
            <StatusBadge status={quakes?.status || "UNAVAILABLE"} timestamp={quakes?.fetched_at} />
          </div>
          {quakes?.events?.length ? (
            <div>
              <div className="text-sm font-semibold text-white truncate">{quakes.events[0].title}</div>
              <div className="text-xs text-slate-400 mt-1">
                {quakes.events[0].distance_km !== undefined
                  ? `${quakes.events[0].distance_km} km away`
                  : quakes.events[0].place}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-400">No recent seismic events loaded.</div>
          )}
        </div>

        <div className="surface-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 flex items-center gap-1.5">
              <Navigation className="w-4 h-4 text-purple-400" /> Traffic Flow
            </span>
            <StatusBadge status={traffic?.status || "UNAVAILABLE"} timestamp={traffic?.fetched_at} />
          </div>
          {traffic?.status === "LIVE" ? (
            <div>
              <div className="text-2xl font-semibold text-white">{traffic.current_speed_kmh} km/h</div>
              <div className="text-xs text-slate-300">Congestion: {traffic.congestion_level}</div>
            </div>
          ) : (
            <div className="text-[11px] text-slate-400 leading-relaxed">
              {traffic?.reason || "Live traffic flow requires TOMTOM_API_KEY. OSRM routing is LIVE."}
            </div>
          )}
        </div>
      </div>

      {/* Map + Layer Controls + Nearby Real Facilities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-2.5">
          <div className="surface-panel rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {LAYER_KEYS.map((l) => (
                <button
                  key={l.key}
                  type="button"
                  onClick={() => setActiveLayers((prev) => ({ ...prev, [l.key]: !prev[l.key] }))}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors ${
                    activeLayers[l.key]
                      ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                      : "bg-slate-900 border-slate-800 text-slate-400"
                  }`}
                >
                  {l.label}
                </button>
              ))}
            </div>
            <select
              value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))}
              className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-xs text-slate-200"
            >
              <option value={2}>2 km radius</option>
              <option value={5}>5 km radius</option>
              <option value={10}>10 km radius</option>
              <option value={20}>20 km radius</option>
            </select>
          </div>

          <CityMapLibre
            lat={location.lat}
            lon={location.lon}
            pois={categories}
            activeLayers={activeLayers}
            routeGeoJson={routeInfo?.geometry || null}
          />

          {routeInfo && (
            <div className="surface-panel rounded-xl p-3 flex items-center justify-between text-xs">
              <div>
                <span className="text-cyan-300 font-semibold">OSRM Route to {routeInfo.target}:</span>{" "}
                <span className="text-white">{routeInfo.distance_km} km</span> •{" "}
                <span className="text-emerald-300">{routeInfo.duration_min} min</span>
              </div>
              <button
                type="button"
                onClick={() => setRouteInfo(null)}
                className="text-slate-400 hover:text-white text-[11px]"
              >
                Clear Route
              </button>
            </div>
          )}
        </div>

        {/* Nearby Verified Facilities */}
        <div className="surface-panel rounded-xl p-4 flex flex-col gap-3 max-h-[560px]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-cyan-400" />
              <span>Nearby Infrastructure</span>
            </h2>
            <StatusBadge status={intel?.pois_status || "UNAVAILABLE"} timestamp={intel?.pois_fetched_at} />
          </div>

          <div className="flex flex-wrap gap-1">
            {LAYER_KEYS.slice(0, 6).map((c) => (
              <button
                key={c.key}
                type="button"
                onClick={() => setSelectedCat(c.key)}
                className={`px-2 py-1 rounded text-[11px] font-medium ${
                  selectedCat === c.key
                    ? "bg-slate-800 text-cyan-300 border border-cyan-500/30"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {c.label} ({(categories[c.key] || []).length})
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {location.lat === null ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                Select a location or enable GPS to query OpenStreetMap Overpass infrastructure.
              </div>
            ) : activeList.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                No {selectedCat.toLowerCase().replace("_", " ")} found within {radiusKm} km.
              </div>
            ) : (
              activeList.map((poi) => (
                <div
                  key={poi.id}
                  className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 hover:border-slate-700 space-y-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-medium text-white">{poi.name}</div>
                    <span className="text-[11px] font-mono text-cyan-300 shrink-0">
                      {poi.distance_km} km {poi.direction}
                    </span>
                  </div>
                  {poi.opening_hours && (
                    <div className="text-[11px] text-emerald-400">Hours: {poi.opening_hours}</div>
                  )}
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-slate-500">{poi.source}</span>
                    <button
                      type="button"
                      onClick={() => handleRouteToPOI(poi)}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium"
                    >
                      Route (OSRM) →
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
