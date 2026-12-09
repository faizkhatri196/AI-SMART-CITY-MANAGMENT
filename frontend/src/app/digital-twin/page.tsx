"use client";

import React, { useEffect, useState } from "react";
import { Box } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchRadiusIntel } from "@/lib/api";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { CityMapLibre } from "@/components/CityMapLibre";
import { StatusBadge } from "@/components/StatusBadge";

export default function DigitalTwinPage() {
  const { location } = useAuth();
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [quakes, setQuakes] = useState<any[]>([]);
  const [status, setStatus] = useState("UNAVAILABLE");
  const [engine, setEngine] = useState<"CESIUM" | "MAPLIBRE">("CESIUM");

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      fetchRadiusIntel(location.lat, location.lon, 5.0, "ALL")
        .then((res) => {
          setPois(res.categories || {});
          setQuakes(res.earthquakes?.events || []);
          setStatus(res.pois_status || "LIVE");
        })
        .catch(() => setStatus("UNAVAILABLE"));
    }
  }, [location.lat, location.lon]);

  return (
    <div className="space-y-3 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Box className="w-5 h-5 text-purple-400" />
            <span>3D Geospatial Digital Twin</span>
          </h1>
          <p className="text-xs text-slate-400">
            CesiumJS 3D Earth/globe with satellite imagery, optional Photorealistic 3D Tiles, and MapLibre 3D vector mode
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setEngine("CESIUM")}
              className={`px-2.5 py-1 rounded ${engine === "CESIUM" ? "bg-purple-600/80 text-white" : "text-slate-400"}`}
            >
              CesiumJS 3D
            </button>
            <button
              type="button"
              onClick={() => setEngine("MAPLIBRE")}
              className={`px-2.5 py-1 rounded ${engine === "MAPLIBRE" ? "bg-cyan-600/80 text-white" : "text-slate-400"}`}
            >
              Vector 3D
            </button>
          </div>
          <StatusBadge status={status} label="OSM POIs" />
        </div>
      </div>

      <LocationSelectorBar />

      {engine === "CESIUM" ? (
        <CesiumGlobe3D
          lat={location.lat}
          lon={location.lon}
          pois={pois}
          earthquakes={quakes}
          heightClass="h-[600px]"
        />
      ) : (
        <CityMapLibre
          lat={location.lat}
          lon={location.lon}
          pois={pois}
          earthquakes={quakes}
          initial3D={true}
          heightClass="h-[600px]"
        />
      )}
    </div>
  );
}
