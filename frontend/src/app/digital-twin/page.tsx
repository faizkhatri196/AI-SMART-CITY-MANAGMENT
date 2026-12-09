"use client";

import React, { useEffect, useState } from "react";
import { Box } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchRadiusIntel } from "@/lib/api";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre } from "@/components/CityMapLibre";
import { StatusBadge } from "@/components/StatusBadge";

export default function DigitalTwinPage() {
  const { location } = useAuth();
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [status, setStatus] = useState("UNAVAILABLE");

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      fetchRadiusIntel(location.lat, location.lon, 5.0, "ALL")
        .then((res) => {
          setPois(res.categories || {});
          setStatus(res.pois_status || "LIVE");
        })
        .catch(() => setStatus("UNAVAILABLE"));
    }
  }, [location.lat, location.lon]);

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Box className="w-5 h-5 text-purple-400" />
            <span>3D Geospatial Digital Twin</span>
          </h1>
          <p className="text-xs text-slate-400">
            Real-world extruded OSM building geometry, roads, and verified emergency infrastructure
          </p>
        </div>
        <StatusBadge status={status} label="3D Tiles & POIs" />
      </div>

      <LocationSelectorBar />

      <CityMapLibre
        lat={location.lat}
        lon={location.lon}
        pois={pois}
        initial3D={true}
        heightClass="h-[600px]"
      />
    </div>
  );
}
