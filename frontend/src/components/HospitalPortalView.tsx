"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, BedDouble, HeartPulse, Hospital, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchActiveIncidents, fetchRadiusIntel, updateIncidentStatus } from "@/lib/api";
import { CityMapLibre } from "./CityMapLibre";
import { LocationSelectorBar } from "./LocationSelectorBar";

export function HospitalPortalView() {
  const { user, location } = useAuth();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [selectedInc, setSelectedInc] = useState<any>(null);
  const [erBaysOpen, setErBaysOpen] = useState(8);
  const [icuBedsOpen, setIcuBedsOpen] = useState(4);
  const [traumaTeamReady, setTraumaTeamReady] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const authorized = Boolean(user && ["HOSPITAL", "CITY_OPERATOR", "ADMIN"].includes(user.role));

  const loadData = async () => {
    if (!authorized) return;
    try {
      const incRes = await fetchActiveIncidents();
      const filtered = (incRes.incidents || []).filter((i: any) =>
        ["Medical", "Road Accident", "Fire", "Chemical Hazard", "Building Collapse"].includes(i.category)
      );
      setIncidents(filtered);
      if (!selectedInc && filtered.length > 0) setSelectedInc(filtered[0]);
    } catch (e: any) {
      setError(e?.message || "Failed to load Hospital workspace");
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
        <h1 className="text-base font-semibold text-white">Hospital Emergency Desk — Access Restricted</h1>
        <p className="text-xs text-slate-400">Sign in with an authorized HOSPITAL account to manage trauma intake and ER capacity.</p>
        <Link href="/login?portal=department" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const handleAcknowledgeIntake = async (incId: string, status: string) => {
    try {
      const res = await updateIncidentStatus(incId, {
        status,
        note: `Hospital Intake Desk (${erBaysOpen} ER bays, ${icuBedsOpen} ICU beds)`,
      });
      setSelectedInc(res.incident);
      await loadData();
    } catch (e: any) {
      setError(e?.message || "Intake update failed");
    }
  };

  const mapLat = selectedInc?.latitude ?? location.lat;
  const mapLon = selectedInc?.longitude ?? location.lon;

  return (
    <div className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Hospital className="w-5 h-5 text-emerald-400" />
            <span>Hospital Emergency &amp; Trauma Intake Portal</span>
          </h1>
          <p className="text-xs text-slate-400">Incoming casualty notifications, ER/ICU bay management, and regional hospital map</p>
        </div>
        <button
          type="button"
          onClick={() => setTraumaTeamReady((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
            traumaTeamReady
              ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
              : "bg-amber-500/15 border-amber-500/40 text-amber-300"
          }`}
        >
          <HeartPulse className="w-3.5 h-3.5" />
          <span>{traumaTeamReady ? "Trauma Team: STANDBY READY" : "Trauma Team: AT CAPACITY"}</span>
        </button>
      </div>

      <LocationSelectorBar />

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

      {/* Operator-managed local ER Capacity Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="surface-panel rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400">Available ER Bays (Operator Input)</div>
            <div className="text-2xl font-bold text-white">{erBaysOpen}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setErBaysOpen((n) => Math.max(0, n - 1))} className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs">-</button>
            <button type="button" onClick={() => setErBaysOpen((n) => n + 1)} className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs">+</button>
          </div>
        </div>
        <div className="surface-panel rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400">Available ICU Beds (Operator Input)</div>
            <div className="text-2xl font-bold text-cyan-300">{icuBedsOpen}</div>
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setIcuBedsOpen((n) => Math.max(0, n - 1))} className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs">-</button>
            <button type="button" onClick={() => setIcuBedsOpen((n) => n + 1)} className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs">+</button>
          </div>
        </div>
        <div className="surface-panel rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400">Nearby Verified Hospitals (OSM)</div>
            <div className="text-2xl font-bold text-emerald-300">{(pois.HOSPITALS || []).length}</div>
          </div>
          <BedDouble className="w-6 h-6 text-emerald-400/70" />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8">
          <CityMapLibre
            lat={mapLat}
            lon={mapLon}
            pois={pois}
            incidents={incidents}
            activeLayers={{ HOSPITALS: true, EMERGENCY: true, PHARMACIES: true, INCIDENTS: true }}
            heightClass="h-[480px]"
            onSelectIncident={(inc) => setSelectedInc(inc)}
          />
        </div>
        <div className="xl:col-span-4 space-y-4">
          <div className="surface-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-400" />
              <span>Incoming Casualty &amp; Trauma Queue ({incidents.length})</span>
            </h2>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {incidents.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">No active medical/trauma alerts.</div>
              ) : (
                incidents.map((inc) => (
                  <div
                    key={inc.id}
                    onClick={() => setSelectedInc(inc)}
                    className={`p-3 rounded-xl border cursor-pointer space-y-2 ${
                      selectedInc?.id === inc.id ? "bg-emerald-500/10 border-emerald-500/40" : "bg-slate-900/70 border-slate-800"
                    }`}
                  >
                    <div className="flex justify-between text-xs">
                      <span className="font-mono text-emerald-300">{inc.tracking_id}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px]">{inc.severity}</span>
                    </div>
                    <div className="text-xs text-slate-200 font-medium">{inc.title}</div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAcknowledgeIntake(inc.id, "VERIFIED");
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] text-emerald-200"
                      >
                        Prepare Trauma Bay
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAcknowledgeIntake(inc.id, "RESOLVED");
                        }}
                        className="px-2.5 py-1 rounded bg-slate-800 text-[10px] text-slate-300"
                      >
                        Patient Admitted
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="surface-panel rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-semibold text-white">Nearby Hospitals &amp; ERs (OSM)</h3>
            <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
              {(pois.HOSPITALS || []).slice(0, 6).map((h: any) => (
                <div key={h.id} className="flex justify-between p-2 rounded bg-slate-900/70 border border-slate-800">
                  <span className="text-slate-200 truncate pr-2">{h.name}</span>
                  <span className="text-emerald-300 font-mono shrink-0">{h.distance_km} km</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
