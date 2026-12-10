"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Gauge, Navigation, Route as RouteIcon } from "lucide-react";
import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useAuth } from "@/lib/auth";
import { fetchLiveTraffic, fetchRoadNetwork, fetchRoute } from "@/lib/api";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre } from "@/components/CityMapLibre";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { StatusBadge } from "@/components/StatusBadge";

export default function TrafficIntelligencePage() {
  const { location, requestBrowserGPS } = useAuth();
  const [traffic, setTraffic] = useState<any>(null);
  const [roadsGeoJson, setRoadsGeoJson] = useState<any>(null);
  const [destLat, setDestLat] = useState("");
  const [destLon, setDestLon] = useState("");
  const [profile, setProfile] = useState("driving");
  const [viewEngine, setViewEngine] = useState<"2D" | "3D">("2D");
  const [routeData, setRouteData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (location.status === "PERMISSION_REQUIRED" && location.lat === null) {
      requestBrowserGPS();
    }
  }, [location.status, location.lat, requestBrowserGPS]);

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      fetchLiveTraffic(location.lat, location.lon)
        .then((res) => setTraffic(res))
        .catch(() => {});
      fetchRoadNetwork(location.lat, location.lon, 3.5)
        .then((res) => setRoadsGeoJson(res.geojson))
        .catch(() => {});
    }
  }, [location.lat, location.lon]);

  const corridorChartData = useMemo(() => {
    const segs = traffic?.sample_segments || [];
    if (segs.length > 0) {
      return segs.map((s: any) => ({
        name: s.corridor.replace(" Arterial", "").replace(" Corridor", ""),
        current: s.current_speed_kmh || 0,
        freeFlow: s.free_flow_speed_kmh || 0,
      }));
    }
    return [];
  }, [traffic]);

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
  const liveIncidents: any[] = traffic?.incidents || [];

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
            Live TomTom Traffic Flow v4 tiles &amp; road speeds, Incidents v5, and OSRM emergency routing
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
          <StatusBadge status={traffic?.status || "UNAVAILABLE"} label="TomTom Live" timestamp={traffic?.fetched_at} />
        </div>
      </div>

      <LocationSelectorBar />

      {/* Real Traffic & Road Telemetry HUD */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Avg Live Road Speed</span>
            <Gauge className="w-3.5 h-3.5 text-cyan-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {traffic?.current_speed_kmh !== undefined && traffic?.current_speed_kmh !== null
              ? `${traffic.current_speed_kmh} km/h`
              : "Unavailable"}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {traffic?.free_flow_speed_kmh ? `Free-flow: ${traffic.free_flow_speed_kmh} km/h` : "Requires TOMTOM_API_KEY"}
          </div>
        </div>

        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400 flex items-center justify-between">
            <span>Congestion Status</span>
            <Activity className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-lg font-bold text-white mt-1">
            {traffic?.congestion_level || (traffic?.status === "LIVE" ? "Normal" : "Unavailable")}
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {traffic?.confidence !== undefined && traffic?.confidence !== null
              ? `Congestion Index: ${traffic.congestion_index ?? 0}% · Conf ${Math.round(traffic.confidence * 100)}%`
              : "Verified provider status only"}
          </div>
        </div>

        <div className="surface-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Live Traffic Incidents (5km)</div>
          <div className="text-lg font-bold text-amber-300 mt-1">{liveIncidents.length}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            {traffic?.delay_sec ? `Measured corridor delay: +${traffic.delay_sec}s` : `${totalRoadSegments} OSM segments mapped`}
          </div>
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
              trafficFlowGeoJson={traffic?.flow_geojson || null}
              trafficIncidents={liveIncidents}
              enableTrafficTiles={traffic?.tile_layer_enabled}
              routeGeoJson={routeData?.primary_route?.geometry || null}
              activeLayers={{ ROADS: true, TRAFFIC: true, INCIDENTS: true }}
              heightClass="h-[500px]"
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
              activeLayers={{ TRAFFIC: true, INCIDENTS: true }}
              heightClass="h-[500px]"
            />
          )}

          <div className="surface-panel rounded-xl px-4 py-2.5 flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
            <span className="font-semibold text-white">Live TomTom Traffic Legend:</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1.5 bg-emerald-500 rounded" /> Free Flow</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1.5 bg-amber-500 rounded" /> Moderate Delay</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1.5 bg-red-500 rounded" /> Heavy Congestion / Closure</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-1.5 bg-cyan-400 rounded" /> OSRM Emergency Route</span>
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
              </div>
            )}
          </div>

          {corridorChartData.length > 0 && (
            <div className="surface-panel rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold text-white">Live Arterial Speed vs Free-Flow (km/h)</h3>
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={corridorChartData} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                    <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                    <Legend wrapperStyle={{ fontSize: "10px" }} />
                    <Bar dataKey="current" name="Live km/h" fill="#22d3ee" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="freeFlow" name="Free-Flow" fill="#334155" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {liveIncidents.length > 0 ? (
            <div className="surface-panel rounded-xl p-4 space-y-2">
              <h3 className="text-xs font-semibold text-white flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>TomTom Live Incidents ({liveIncidents.length})</span>
              </h3>
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
                {liveIncidents.slice(0, 8).map((ti, idx) => (
                  <div key={ti.id || idx} className="p-2 rounded bg-slate-900/80 border border-slate-800 space-y-0.5">
                    <div className="font-medium text-amber-300">{ti.description}</div>
                    {ti.from_road && (
                      <div className="text-slate-400 truncate">
                        {ti.from_road}{ti.to_road ? ` → ${ti.to_road}` : ""}
                      </div>
                    )}
                    {ti.delay_sec > 0 && (
                      <div className="text-red-300 font-mono">Delay: +{Math.round(ti.delay_sec / 60)} min</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            roadBreakdown.length > 0 && (
              <div className="surface-panel rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-semibold text-white">OSM Road Class Distribution</h3>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={roadBreakdown} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                      <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                      <YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} />
                      <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "11px" }} />
                      <Bar dataKey="segments" fill="#22d3ee" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
