"use client";

import React, { useState } from "react";
import { AlertCircle, Crosshair, Loader2, MapPin, Search } from "lucide-react";
import { detectLocation, searchLocations } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const STATUS_LABELS: Record<string, { text: string; cls: string }> = {
  DETECTING: { text: "Detecting GPS...", cls: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30" },
  PERMISSION_REQUIRED: { text: "Permission Required", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  DETECTED: { text: "GPS Live", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  DENIED: { text: "Permission Denied", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  UNAVAILABLE: { text: "GPS Unavailable", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  MANUAL: { text: "Manual Selection", cls: "bg-purple-500/15 text-purple-300 border-purple-500/30" },
  LAST_KNOWN: { text: "Last Known", cls: "bg-slate-700/60 text-slate-300 border-slate-600" },
};

export function LocationSelectorBar({
  compact = false,
  onLocationChanged,
}: {
  compact?: boolean;
  onLocationChanged?: (lat: number, lon: number) => void;
}) {
  const { location, setLocationState, requestBrowserGPS } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const applyManualCoordinates = async (lat: number, lon: number) => {
    try {
      const details = await detectLocation(lat, lon);
      setLocationState({
        lat,
        lon,
        accuracy: null,
        city: details.city || details.locality || "Selected Location",
        address: details.current_address || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
        country: details.country || "",
        source: "MANUAL",
        status: "MANUAL",
      });
    } catch {
      setLocationState({
        lat,
        lon,
        accuracy: null,
        city: "Selected Coordinates",
        address: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
        source: "MANUAL",
        status: "MANUAL",
      });
    }
    onLocationChanged?.(lat, lon);
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const res = await searchLocations(query.trim());
      const items = res.results || [];
      setResults(items);
      if (items.length === 0) {
        setSearchError(`No locations found matching "${query.trim()}".`);
      }
    } catch (err: any) {
      setSearchError(err.message || "Search failed");
    } finally {
      setSearching(false);
    }
  };

  const badge = STATUS_LABELS[location.status] || STATUS_LABELS.PERMISSION_REQUIRED;

  return (
    <div className={`${compact ? "" : "surface-panel rounded-xl p-3"} flex flex-col gap-2`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <MapPin className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium border shrink-0 ${badge.cls}`}>
            {badge.text}
          </span>
          {location.lat !== null && location.lon !== null ? (
            <div className="flex flex-wrap items-center gap-1.5 truncate">
              <span className="font-semibold text-white truncate">{location.city || "Active Area"}</span>
              <span className="text-slate-400 font-mono text-[11px]">
                {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
              </span>
              {location.source === "GPS" && location.accuracy !== null ? (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300 text-[10px] font-mono">
                  ±{Math.round(location.accuracy)}m GPS
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                  {location.source}
                </span>
              )}
            </div>
          ) : (
            <span className="text-amber-300 text-[11px]">
              Select a city or grant GPS permission
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => requestBrowserGPS()}
            disabled={location.status === "DETECTING"}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-300 text-xs font-medium transition-colors"
          >
            {location.status === "DETECTING" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" />
            )}
            <span>Detect GPS</span>
          </button>

          <form onSubmit={handleSearch} className="flex items-center gap-1 flex-1 sm:flex-initial min-w-[180px]">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search city or address..."
                className="pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-full sm:w-52"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-medium border border-slate-700 shrink-0"
            >
              {searching ? "..." : "Find"}
            </button>
          </form>
        </div>
      </div>

      {(location.errorMessage || searchError) && (
        <div className="flex items-center gap-2 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{searchError || location.errorMessage}</span>
        </div>
      )}

      {results.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800/80">
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setResults([]);
                setQuery("");
                applyManualCoordinates(r.latitude, r.longitude);
              }}
              className="text-left px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] text-slate-200 transition-colors"
            >
              <span className="font-medium text-cyan-300">{r.name}</span>
              {r.country ? <span className="text-slate-400 ml-1">({r.country})</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
