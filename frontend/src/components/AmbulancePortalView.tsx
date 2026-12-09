"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Navigation, ShieldAlert, Siren } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchActiveIncidents, fetchRadiusIntel, fetchResources, fetchRoute, updateIncidentStatus } from "@/lib/api";
import { CityMapLibre } from "./CityMapLibre";
import { LocationSelectorBar } from "./LocationSelectorBar";

const EMS_STATUSES = ["DISPATCHED", "RESPONDING", "ON_SCENE", "RESOLVED"];

export function AmbulancePortalView() {
  const { user, location } = useAuth();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [selectedInc, setSelectedInc] = useState<any>(null);
  const [selectedUnit, setSelectedUnit] = useState("");
  const [routeGeo, setRouteGeo] = useState<any>(null);
  const [routeMeta, setRouteMeta] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  const authorized = Boolean(user && ["AMBULANCE_EMS", "CITY_OPERATOR", "ADMIN"].includes(user.role));

  const loadData = async () => {
    if (!authorized) return;
    try {
      const [incRes, resRes] = await Promise.all([fetchActiveIncidents(), fetchResources()]);
      const filtered = (incRes.incidents || []).filter((i: any) =>
        ["Medical", "Road Accident", "Fire"].includes(i.category)
      );
      setIncidents(filtered);
      if (!selectedInc && filtered.length > 0) setSelectedInc(filtered[0]);
      setResources((resRes.resources || []).filter((r: any) => r.department?.toLowerCase().includes("ems") || r.department?.toLowerCase().includes("ambulance") || r.unit_type?.toLowerCase().includes("ambulance")));
    } catch (e: any) {
      setError(e?.message || "Failed to load Ambulance/EMS workspace");
    }
  };

  useEffect(() => {
    loadData();
  }, [authorized]);

  useEffect(() => {
    const lat = selectedInc?.latitude ?? location.lat;
    const lon = selectedInc?.longitude ?? location.lon;
    if (lat !== null && lon !== null) {
      fetchRadiusIntel(lat, lon, 6.0, "ALL").then((r) => setPois(r.categories || {})).catch(() => {});
    }
  }, [selectedInc?.id, location.lat, location.lon]);

  if (!authorized) {
    return (
      <div className="max-w-lg mx-auto mt-10 surface-panel rounded-xl p-6 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h1 className="text-base font-semibold text-white">Ambulance &amp; EMS Dispatch — Access Restricted</h1>
        <p className="text-xs text-slate-400">Sign in with an authorized AMBULANCE_EMS account to access dispatch and hospital routing.</p>
        <Link href="/login?portal=department" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const handleRouteToHospital = async () => {
    const iLat = selectedInc?.latitude ?? location.lat;
    const iLon = selectedInc?.longitude ?? location.lon;
    const hospital = (pois.HOSPITALS || [])[0] || (pois.EMERGENCY || [])[0];
    if (iLat === null || iLon === null || !hospital) {
      setError("Need an incident/location and a nearby hospital to calculate EMS transport route.");
      return;
    }
    try {
      const r = await fetchRoute(iLat, iLon, hospital.latitude, hospital.longitude, "driving");
      if (r.primary_route) {
        setRouteGeo(r.primary_route.geometry);
        setRouteMeta({ to: hospital.name, ...r.primary_route });
      }
    } catch (e: any) {
      setError(e?.message || "Hospital route calculation failed");
    }
  };

  const handleTransition = async (incId: string, status: string) => {
    try {
      const res = await updateIncidentStatus(incId, { status, resource_id: selectedUnit || undefined });
      setSelectedInc(res.incident);
      await loadData();
    } catch (e: any) {
      setError(e?.message || "Update failed");
    }
  };

  const mapLat = selectedInc?.latitude ?? location.lat;
  const mapLon = selectedInc?.longitude ?? location.lon;

  return (
    <div className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Siren className="w-5 h-5 text-rose-400" />
            <span>Ambulance &amp; EMS Rapid Dispatch Portal</span>
          </h1>
          <p className="text-xs text-slate-400">Assigned emergency calls, OSRM incident-to-hospital transport routing, and field status</p>
        </div>
        <button
          type="button"
          onClick={handleRouteToHospital}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200 font-medium"
        >
          <Navigation className="w-3.5 h-3.5" />
          <span>Route Incident → Nearest Hospital</span>
        </button>
      </div>

      <LocationSelectorBar />

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

      {routeMeta && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 flex flex-wrap justify-between gap-2">
          <span>EMS Transport Route to <b>{routeMeta.to}</b></span>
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
            routeGeoJson={routeGeo}
            activeLayers={{ HOSPITALS: true, EMERGENCY: true, INCIDENTS: true, ROADS: true }}
            heightClass="h-[520px]"
            onSelectIncident={(inc) => setSelectedInc(inc)}
          />
        </div>

        <div className="xl:col-span-4 space-y-4">
          <div className="surface-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white">EMS Dispatch Queue ({incidents.length})</h2>
            <select
              value={selectedUnit}
              onChange={(e) => setSelectedUnit(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200"
            >
              <option value="">Select Ambulance Unit (optional)</option>
              {resources.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.unit_name} ({r.status})
                </option>
              ))}
            </select>

            <div className="space-y-2 max-h-80 overflow-y-auto">
              {incidents.map((inc) => (
                <div
                  key={inc.id}
                  onClick={() => setSelectedInc(inc)}
                  className={`p-3 rounded-xl border cursor-pointer space-y-2 ${
                    selectedInc?.id === inc.id ? "bg-rose-500/10 border-rose-500/40" : "bg-slate-900/70 border-slate-800"
                  }`}
                >
                  <div className="flex justify-between text-xs">
                    <span className="font-mono text-rose-300">{inc.tracking_id}</span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px]">{inc.status}</span>
                  </div>
                  <div className="text-xs text-slate-200 font-medium">{inc.title}</div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {EMS_STATUSES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTransition(inc.id, st);
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] border ${
                          inc.status === st
                            ? "bg-rose-500 text-white border-rose-400 font-semibold"
                            : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
