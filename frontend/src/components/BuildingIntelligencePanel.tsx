"use client";

import React from "react";
import {
  Activity,
  Building2,
  Compass,
  Flame,
  Hospital,
  MapPin,
  Navigation,
  Phone,
  Clock,
  RotateCw,
  ShieldCheck,
  Siren,
  X,
} from "lucide-react";

export interface SelectedBuildingTarget {
  id?: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  address?: string | null;
  phone?: string | null;
  opening_hours?: string | null;
  height_m?: number | null;
  height_source?: string | null;
  capacity?: string | null;
  source?: string | null;
  fetched_at?: string | null;
}

export type AmbulancePhase = "IDLE" | "DISPATCHED" | "EN_ROUTE" | "ARRIVING" | "AT_HOSPITAL" | "COMPLETED";

interface BuildingIntelligencePanelProps {
  target: SelectedBuildingTarget | null;
  geometryQuality: string;
  ambulancePhase: AmbulancePhase;
  ambulanceRouteMeta?: { distance_km?: number; duration_min?: number; origin?: string } | null;
  fireSimActive: boolean;
  orbitActive: boolean;
  onClose: () => void;
  onFocus3D: () => void;
  onToggleOrbit: () => void;
  onSimulateAmbulanceToHospital: () => void;
  onToggleFireSim: () => void;
  onTriggerHazardMode?: (mode: "FLOOD" | "EARTHQUAKE" | "COLLAPSE" | "ACCIDENT" | null) => void;
}

export function BuildingIntelligencePanel({
  target,
  geometryQuality,
  ambulancePhase,
  ambulanceRouteMeta,
  fireSimActive,
  orbitActive,
  onClose,
  onFocus3D,
  onToggleOrbit,
  onSimulateAmbulanceToHospital,
  onToggleFireSim,
  onTriggerHazardMode,
}: BuildingIntelligencePanelProps) {
  if (!target) return null;

  const isHospital =
    target.category.toUpperCase().includes("HOSPITAL") ||
    target.category.toUpperCase().includes("EMERGENCY") ||
    target.name.toLowerCase().includes("hospital");

  const stages: AmbulancePhase[] = ["DISPATCHED", "EN_ROUTE", "ARRIVING", "AT_HOSPITAL", "COMPLETED"];

  return (
    <div className="surface-elevated rounded-2xl p-4 space-y-3 border border-cyan-500/35 shadow-2xl text-xs max-h-full overflow-y-auto">
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2.5">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-semibold uppercase tracking-wider">
            {isHospital ? <Hospital className="w-3 h-3" /> : <Building2 className="w-3 h-3" />}
            <span>{isHospital ? "Hospital Intelligence" : "Building Intelligence"}</span>
          </div>
          <h3 className="text-sm font-bold text-white leading-snug break-words">{target.name}</h3>
          <div className="text-[11px] text-slate-400 font-mono">
            {target.latitude.toFixed(5)}, {target.longitude.toFixed(5)}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white shrink-0"
          title="Close Building Intelligence"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Verified Metadata Grid (Never fabricated) */}
      <div className="space-y-2 text-[11px]">
        <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-1.5">
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Facility Type</span>
            <span className="text-slate-100 font-medium">{target.category.replace(/_/g, " ")}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">Verified Address</span>
            <span className="text-slate-200 text-right max-w-[190px] break-words">
              {target.address || "Verified via OSM Coordinates"}
            </span>
          </div>
          {isHospital && (
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Bed / ER Capacity</span>
              <span className="text-amber-300 font-mono font-semibold">
                {target.capacity || "UNKNOWN (Not Published)"}
              </span>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <span className="text-slate-400">3D Geometry</span>
            <span className="text-cyan-300 text-right max-w-[190px]">{geometryQuality}</span>
          </div>
          {target.height_m ? (
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Structure Height</span>
              <span className="text-slate-200 font-mono">
                {target.height_m}m ({target.height_source || "OSM tag"})
              </span>
            </div>
          ) : (
            <div className="flex justify-between gap-2">
              <span className="text-slate-400">Structure Height</span>
              <span className="text-slate-400 font-mono">UNKNOWN (2D Footprint)</span>
            </div>
          )}
          {target.phone && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1"><Phone className="w-3 h-3" /> Phone</span>
              <span className="text-slate-200 font-mono">{target.phone}</span>
            </div>
          )}
          {target.opening_hours && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" /> Hours</span>
              <span className="text-slate-200 text-right">{target.opening_hours}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80 text-[10px]">
            <span className="text-slate-500 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              {target.source || "OpenStreetMap Overpass"}
            </span>
            <span className="text-emerald-300 font-mono">VERIFIED COORDS</span>
          </div>
        </div>
      </div>

      {/* 3D Camera & Inspection Controls */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onFocus3D}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-semibold text-[11px]"
        >
          <Compass className="w-3.5 h-3.5" />
          <span>Inspect in 3D</span>
        </button>
        <button
          type="button"
          onClick={onToggleOrbit}
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border text-[11px] font-medium ${
            orbitActive
              ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-200"
              : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200"
          }`}
        >
          <RotateCw className={`w-3.5 h-3.5 ${orbitActive ? "animate-spin" : ""}`} />
          <span>{orbitActive ? "Stop Orbit" : "Orbit Building"}</span>
        </button>
      </div>

      {/* Location-Specific Emergency 3D Animations */}
      <div className="space-y-2 pt-1 border-t border-slate-800">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Location-Specific 3D Simulations
        </div>

        {isHospital && (
          <div className="space-y-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                <Siren className="w-3.5 h-3.5" />
                <span>Hospital Emergency Intake Sim</span>
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-mono">
                SIMULATED
              </span>
            </div>
            <button
              type="button"
              onClick={onSimulateAmbulanceToHospital}
              className="w-full py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px] inline-flex items-center justify-center gap-1.5"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>
                {ambulancePhase === "IDLE" || ambulancePhase === "COMPLETED"
                  ? "Simulate Demo Ambulance → Hospital"
                  : `Ambulance: ${ambulancePhase.replace("_", " ")}`}
              </span>
            </button>

            {ambulancePhase !== "IDLE" && (
              <div className="space-y-1.5 pt-1">
                {ambulanceRouteMeta && (
                  <div className="text-[10px] text-slate-300 flex justify-between">
                    <span>OSRM Approach ({ambulanceRouteMeta.origin || "Nearby Road"})</span>
                    <span className="font-mono text-emerald-300">
                      {ambulanceRouteMeta.distance_km} km · {ambulanceRouteMeta.duration_min} min
                    </span>
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  {stages.map((st) => (
                    <span
                      key={st}
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono border ${
                        ambulancePhase === st
                          ? "bg-emerald-500 text-slate-950 border-emerald-400 font-bold"
                          : "bg-slate-950 border-slate-800 text-slate-400"
                      }`}
                    >
                      {st}
                    </span>
                  ))}
                </div>
                <div className="text-[10px] text-amber-200/90">
                  {ambulancePhase === "AT_HOSPITAL" || ambulancePhase === "COMPLETED"
                    ? "Hospital Intake: Trauma team alerted · Emergency bay handover ready (SIMULATED)"
                    : "Vehicle GPS unavailable — animated along verified OSRM road route (SIMULATED)"}
                </div>
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onToggleFireSim}
          className={`w-full py-2 rounded-lg font-semibold text-[11px] inline-flex items-center justify-center gap-1.5 border ${
            fireSimActive
              ? "bg-orange-600 border-orange-500 text-white"
              : "bg-orange-500/15 hover:bg-orange-500/25 border-orange-500/40 text-orange-200"
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          <span>{fireSimActive ? "Stop Anchored 3D Fire & Smoke" : "Simulate Building Fire & Smoke Plume"}</span>
        </button>

        {onTriggerHazardMode && (
          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
            <button
              type="button"
              onClick={() => onTriggerHazardMode("ACCIDENT")}
              className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
            >
              Road Accident Sim
            </button>
            <button
              type="button"
              onClick={() => onTriggerHazardMode("FLOOD")}
              className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
            >
              Flood Depth Sim
            </button>
            <button
              type="button"
              onClick={() => onTriggerHazardMode("EARTHQUAKE")}
              className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
            >
              Seismic Wave Sim
            </button>
            <button
              type="button"
              onClick={() => onTriggerHazardMode("COLLAPSE")}
              className="px-2 py-1.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300"
            >
              Building Collapse Sim
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
