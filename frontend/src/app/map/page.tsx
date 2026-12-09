"use client";

import React, { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { fetchRadiusIntel, fetchRoute } from "@/lib/api";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre } from "@/components/CityMapLibre";
import { StatusBadge } from "@/components/StatusBadge";

export default function LiveMapPage() {
  const { location, setLocationState } = useAuth();
  const [pois, setPois] = useState<Record<string, any[]>>({});
  const [poisStatus, setPoisStatus] = useState("UNAVAILABLE");
  const [routeGeo, setRouteGeo] = useState<any>(null);
  const [routeMeta, setRouteMeta] = useState<any>(null);

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      fetchRadiusIntel(location.lat, location.lon, 8.0, "ALL")
        .then((res) => {
          setPois(res.categories || {});
          setPoisStatus(res.pois_status || "LIVE");
        })
        .catch(() => setPoisStatus("UNAVAILABLE"));
    }
  }, [location.lat, location.lon]);

  const handleMapClick = async (clickedLat: number, clickedLon: number) => {
    if (location.lat === null || location.lon === null) {
      setLocationState({
        lat: clickedLat,
        lon: clickedLon,
        accuracy: null,
        city: "Map Pin",
        address: `${clickedLat.toFixed(4)}, ${clickedLon.toFixed(4)}`,
        source: "MAP_PICKER",
        status: "MANUAL",
      });
      return;
    }
    try {
      const r = await fetchRoute(location.lat, location.lon, clickedLat, clickedLon, "driving");
      if (r.primary_route) {
        setRouteGeo(r.primary_route.geometry);
        setRouteMeta(r.primary_route);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">Live GIS Map &amp; Spatial Routing</h1>
          <p className="text-xs text-slate-400">
            Click anywhere on the map to calculate an OSRM route from your active position
          </p>
        </div>
        <StatusBadge status={poisStatus} label="Overpass POIs" />
      </div>

      <LocationSelectorBar />

      <CityMapLibre
        lat={location.lat}
        lon={location.lon}
        pois={pois}
        routeGeoJson={routeGeo}
        heightClass="h-[580px]"
        onMapClick={handleMapClick}
      />

      {routeMeta && (
        <div className="surface-panel rounded-xl p-3 text-xs flex items-center justify-between">
          <span>
            OSRM Driving Route: <strong className="text-white">{routeMeta.distance_km} km</strong> •{" "}
            <strong className="text-emerald-300">{routeMeta.duration_min} min</strong>
          </span>
          <button type="button" onClick={() => { setRouteGeo(null); setRouteMeta(null); }} className="text-slate-400 hover:text-white">
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
