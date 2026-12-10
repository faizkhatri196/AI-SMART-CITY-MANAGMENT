"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Flame, Navigation, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  fetchActiveIncidents,
  fetchBuildings,
  fetchRadiusIntel,
  fetchResources,
  fetchRoute,
  updateIncidentStatus,
} from "@/lib/api";
import { CityMapLibre } from "./CityMapLibre";
import { CesiumGlobe3D } from "./CesiumGlobe3D";
import { LocationSelectorBar } from "./LocationSelectorBar";

const LIFECYCLE = [
  "REPORTED",
  "UNDER_REVIEW",
  "VERIFIED",
  "DISPATCHED",
  "RESPONDING",
  "ON_SCENE",
  "CONTAINED",
  "RESOLVED",
  "ESCALATED",
  "REJECTED",
  "CANCELLED",
];

interface DepartmentPortalViewProps {
  title: string;
  subtitle: string;
  allowedRoles: string[];
  categoryFilter?: string[];
  poiFocus: string[];
  enableFire3D?: boolean;
}

export function DepartmentPortalView({
  title,
  subtitle,
  allowedRoles,
  categoryFilter,
  poiFocus,
  enableFire3D = false,
}: DepartmentPortalViewProps) {
  const { user, location } = useAuth();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [buildingsGeoJson, setBuildingsGeoJson] = useState<any>(null);
  const [selectedInc, setSelectedInc] = useState<any>(null);
  const [viewEngine, setViewEngine] = useState<"2D" | "3D">(enableFire3D ? "3D" : "2D");
  const [routeGeo, setRouteGeo] = useState<any>(null);
  const [routeMeta, setRouteMeta] = useState<any>(null);
  const [selectedUnit, setSelectedUnit] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const authorized = Boolean(user && (allowedRoles.includes(user.role) || user.role === "ADMIN" || user.role === "CITY_OPERATOR"));

  const loadWorkspace = async () => {
    if (!authorized) return;
    try {
      const [incRes, resRes] = await Promise.all([fetchActiveIncidents(), fetchResources()]);
      const all = incRes.incidents || [];
      const filtered = categoryFilter?.length
        ? all.filter((i: any) => categoryFilter.includes(i.category))
        : all;
      setIncidents(filtered);
      if (!selectedInc && filtered.length > 0) setSelectedInc(filtered[0]);
      setResources(resRes.resources || []);
    } catch (err: any) {
      setError(err?.message || "Failed to load department workspace");
    }
  };

  useEffect(() => {
    loadWorkspace();
  }, [authorized]);

  useEffect(() => {
    const lat = selectedInc?.latitude ?? location.lat;
    const lon = selectedInc?.longitude ?? location.lon;
    if (lat !== null && lon !== null) {
      fetchRadiusIntel(lat, lon, 5.0, "ALL")
        .then((res) => setPois(res.categories || {}))
        .catch(() => {});
      fetchBuildings(lat, lon, 380)
        .then((res) => setBuildingsGeoJson(res.geojson))
        .catch(() => {});
    }
  }, [selectedInc?.id, location.lat, location.lon]);

  if (!authorized) {
    return (
      <div className="max-w-lg mx-auto mt-10 surface-panel rounded-xl p-6 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h1 className="text-base font-semibold text-white">{title} — Access Restricted</h1>
        <p className="text-xs text-slate-400">
          Sign in with an authorized {allowedRoles.join(" / ")} account to access this department portal.
        </p>
        <Link href="/login" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const handleTransition = async (incId: string, newStatus: string) => {
    try {
      const res = await updateIncidentStatus(incId, {
        status: newStatus,
        resource_id: selectedUnit || undefined,
      });
      setSelectedInc(res.incident);
      await loadWorkspace();
    } catch (err: any) {
      setError(err?.message || "Update failed");
    }
  };

  const handleRouteFromNearest = async () => {
    const targetLat = selectedInc?.latitude ?? location.lat;
    const targetLon = selectedInc?.longitude ?? location.lon;
    if (targetLat === null || targetLon === null) return;
    const firstKey = poiFocus.find((k) => (pois[k] || []).length > 0);
    const origin = firstKey ? pois[firstKey][0] : null;
    if (!origin) {
      setError("No nearby facility found to calculate route from.");
      return;
    }
    try {
      const r = await fetchRoute(origin.latitude, origin.longitude, targetLat, targetLon, "driving");
      if (r.primary_route) {
        setRouteGeo(r.primary_route.geometry);
        setRouteMeta({ from: origin.name, ...r.primary_route });
      }
    } catch (err: any) {
      setError(err?.message || "Route calculation failed");
    }
  };

  const mapLat = selectedInc?.latitude ?? location.lat;
  const mapLon = selectedInc?.longitude ?? location.lon;
  const fireSim =
    enableFire3D && mapLat !== null && mapLon !== null
      ? {
          lat: mapLat,
          lon: mapLon,
          label: selectedInc ? selectedInc.tracking_id : "Fire Response Drill",
          radiusMeters: 350,
        }
      : null;

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white">{title}</h1>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewEngine("2D")}
              className={`px-2.5 py-1 rounded ${viewEngine === "2D" ? "bg-cyan-600 text-white" : "text-slate-400"}`}
            >
              2D MapLibre
            </button>
            <button
              type="button"
              onClick={() => setViewEngine("3D")}
              className={`px-2.5 py-1 rounded ${viewEngine === "3D" ? "bg-purple-600 text-white" : "text-slate-400"}`}
            >
              3D CesiumJS
            </button>
          </div>
          {mapLat !== null && (
            <button
              type="button"
              onClick={handleRouteFromNearest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-xs text-cyan-300"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Calculate Dispatch Route</span>
            </button>
          )}
        </div>
      </div>

      <LocationSelectorBar />

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-2">
          {viewEngine === "3D" ? (
            <CesiumGlobe3D
              lat={mapLat}
              lon={mapLon}
              pois={pois}
              incidents={incidents}
              buildingsGeoJson={buildingsGeoJson}
              routeGeoJson={routeGeo}
              selectedEntity={
                selectedInc && mapLat !== null && mapLon !== null
                  ? {
                      id: selectedInc.id,
                      name: `${selectedInc.tracking_id} — ${selectedInc.title}`,
                      category: selectedInc.category || "Fire",
                      latitude: mapLat,
                      longitude: mapLon,
                    }
                  : null
              }
              fireSimulation={fireSim}
              heightClass="h-[500px]"
            />
          ) : (
            <CityMapLibre
              lat={mapLat}
              lon={mapLon}
              pois={pois}
              incidents={incidents}
              routeGeoJson={routeGeo}
              heightClass="h-[500px]"
              onSelectIncident={(inc) => setSelectedInc(inc)}
            />
          )}

          {routeMeta && (
            <div className="surface-panel rounded-xl p-3 text-xs flex justify-between">
              <span>
                OSRM Dispatch Route from <strong className="text-cyan-300">{routeMeta.from}</strong>:{" "}
                <strong className="text-white">{routeMeta.distance_km} km</strong> •{" "}
                <strong className="text-emerald-300">{routeMeta.duration_min} min</strong>
              </span>
              <button type="button" onClick={() => { setRouteGeo(null); setRouteMeta(null); }} className="text-slate-400">
                Clear
              </button>
            </div>
          )}
        </div>

        <div className="surface-panel rounded-xl p-4 space-y-3 max-h-[540px] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Department Incidents ({incidents.length})</h2>
            {enableFire3D && (
              <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-orange-500/20 text-orange-300">
                <Flame className="w-3 h-3" /> 3D Sim Ready
              </span>
            )}
          </div>

          <select
            value={selectedUnit}
            onChange={(e) => setSelectedUnit(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-200"
          >
            <option value="">Select unit to dispatch (optional)</option>
            {resources.filter((r) => r.status === "AVAILABLE").map((u) => (
              <option key={u.id} value={u.id}>
                {u.callsign} ({u.resource_type})
              </option>
            ))}
          </select>

          {incidents.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">No incidents assigned to this department.</div>
          ) : (
            incidents.map((inc) => (
              <div
                key={inc.id}
                onClick={() => setSelectedInc(inc)}
                className={`p-3 rounded-lg border text-xs space-y-2 cursor-pointer ${
                  selectedInc?.id === inc.id
                    ? "bg-slate-900 border-cyan-500/50"
                    : "bg-slate-900/70 border-slate-800"
                }`}
              >
                <div className="flex justify-between">
                  <span className="font-mono text-cyan-300 font-semibold">{inc.tracking_id}</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px]">{inc.status}</span>
                </div>
                <div className="text-white font-medium">{inc.title}</div>
                <div className="flex flex-wrap gap-1">
                  {LIFECYCLE.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={inc.status === st}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTransition(inc.id, st);
                      }}
                      className={`px-1.5 py-0.5 rounded text-[10px] border ${
                        inc.status === st
                          ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
