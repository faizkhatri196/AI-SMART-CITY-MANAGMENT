"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Ban, Navigation, Radio, Shield, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchActiveIncidents, fetchRadiusIntel, fetchResources, fetchRoadNetwork, fetchRoute, updateIncidentStatus } from "@/lib/api";
import { CityMapLibre } from "./CityMapLibre";
import { LocationSelectorBar } from "./LocationSelectorBar";

const POLICE_STATUSES = ["REPORTED", "UNDER_REVIEW", "VERIFIED", "DISPATCHED", "RESPONDING", "ON_SCENE", "RESOLVED", "ESCALATED"];

export function PolicePortalView() {
  const { user, location } = useAuth();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [roadsGeo, setRoadsGeo] = useState<any>(null);
  const [routeGeo, setRouteGeo] = useState<any>(null);
  const [routeMeta, setRouteMeta] = useState<any>(null);
  const [selectedInc, setSelectedInc] = useState<any>(null);
  const [selectedUnit, setSelectedUnit] = useState("");
  const [roadClosures, setRoadClosures] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);

  const authorized = Boolean(user && ["POLICE", "CITY_OPERATOR", "ADMIN"].includes(user.role));

  const loadData = async () => {
    if (!authorized) return;
    try {
      const [incRes, resRes] = await Promise.all([fetchActiveIncidents(), fetchResources()]);
      const filtered = (incRes.incidents || []).filter((i: any) =>
        ["Road Accident", "Public Safety", "Other", "Fire"].includes(i.category)
      );
      setIncidents(filtered);
      if (!selectedInc && filtered.length > 0) setSelectedInc(filtered[0]);
      setResources((resRes.resources || []).filter((r: any) => r.department?.toLowerCase().includes("police") || r.unit_type?.toLowerCase().includes("patrol")));
    } catch (e: any) {
      setError(e?.message || "Failed to load Police workspace");
    }
  };

  useEffect(() => {
    loadData();
  }, [authorized]);

  useEffect(() => {
    const lat = selectedInc?.latitude ?? location.lat;
    const lon = selectedInc?.longitude ?? location.lon;
    if (lat !== null && lon !== null) {
      fetchRadiusIntel(lat, lon, 5.0, "POLICE").then((r) => setPois(r.categories || {})).catch(() => {});
      fetchRoadNetwork(lat, lon, 2.5).then((r) => setRoadsGeo(r.geojson)).catch(() => {});
    }
  }, [selectedInc?.id, location.lat, location.lon]);

  if (!authorized) {
    return (
      <div className="max-w-lg mx-auto mt-10 surface-panel rounded-xl p-6 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h1 className="text-base font-semibold text-white">Police &amp; Public Safety Portal — Access Restricted</h1>
        <p className="text-xs text-slate-400">Sign in with an authorized POLICE account to access patrol and road-closure workflows.</p>
        <Link href="/login?portal=department" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const handleTransition = async (incId: string, status: string) => {
    try {
      const res = await updateIncidentStatus(incId, { status, resource_id: selectedUnit || undefined });
      setSelectedInc(res.incident);
      await loadData();
    } catch (e: any) {
      setError(e?.message || "Status update failed");
    }
  };

  const handlePatrolRoute = async () => {
    const tLat = selectedInc?.latitude ?? location.lat;
    const tLon = selectedInc?.longitude ?? location.lon;
    const station = (pois.POLICE || [])[0];
    if (tLat === null || tLon === null || !station) {
      setError("Need an incident/location and a nearby police station to calculate patrol route.");
      return;
    }
    try {
      const r = await fetchRoute(station.latitude, station.longitude, tLat, tLon, "driving");
      if (r.primary_route) {
        setRouteGeo(r.primary_route.geometry);
        setRouteMeta({ from: station.name, ...r.primary_route });
      }
    } catch (e: any) {
      setError(e?.message || "Route failed");
    }
  };

  const mapLat = selectedInc?.latitude ?? location.lat;
  const mapLon = selectedInc?.longitude ?? location.lon;
  const isClosureActive = selectedInc ? Boolean(roadClosures[selectedInc.id]) : false;

  return (
    <div className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-400" />
            <span>Police Command &amp; Road Management</span>
          </h1>
          <p className="text-xs text-slate-400">Patrol dispatch, perimeter road closures, and public safety incident control</p>
        </div>
        <div className="flex items-center gap-2">
          {selectedInc && (
            <button
              type="button"
              onClick={() => setRoadClosures((prev) => ({ ...prev, [selectedInc.id]: !prev[selectedInc.id] }))}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
                isClosureActive
                  ? "bg-red-500/20 border-red-500/50 text-red-200"
                  : "bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
              }`}
            >
              <Ban className="w-3.5 h-3.5" />
              <span>{isClosureActive ? "Road Closure Active (500m)" : "Activate Road Closure"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handlePatrolRoute}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500/15 border border-blue-500/35 text-xs text-blue-200"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>Patrol Route</span>
          </button>
        </div>
      </div>

      <LocationSelectorBar />

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {routeMeta && (
        <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-blue-200 flex flex-wrap justify-between gap-2">
          <span>Patrol Route from <b>{routeMeta.from}</b></span>
          <span>{routeMeta.distance_km} km · ~{routeMeta.duration_min} min (OSRM)</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <CityMapLibre
            lat={mapLat}
            lon={mapLon}
            pois={pois}
            incidents={incidents}
            roadsGeoJson={roadsGeo}
            routeGeoJson={routeGeo}
            activeLayers={{ ROADS: true, TRAFFIC: true, POLICE: true, INCIDENTS: true }}
            heightClass="h-[520px]"
            onSelectIncident={(inc) => setSelectedInc(inc)}
          />
        </div>

        <div className="xl:col-span-4 space-y-4">
          <div className="surface-panel rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Public Safety &amp; Road Incidents ({incidents.length})</h2>
              <span className="text-[10px] px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 flex items-center gap-1">
                <Radio className="w-3 h-3" /> Police Queue
              </span>
            </div>

            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
            >
              <option value="">Select Patrol Unit (optional)</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.unit_name} ({r.status})
                </option>
              ))}
            </select>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {incidents.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">No active police/road incidents.</div>
              ) : (
                incidents.map((inc) => (
                  <div
                    key={inc.id}
                    onClick={() => setSelectedInc(inc)}
                    className={`p-3 rounded-xl border cursor-pointer space-y-2 ${
                      selectedInc?.id === inc.id ? "bg-blue-500/10 border-blue-500/40" : "bg-slate-900/70 border-slate-800"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-blue-300">{inc.tracking_id}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px]">{inc.status}</span>
                    </div>
                    <div className="text-xs text-slate-200 font-medium">{inc.title}</div>
                    <div className="flex flex-wrap gap-1 pt-1">
                      {POLICE_STATUSES.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTransition(inc.id, st);
                          }}
                          className={`px-2 py-0.5 rounded text-[10px] border ${
                            inc.status === st
                              ? "bg-blue-500 text-slate-950 border-blue-400 font-semibold"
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

          <div className="surface-panel rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-semibold text-white">Nearby Police Stations (OSM)</h3>
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
              {(pois.POLICE || []).length === 0 ? (
                <div className="text-slate-500">No stations loaded for current radius.</div>
              ) : (
                (pois.POLICE || []).slice(0, 6).map((p: any) => (
                  <div key={p.id} className="flex justify-between p-2 rounded bg-slate-900/70 border border-slate-800">
                    <span className="text-slate-200 truncate pr-2">{p.name}</span>
                    <span className="text-blue-300 font-mono shrink-0">{p.distance_km} km</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
