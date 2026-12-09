"use client";

import React, { useState } from "react";
import { Crosshair, Search, MapPin, Loader2, AlertCircle } from "lucide-react";
import { detectLocation, searchLocations } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function LocationSelectorBar({ onLocationChanged }: { onLocationChanged?: (lat: number, lon: number) => void }) {
  const { location, setLocationState } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [searching, setSearching] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const applyCoordinates = async (
    lat: number,
    lon: number,
    source: "GPS" | "MANUAL" | "MAP_PICKER",
    accuracy: number | null = null
  ) => {
    try {
      const details = await detectLocation(lat, lon, accuracy ?? undefined);
      setLocationState({
        lat,
        lon,
        accuracy,
        city: details.city || details.locality || "Selected Location",
        address: details.current_address || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        source,
      });
      onLocationChanged?.(lat, lon);
    } catch {
      setLocationState({
        lat,
        lon,
        accuracy,
        city: "Selected Coordinates",
        address: `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
        source,
      });
      onLocationChanged?.(lat, lon);
    }
  };

  const handleUseGPS = () => {
    setGpsError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError("Browser geolocation is not supported on this device. Use manual search below.");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGpsLoading(false);
        await applyCoordinates(pos.coords.latitude, pos.coords.longitude, "GPS", pos.coords.accuracy);
      },
      (err) => {
        setGpsLoading(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsError("Location permission denied. Please search and select a city manually.");
        } else {
          setGpsError("Unable to acquire GPS fix. Please select a city manually.");
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setGpsError(null);
    try {
      const res = await searchLocations(query.trim());
      setResults(res.results || []);
    } catch (err: any) {
      setGpsError(err.message || "Search failed");
    } finally {
      setSearching(false);
    }
  };

  return (
    <div className="surface-panel rounded-xl p-3 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <MapPin className="w-4 h-4 text-cyanGlow shrink-0" />
          {location.lat !== null && location.lon !== null ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-white">{location.city || "Active Area"}</span>
              <span className="text-slate-400 font-mono text-[11px]">
                {location.lat.toFixed(4)}, {location.lon.toFixed(4)}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] font-mono">
                {location.source}
                {location.accuracy ? ` (±${Math.round(location.accuracy)}m)` : ""}
              </span>
            </div>
          ) : (
            <span className="text-amber-300 font-medium">
              No location selected — grant GPS permission or search for a city
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleUseGPS}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-xs font-medium transition-colors"
          >
            {gpsLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Crosshair className="w-3.5 h-3.5" />}
            <span>Use My GPS</span>
          </button>

          <form onSubmit={handleSearch} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search city or address..."
                className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/70 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-48 sm:w-64"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-medium border border-slate-700"
            >
              {searching ? "..." : "Find"}
            </button>
          </form>
        </div>
      </div>

      {gpsError && (
        <div className="flex items-center gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{gpsError}</span>
        </div>
      )}

      {results.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-800">
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setResults([]);
                setQuery("");
                applyCoordinates(r.latitude, r.longitude, "MANUAL");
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
