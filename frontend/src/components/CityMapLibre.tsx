"use client";

import React, { useEffect, useRef, useState } from "react";
import { Map, Marker, NavigationControl, Popup, ScaleControl } from "maplibre-gl";
import { Box, Layers, Maximize2, Minimize2 } from "lucide-react";

export interface MapPOI {
  id: string;
  name: string;
  category: string;
  latitude: number;
  longitude: number;
  distance_km?: number;
  direction?: string;
  opening_hours?: string | null;
  phone?: string | null;
  source?: string;
}

export interface MapIncident {
  id: string;
  tracking_id: string;
  title: string;
  category: string;
  severity: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
}

interface CityMapLibreProps {
  lat: number | null;
  lon: number | null;
  pois?: Record<string, MapPOI[]>;
  incidents?: MapIncident[];
  routeGeoJson?: any;
  activeLayers?: Record<string, boolean>;
  initial3D?: boolean;
  heightClass?: string;
  onMapClick?: (lat: number, lon: number) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  HOSPITALS: "#ef4444",
  EMERGENCY: "#f97316",
  PHARMACIES: "#10b981",
  POLICE: "#3b82f6",
  FIRE_STATIONS: "#f59e0b",
  SHELTERS: "#8b5cf6",
  EV_CHARGING: "#22d3ee",
  TRANSIT: "#06b6d4",
  PARKING: "#64748b",
};

export function CityMapLibre({
  lat,
  lon,
  pois = {},
  incidents = [],
  routeGeoJson = null,
  activeLayers,
  initial3D = false,
  heightClass = "h-[460px]",
  onMapClick,
}: CityMapLibreProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [is3D, setIs3D] = useState(initial3D);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Initialize MapLibre once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [lon ?? 0, lat ?? 20],
      zoom: lat !== null && lon !== null ? (initial3D ? 15.2 : 13.5) : 1.8,
      pitch: initial3D ? 55 : 0,
      bearing: initial3D ? -15 : 0,
    });

    map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");

    map.on("load", () => {
      // Add 3D extruded buildings layer if vector source supports 'building'
      const style = map.getStyle();
      const sources = style?.sources || {};
      const vectorSourceKey = Object.keys(sources).find((k) => sources[k].type === "vector");
      if (vectorSourceKey && !map.getLayer("cityverse-3d-buildings")) {
        try {
          map.addLayer({
            id: "cityverse-3d-buildings",
            source: vectorSourceKey,
            "source-layer": "building",
            type: "fill-extrusion",
            minzoom: 14,
            paint: {
              "fill-extrusion-color": "#1e293b",
              "fill-extrusion-height": ["coalesce", ["get", "render_height"], 12],
              "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
              "fill-extrusion-opacity": 0.78,
            },
          });
        } catch {
          // Style may not have 'building' layer
        }
      }
    });

    map.on("click", (e) => {
      onMapClick?.(e.lngLat.lat, e.lngLat.lng);
    });

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Fly to updated coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lon === null) return;
    map.flyTo({
      center: [lon, lat],
      zoom: is3D ? 15.2 : 13.8,
      pitch: is3D ? 55 : 0,
      duration: 900,
    });
  }, [lat, lon, is3D]);

  // Update markers for center, POIs, and incidents
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (lat !== null && lon !== null) {
      const centerEl = document.createElement("div");
      centerEl.className = "w-4 h-4 rounded-full bg-cyan-400 border-2 border-white shadow-lg";
      const centerMarker = new Marker({ element: centerEl })
        .setLngLat([lon, lat])
        .setPopup(new Popup().setHTML("<strong>Selected Location</strong>"))
        .addTo(map);
      markersRef.current.push(centerMarker);
    }

    Object.entries(pois).forEach(([cat, items]) => {
      if (activeLayers && activeLayers[cat] === false) return;
      const color = CATEGORY_COLORS[cat] || "#22d3ee";
      (items || []).forEach((p) => {
        if (typeof p.latitude !== "number" || typeof p.longitude !== "number") return;
        const el = document.createElement("div");
        el.style.width = "11px";
        el.style.height = "11px";
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = color;
        el.style.border = "2px solid #080c14";
        el.style.cursor = "pointer";

        const popupHtml = `
          <div style="font-size:12px;line-height:1.4">
            <div style="font-weight:600;color:#22d3ee">${p.name}</div>
            <div style="color:#94a3b8;font-size:11px">${cat.replace("_", " ")} ${
          p.distance_km !== undefined ? `• ${p.distance_km} km ${p.direction || ""}` : ""
        }</div>
            ${p.opening_hours ? `<div style="color:#cbd5e1;font-size:11px">Hours: ${p.opening_hours}</div>` : ""}
            ${p.phone ? `<div style="color:#cbd5e1;font-size:11px">Tel: ${p.phone}</div>` : ""}
          </div>
        `;
        const marker = new Marker({ element: el })
          .setLngLat([p.longitude, p.latitude])
          .setPopup(new Popup({ offset: 12 }).setHTML(popupHtml))
          .addTo(map);
        markersRef.current.push(marker);
      });
    });

    incidents.forEach((inc) => {
      if (inc.latitude === null || inc.longitude === null) return;
      const el = document.createElement("div");
      el.style.width = "16px";
      el.style.height = "16px";
      el.style.borderRadius = "9999px";
      el.style.backgroundColor = inc.severity === "CRITICAL" ? "#ef4444" : "#f59e0b";
      el.style.border = "2px solid #ffffff";
      el.style.cursor = "pointer";

      const popupHtml = `
        <div style="font-size:12px">
          <div style="font-weight:700;color:#ef4444">${inc.tracking_id}</div>
          <div style="font-weight:600">${inc.title}</div>
          <div style="color:#94a3b8;font-size:11px">Status: ${inc.status} • ${inc.severity}</div>
        </div>
      `;
      const marker = new Marker({ element: el })
        .setLngLat([inc.longitude, inc.latitude])
        .setPopup(new Popup({ offset: 14 }).setHTML(popupHtml))
        .addTo(map);
      markersRef.current.push(marker);
    });
  }, [lat, lon, pois, incidents, activeLayers]);

  // Render OSRM route GeoJSON
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const sourceId = "cityverse-route-source";
    const layerId = "cityverse-route-layer";

    if (map.getLayer(layerId)) map.removeLayer(layerId);
    if (map.getSource(sourceId)) map.removeSource(sourceId);

    if (routeGeoJson) {
      map.addSource(sourceId, {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: routeGeoJson,
        },
      });
      map.addLayer({
        id: layerId,
        type: "line",
        source: sourceId,
        paint: {
          "line-color": "#22d3ee",
          "line-width": 4.5,
          "line-opacity": 0.9,
        },
      });
    }
  }, [routeGeoJson]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950 ${
        isFullscreen ? "fixed inset-4 z-50 h-auto" : heightClass
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* 2D/3D and Fullscreen Controls */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIs3D((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border backdrop-blur-md transition-colors ${
            is3D
              ? "bg-purple-500/25 border-purple-400/50 text-purple-200"
              : "bg-slate-900/85 border-slate-700 text-slate-200 hover:border-cyan-500/50"
          }`}
        >
          {is3D ? <Box className="w-3.5 h-3.5" /> : <Layers className="w-3.5 h-3.5" />}
          <span>{is3D ? "3D Twin" : "2D Map"}</span>
        </button>

        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/85 border border-slate-700 text-slate-200 hover:border-cyan-500/50 backdrop-blur-md"
          title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Legend */}
      <div className="absolute bottom-3 right-3 z-10 bg-slate-950/85 backdrop-blur-md border border-slate-800 rounded-lg px-2.5 py-1.5 flex flex-wrap gap-2.5 text-[10px] text-slate-300">
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />Hospital</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" />Police</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />Fire</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-500" />Shelter</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />Pharmacy</span>
      </div>
    </div>
  );
}
