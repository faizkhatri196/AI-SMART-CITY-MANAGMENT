"use client";

import React, { useEffect, useRef, useState } from "react";
import { Map, Marker, NavigationControl, Popup, ScaleControl } from "maplibre-gl";
import { Box, Compass, Layers, Maximize2, Minimize2, Mountain, Satellite } from "lucide-react";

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

export interface MapQuake {
  id?: string;
  title: string;
  mag: number;
  latitude: number | null;
  longitude: number | null;
  distance_km?: number;
  place?: string;
}

interface CityMapLibreProps {
  lat: number | null;
  lon: number | null;
  pois?: Record<string, MapPOI[]>;
  incidents?: MapIncident[];
  earthquakes?: MapQuake[];
  roadsGeoJson?: any;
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

function createGeodesicCircle(lon: number, lat: number, radiusKm: number, points = 48) {
  const coords: [number, number][] = [];
  const earthRadiusKm = 6371.0088;
  const latRad = (lat * Math.PI) / 180;
  const lonRad = (lon * Math.PI) / 180;
  const angDist = radiusKm / earthRadiusKm;

  for (let i = 0; i <= points; i++) {
    const bearing = (i * 2 * Math.PI) / points;
    const pLat = Math.asin(
      Math.sin(latRad) * Math.cos(angDist) +
        Math.cos(latRad) * Math.sin(angDist) * Math.cos(bearing)
    );
    const pLon =
      lonRad +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angDist) * Math.cos(latRad),
        Math.cos(angDist) - Math.sin(latRad) * Math.sin(pLat)
      );
    coords.push([(pLon * 180) / Math.PI, (pLat * 180) / Math.PI]);
  }
  return {
    type: "Feature",
    properties: {},
    geometry: { type: "Polygon", coordinates: [coords] },
  };
}

export function CityMapLibre({
  lat,
  lon,
  pois = {},
  incidents = [],
  earthquakes = [],
  roadsGeoJson = null,
  routeGeoJson = null,
  activeLayers = {},
  initial3D = true,
  heightClass = "h-[520px]",
  onMapClick,
}: CityMapLibreProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [cameraMode, setCameraMode] = useState<"2D" | "3D_CITY" | "3D_STREET">(initial3D ? "3D_CITY" : "2D");
  const [basemap, setBasemap] = useState<"VECTOR" | "SATELLITE">(
    activeLayers.SATELLITE ? "SATELLITE" : "VECTOR"
  );
  const [terrainEnabled, setTerrainEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Sync external SATELLITE / TERRAIN layer toggles if provided
  useEffect(() => {
    if (typeof activeLayers.SATELLITE === "boolean") {
      setBasemap(activeLayers.SATELLITE ? "SATELLITE" : "VECTOR");
    }
    if (typeof activeLayers.TERRAIN === "boolean") {
      setTerrainEnabled(activeLayers.TERRAIN);
    }
    if (typeof activeLayers.BUILDINGS_3D === "boolean" && !activeLayers.BUILDINGS_3D && cameraMode !== "2D") {
      setCameraMode("2D");
    }
  }, [activeLayers.SATELLITE, activeLayers.TERRAIN, activeLayers.BUILDINGS_3D]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/liberty",
      center: [lon ?? 0, lat ?? 20],
      zoom: lat !== null && lon !== null ? (initial3D ? 15.2 : 13.5) : 1.8,
      pitch: initial3D ? 58 : 0,
      bearing: initial3D ? -15 : 0,
    });

    map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");

    map.on("load", () => {
      // 1. Add AWS Mapzen Terrarium 3D DEM Terrain source
      if (!map.getSource("terrarium-dem")) {
        map.addSource("terrarium-dem", {
          type: "raster-dem",
          tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
          encoding: "terrarium",
          tileSize: 256,
          maxzoom: 15,
        });
      }
      try {
        map.setTerrain({ source: "terrarium-dem", exaggeration: 1.35 });
      } catch {
        // ignore if WebGL context does not support terrain
      }

      // 2. Add Esri World Imagery Satellite source (initially hidden unless SATELLITE active)
      if (!map.getSource("esri-satellite")) {
        map.addSource("esri-satellite", {
          type: "raster",
          tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
          tileSize: 256,
          attribution: "Esri World Imagery",
        });
        const style = map.getStyle();
        const firstSymbol = style?.layers?.find((l) => l.type === "symbol")?.id;
        map.addLayer(
          {
            id: "esri-satellite-layer",
            type: "raster",
            source: "esri-satellite",
            layout: { visibility: "none" },
            paint: { "raster-opacity": 0.92 },
          },
          firstSymbol
        );
      }

      // 3. Add 3D extruded OSM buildings layer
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
            minzoom: 13.5,
            paint: {
              "fill-extrusion-color": [
                "interpolate",
                ["linear"],
                ["coalesce", ["get", "render_height"], 10],
                0,
                "#1e293b",
                40,
                "#334155",
                120,
                "#475569",
              ],
              "fill-extrusion-height": ["coalesce", ["get", "render_height"], 12],
              "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
              "fill-extrusion-opacity": 0.82,
            },
          });
        } catch {
          // ignore if vector source lacks building layer
        }
      }

      setStyleLoaded(true);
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

  // Toggle Satellite, Terrain, and 3D Buildings visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    if (map.getLayer("esri-satellite-layer")) {
      map.setLayoutProperty(
        "esri-satellite-layer",
        "visibility",
        basemap === "SATELLITE" ? "visible" : "none"
      );
    }
    if (map.getLayer("cityverse-3d-buildings")) {
      const showBuildings = activeLayers.BUILDINGS_3D !== false && cameraMode !== "2D";
      map.setLayoutProperty("cityverse-3d-buildings", "visibility", showBuildings ? "visible" : "none");
    }
    try {
      if (terrainEnabled && map.getSource("terrarium-dem")) {
        map.setTerrain({ source: "terrarium-dem", exaggeration: 1.35 });
      } else {
        map.setTerrain(null);
      }
    } catch {
      // ignore
    }
  }, [basemap, terrainEnabled, cameraMode, activeLayers.BUILDINGS_3D, styleLoaded]);

  // Camera FlyTo on coordinate or camera preset change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lon === null) return;
    const zoom = cameraMode === "3D_STREET" ? 17.0 : cameraMode === "3D_CITY" ? 15.0 : 13.6;
    const pitch = cameraMode === "3D_STREET" ? 68 : cameraMode === "3D_CITY" ? 55 : 0;
    map.flyTo({
      center: [lon, lat],
      zoom,
      pitch,
      duration: 950,
    });
  }, [lat, lon, cameraMode]);

  // Render markers: User Position, POIs, Incidents, Earthquakes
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
        .setPopup(new Popup().setHTML("<strong>Active Location</strong>"))
        .addTo(map);
      markersRef.current.push(centerMarker);
    }

    Object.entries(pois).forEach(([cat, items]) => {
      if (activeLayers[cat] === false) return;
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

    if (activeLayers.INCIDENTS !== false) {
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
    }

    if (activeLayers.EARTHQUAKES !== false) {
      earthquakes.forEach((q) => {
        if (q.latitude === null || q.longitude === null) return;
        const el = document.createElement("div");
        const size = Math.max(12, Math.min(24, Math.round((q.mag || 2) * 3.5)));
        el.style.width = `${size}px`;
        el.style.height = `${size}px`;
        el.style.borderRadius = "9999px";
        el.style.backgroundColor = "rgba(245, 158, 11, 0.35)";
        el.style.border = "2px solid #f59e0b";
        el.style.cursor = "pointer";

        const popupHtml = `
          <div style="font-size:12px">
            <div style="font-weight:700;color:#f59e0b">USGS Seismic Event</div>
            <div>${q.title}</div>
            ${q.distance_km !== undefined ? `<div style="color:#94a3b8;font-size:11px">${q.distance_km} km from location</div>` : ""}
          </div>
        `;
        const marker = new Marker({ element: el })
          .setLngLat([q.longitude, q.latitude])
          .setPopup(new Popup({ offset: 12 }).setHTML(popupHtml))
          .addTo(map);
        markersRef.current.push(marker);
      });
    }
  }, [lat, lon, pois, incidents, earthquakes, activeLayers]);

  // Render Road Network GeoJSON, Geodesic Incident Zones, and OSRM Route
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    // Roads Layer
    if (map.getLayer("cityverse-roads-layer")) map.removeLayer("cityverse-roads-layer");
    if (map.getSource("cityverse-roads-source")) map.removeSource("cityverse-roads-source");
    if (roadsGeoJson && activeLayers.ROADS !== false) {
      map.addSource("cityverse-roads-source", { type: "geojson", data: roadsGeoJson });
      map.addLayer({
        id: "cityverse-roads-layer",
        type: "line",
        source: "cityverse-roads-source",
        paint: {
          "line-color": "#38bdf8",
          "line-width": 2,
          "line-opacity": 0.55,
        },
      });
    }

    // Incident Geodesic Zones
    if (map.getLayer("cityverse-inc-zone-fill")) map.removeLayer("cityverse-inc-zone-fill");
    if (map.getLayer("cityverse-inc-zone-line")) map.removeLayer("cityverse-inc-zone-line");
    if (map.getSource("cityverse-inc-zone-source")) map.removeSource("cityverse-inc-zone-source");
    if (activeLayers.INCIDENTS !== false) {
      const zoneFeatures = incidents
        .filter((i) => i.latitude !== null && i.longitude !== null)
        .map((i) => createGeodesicCircle(i.longitude!, i.latitude!, i.severity === "CRITICAL" ? 0.8 : 0.4));
      if (zoneFeatures.length > 0) {
        map.addSource("cityverse-inc-zone-source", {
          type: "geojson",
          data: { type: "FeatureCollection", features: zoneFeatures } as any,
        });
        map.addLayer({
          id: "cityverse-inc-zone-fill",
          type: "fill",
          source: "cityverse-inc-zone-source",
          paint: { "fill-color": "#ef4444", "fill-opacity": 0.14 },
        });
        map.addLayer({
          id: "cityverse-inc-zone-line",
          type: "line",
          source: "cityverse-inc-zone-source",
          paint: { "line-color": "#ef4444", "line-width": 1.5, "line-opacity": 0.7 },
        });
      }
    }

    // OSRM Route GeoJSON
    if (map.getLayer("cityverse-route-layer")) map.removeLayer("cityverse-route-layer");
    if (map.getSource("cityverse-route-source")) map.removeSource("cityverse-route-source");
    if (routeGeoJson) {
      map.addSource("cityverse-route-source", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: routeGeoJson },
      });
      map.addLayer({
        id: "cityverse-route-layer",
        type: "line",
        source: "cityverse-route-source",
        paint: { "line-color": "#22d3ee", "line-width": 4.5, "line-opacity": 0.92 },
      });
    }
  }, [roadsGeoJson, routeGeoJson, incidents, activeLayers.ROADS, activeLayers.INCIDENTS, styleLoaded]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-slate-800 bg-slate-950 ${
        isFullscreen ? "fixed inset-3 z-50 h-auto" : heightClass
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {/* Top-Left Camera & Basemap Controls (right-12 prevents overlap with MapLibre NavigationControl on 360px mobile) */}
      <div className="absolute top-3 left-3 right-12 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
        <button
          type="button"
          onClick={() => setBasemap((b) => (b === "SATELLITE" ? "VECTOR" : "SATELLITE"))}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border backdrop-blur-md transition-colors ${
            basemap === "SATELLITE"
              ? "bg-cyan-500/25 border-cyan-400/50 text-cyan-200"
              : "bg-slate-900/85 border-slate-700 text-slate-200 hover:border-cyan-500/50"
          }`}
        >
          <Satellite className="w-3.5 h-3.5" />
          <span>{basemap === "SATELLITE" ? "Satellite On" : "Satellite"}</span>
        </button>

        <button
          type="button"
          onClick={() => setTerrainEnabled((t) => !t)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border backdrop-blur-md transition-colors ${
            terrainEnabled
              ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
              : "bg-slate-900/85 border-slate-700 text-slate-300"
          }`}
        >
          <Mountain className="w-3.5 h-3.5" />
          <span>3D Terrain</span>
        </button>

        <div className="inline-flex rounded-lg bg-slate-900/85 border border-slate-700 p-0.5 backdrop-blur-md text-[11px]">
          <button
            type="button"
            onClick={() => setCameraMode("2D")}
            className={`px-2 py-1 rounded ${cameraMode === "2D" ? "bg-slate-700 text-white" : "text-slate-400"}`}
          >
            <Layers className="w-3 h-3 inline mr-1" />
            2D
          </button>
          <button
            type="button"
            onClick={() => setCameraMode("3D_CITY")}
            className={`px-2 py-1 rounded ${cameraMode === "3D_CITY" ? "bg-purple-600/80 text-white" : "text-slate-400"}`}
          >
            <Box className="w-3 h-3 inline mr-1" />
            3D City
          </button>
          <button
            type="button"
            onClick={() => setCameraMode("3D_STREET")}
            className={`px-2 py-1 rounded ${cameraMode === "3D_STREET" ? "bg-cyan-600/80 text-white" : "text-slate-400"}`}
          >
            <Compass className="w-3 h-3 inline mr-1" />
            Street
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-900/85 border border-slate-700 text-slate-200 hover:border-cyan-500/50 backdrop-blur-md"
          title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
        </div>
      </div>

      {/* Bottom-Right Visualization Source Disclosure */}
      <div className="hidden sm:flex absolute bottom-3 right-3 z-10 bg-slate-950/85 backdrop-blur-md border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10px] text-slate-300 flex-wrap items-center gap-3">
        <span className="text-slate-400">
          3D Mode: <strong className="text-cyan-300">OSM Vector 3D + Terrarium DEM{basemap === "SATELLITE" ? " + Esri Satellite" : ""}</strong>
        </span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />Hospital</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" />Police</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />Fire</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-500" />Shelter</span>
      </div>
    </div>
  );
}
