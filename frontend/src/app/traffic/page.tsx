"use client";

import React, { useEffect, useState } from "react";
import { Navigation, Route as RouteIcon } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchCityState, fetchRoadNetwork, fetchRoute } from "@/lib/api";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre } from "@/components/CityMapLibre";
import { StatusBadge } from "@/components/StatusBadge";

export default function TrafficIntelligencePage() {
  const { location } = useAuth();
  const [traffic, setTraffic] = useState<any>(null);
  const [roadsGeoJson, setRoadsGeoJson] = useState<any>(null);
  const [destLat, setDestLat] = useState("");
  const [destLon, setDestLon] = useState("");
  const [profile, setProfile] = useState("driving");
  const [routeData, setRouteData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      fetchCityState(location.lat, location.lon)
        .then((res) => setTraffic(res.traffic))
        .catch(() => {});
      fetchRoadNetwork(location.lat, location.lon, 3.5)
        .then((res) => setRoadsGeoJson(res.geojson))
        .catch(() => {});
    }
  }, [location.lat, location.lon]);

  const calculateRoute = async (endLat: number, endLon: number) => {
    if (location.lat === null || location.lon === null) {
      setError("Select an origin location first.");
      return;
    }
    setError(null);
    try {
      const res = await fetchRoute(location.lat, location.lon, endLat, endLon, profile);
      setRouteData(res);
    } catch (err: any) {
      setError(err?.message || "Routing failed");
    }
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Navigation className="w-5 h-5 text-cyan-400" />
            <span>Traffic Intelligence &amp; Emergency Routing</span>
          </h1>
          <p className="text-xs text-slate-400">
            Real OSRM road network routing, alternative paths, and live traffic flow adapter
          </p>
        </div>
        <StatusBadge status={traffic?.status || "UNAVAILABLE"} label="TomTom Flow" timestamp={traffic?.fetched_at} />
      </div>

      <LocationSelectorBar />

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          <CityMapLibre
            lat={location.lat}
            lon={location.lon}
            roadsGeoJson={roadsGeoJson}
            routeGeoJson={routeData?.primary_route?.geometry || null}
            heightClass="h-[480px]"
            onMapClick={(lat, lon) => {
              setDestLat(lat.toFixed(5));
              setDestLon(lon.toFixed(5));
              calculateRoute(lat, lon);
            }}
          />
        </div>

        <div className="surface-panel rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <RouteIcon className="w-4 h-4 text-cyan-400" />
            <span>OSRM Route Calculator</span>
          </h2>
          <p className="text-[11px] text-slate-400">Click anywhere on the map or enter destination coordinates.</p>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={destLat}
              onChange={(e) => setDestLat(e.target.value)}
              placeholder="Dest Lat"
              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-white font-mono"
            />
            <input
              type="text"
              value={destLon}
              onChange={(e) => setDestLon(e.target.value)}
              placeholder="Dest Lon"
              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-white font-mono"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={profile}
              onChange={(e) => setProfile(e.target.value)}
              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-white"
            >
              <option value="driving">Driving (Emergency)</option>
              <option value="foot">Walking</option>
              <option value="bike">Cycling</option>
            </select>
            <button
              type="button"
              onClick={() => {
                const la = parseFloat(destLat);
                const lo = parseFloat(destLon);
                if (!Number.isNaN(la) && !Number.isNaN(lo)) calculateRoute(la, lo);
              }}
              className="flex-1 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
            >
              Calculate Route
            </button>
          </div>

          {routeData?.primary_route && (
            <div className="space-y-2 pt-2 border-t border-slate-800 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Primary Distance</span>
                <span className="text-white font-semibold">{routeData.primary_route.distance_km} km</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Estimated Time</span>
                <span className="text-emerald-300 font-semibold">{routeData.primary_route.duration_min} min</span>
              </div>
              {routeData.alternatives?.length > 0 && (
                <div className="text-[11px] text-purple-300">
                  {routeData.alternatives.length} alternative route(s) available
                </div>
              )}
              <div className="max-h-56 overflow-y-auto space-y-1 pt-1">
                {(routeData.primary_route.steps || []).map((s: any, idx: number) => (
                  <div key={idx} className="p-2 rounded bg-slate-900 border border-slate-800 text-[11px] flex justify-between gap-2">
                    <span className="text-slate-200">{s.instruction}</span>
                    <span className="text-slate-400 font-mono shrink-0">{s.distance_m}m</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
