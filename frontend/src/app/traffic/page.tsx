"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity, Gauge, Navigation, Route as RouteIcon } from "lucide-react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/lib/auth";
import { fetchCityState, fetchRoadNetwork, fetchRoute } from "@/lib/api";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre } from "@/components/CityMapLibre";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { StatusBadge } from "@/components/StatusBadge";

export default function TrafficIntelligencePage() {
  const { location } = useAuth();
  const [traffic, setTraffic] = useState<any>(null);
  const [roadsGeoJson, setRoadsGeoJson] = useState<any>(null);
  const [destLat, setDestLat] = useState("");
  const [destLon, setDestLon] = useState("");
  const [profile, setProfile] = useState("driving");
  const [viewEngine, setViewEngine] = useState<"2D" | "3D">("2D");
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

  const roadBreakdown = useMemo(() => {
    const features = roadsGeoJson?.features || [];
    const counts: Record<string, number> = {};
    features.forEach((f: any) => {
      const hw = f?.properties?.highway || "other";
      counts[hw] = (counts[hw] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([name, segments]) => ({ name, segments }));
  }, [roadsGeoJson]);

  const totalRoadSegments = roadsGeoJson?.features?.length || 0;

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
    <div className="p-4 sm:p-5 space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Navigation className="w-5 h-5 text-cyan-400" />
            <span>Traffic Intelligence &amp; Emergency Routing</span>
          </h1>
          <p className="text-xs text-slate-400">
            Real OpenStreetMap road corridors, OSRM emergency routing, and live TomTom Flow Segment telemetry
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewEngine("2D")}
              className={`px-3 py-1 rounded-md font-medium ${viewEngine === "2D" ? "bg-cyan-500 text-slate-950" : "text-slate-300"}`}
            >
              2D Corridors
            </button>
            <button
              type="button"
              onClick={() => setViewEngine("3D")}
              className={`px-3 py-1 rounded-md font-medium ${viewEngine === "3D" ? "bg-purple-500 text-white" : "text-slate-300"}`}
            >
              3D Digital Twin
            </button>
          </div>
          <StatusBadge status={traffic?.status || "UNAVAILABLE"} label="TomTom Flow" timestamp={traffic?.fetched_at} />
        </div>
      </div>

      <LocationSelectorBar />

      {/* Real Traffic & Road Telemetry HUD */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Current Road Speed</span>
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {traffic?.current_speed_kmh !== undefined ? `${traffic.current_speed_kmh} km/h` : "Unavailable"}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {traffic?.free_flow_speed_kmh ? `Free-flow: ${traffic.free_flow_speed_kmh} km/h` : "Requires TOMTOM_API_KEY"}
          </div>
        </div>

        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Congestion Level</span>
            <Activity className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {traffic?.congestion_level || (traffic?.status === "LIVE" ? "Normal" : "Unavailable")}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {traffic?.confidence ? `Confidence: ${Math.round(traffic.confidence * 100)}%` : "Verified provider status only"}
          </div>
        </div>

        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Mapped OSM Road Segments</div>
          <div className="text-lg font-bold text-cyan-300 mt-1">{totalRoadSegments}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">3.5 km radius · Overpass API</div>
        </div>

        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Emergency OSRM Route</div>
          <div className="text-lg font-bold text-emerald-300 mt-1">
            {routeData?.primary_route ? `${routeData.primary_route.duration_min} min` : "Click Map"}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {routeData?.primary_route ? `${routeData.primary_route.distance_km} km road distance` : "Select destination on map"}
          </div>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-3">
          {viewEngine === "2D" ? (
            <CityMapLibre
              lat={location.lat}
              lon={location.lon}
              roadsGeoJson={roadsGeoJson}
              routeGeoJson={routeData?.primary_route?.geometry || null}
              activeLayers={{ ROADS: true, TRAFFIC: true, INCIDENTS: true }}
              heightClass="h-[480px]"
              onMapClick={(lat, lon) => {
                setDestLat(lat.toFixed(5));
                setDestLon(lon.toFixed(5));
                calculateRoute(lat, lon);
              }}
            />
          ) : (
            <CesiumGlobe3D
              lat={location.lat}
              lon={location.lon}
              heightClass="h-[480px]"
            />
          )}

          <div className="surface-panel rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
            <span className="font-semibold text-white">Corridor Hierarchy:</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1 bg-red-500 rounded" /> Motorway</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1 bg-amber-500 rounded" /> Trunk</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1 bg-emerald-500 rounded" /> Primary</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1 bg-cyan-400 rounded" /> Secondary / Route</span>
          </div>
        </div>

        <div className="space-y-4">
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
                <div className="max-h-40 overflow-y-auto space-y-1 pt-1">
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

          {roadBreakdown.length > 0 && (
            <div className="surface-panel rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold text-white">OSM Road Class Distribution</h3>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={roadBreakdown} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }}
                    />
                    <Bar dataKey="segments" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
