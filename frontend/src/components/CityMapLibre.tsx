"use client";

import React, { useEffect, useRef, useState } from "react";
import { Map, Marker, NavigationControl, Popup, ScaleControl, setWorkerUrl } from "maplibre-gl";
import { AlertTriangle, Box, Compass, Layers, Maximize2, Minimize2, Satellite } from "lucide-react";
import { getTrafficTileTemplateUrl } from "@/lib/api";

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
  trafficFlowGeoJson?: any;
  trafficIncidents?: any[];
  enableTrafficTiles?: boolean;
  routeGeoJson?: any;
  activeLayers?: Record<string, boolean>;
  initial3D?: boolean;
  heightClass?: string;
  onMapClick?: (lat: number, lon: number) => void;
  onSelectIncident?: (inc: MapIncident) => void;
  onSelectPoi?: (poi: MapPOI) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  HOSPITALS: "#ef4444",
  EMERGENCY: "#f97316",
  PHARMACIES: "#10b981",
  POLICE: "#3b82f6",
  FIRE_STATIONS: "#f59e0b",
  HYDRANTS: "#fb7185",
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

// Reliable basemap style: uses MapTiler Streets when NEXT_PUBLIC_MAPTILER_KEY is set, otherwise OpenStreetMap (0-19) + Esri World Imagery (0-18)
const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY;
const STREETS_TILES = MAPTILER_KEY
  ? [`https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`]
  : ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"];
const STREETS_ATTR = MAPTILER_KEY
  ? "© MapTiler © OpenStreetMap contributors"
  : "© OpenStreetMap contributors";

const BASE_RASTER_STYLE: any = {
  version: 8,
  sources: {
    "osm-streets": {
      type: "raster",
      tiles: STREETS_TILES,
      tileSize: 256,
      maxzoom: 19,
      attribution: STREETS_ATTR,
    },
    "esri-satellite": {
      type: "raster",
      tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
      tileSize: 256,
      maxzoom: 18,
      attribution: "Esri World Imagery",
    },
  },
  layers: [
    {
      id: "osm-streets-layer",
      type: "raster",
      source: "osm-streets",
      layout: { visibility: "visible" },
    },
    {
      id: "esri-satellite-layer",
      type: "raster",
      source: "esri-satellite",
      layout: { visibility: "none" },
    },
  ],
};

export function CityMapLibre({
  lat,
  lon,
  pois = {},
  incidents = [],
  earthquakes = [],
  roadsGeoJson = null,
  trafficFlowGeoJson = null,
  trafficIncidents = [],
  enableTrafficTiles = true,
  routeGeoJson = null,
  activeLayers = {},
  initial3D = false,
  heightClass = "h-[520px]",
  onMapClick,
  onSelectIncident,
  onSelectPoi,
}: CityMapLibreProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<Map | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [cameraMode, setCameraMode] = useState<"2D" | "3D_CITY" | "3D_STREET">(initial3D ? "3D_CITY" : "2D");
  const [basemap, setBasemap] = useState<"DARK_OSM" | "OSM" | "SATELLITE">(
    activeLayers.SATELLITE ? "SATELLITE" : "DARK_OSM"
  );
  const [providerWarning, setProviderWarning] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (typeof activeLayers.SATELLITE === "boolean") {
      setBasemap((prev) => (activeLayers.SATELLITE ? "SATELLITE" : prev === "SATELLITE" ? "DARK_OSM" : prev));
    }
  }, [activeLayers.SATELLITE]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    try {
      setWorkerUrl("/maplibre-gl-worker.js");
    } catch {
      // ignore
    }

    const map = new Map({
      container: containerRef.current,
      style: BASE_RASTER_STYLE,
      center: [lon ?? 0, lat ?? 20],
      zoom: lat !== null && lon !== null ? (initial3D ? 14.5 : 13.5) : 2.0,
      pitch: initial3D ? 48 : 0,
      bearing: initial3D ? -12 : 0,
    });

    map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
    map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");

    map.on("load", () => {
      setStyleLoaded(true);
      setProviderWarning(null);
    });

    map.on("error", (e: any) => {
      const msg = String(e?.error?.message || "");
      if (msg.includes("esri-satellite")) {
        setBasemap("OSM");
        setProviderWarning("Satellite imagery failed; switched to OpenStreetMap fallback.");
      } else if (msg.includes("tile")) {
        setProviderWarning("Some map tiles failed to load; check network connectivity.");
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    const isSat = basemap === "SATELLITE";
    map.setLayoutProperty("osm-streets-layer", "visibility", isSat ? "none" : "visible");
    map.setLayoutProperty("esri-satellite-layer", "visibility", isSat ? "visible" : "none");

    // Apply dark-mode raster styling cleanly via canvas filter when DARK_OSM is active
    const canvas = map.getCanvas();
    if (canvas) {
      canvas.style.filter =
        basemap === "DARK_OSM" ? "invert(92%) hue-rotate(180deg) brightness(95%) contrast(92%)" : "none";
    }
  }, [basemap, styleLoaded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || lat === null || lon === null) return;
    const zoom = cameraMode === "3D_STREET" ? 16.8 : cameraMode === "3D_CITY" ? 14.4 : 13.5;
    const pitch = cameraMode === "3D_STREET" ? 62 : cameraMode === "3D_CITY" ? 48 : 0;
    map.flyTo({
      center: [lon, lat],
      zoom,
      pitch,
      duration: 850,
    });
  }, [lat, lon, cameraMode]);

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
        el.addEventListener("click", () => onSelectPoi?.({ ...p, category: cat }));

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
        el.addEventListener("click", () => onSelectIncident?.(inc));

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

    if (activeLayers.TRAFFIC !== false && Array.isArray(trafficIncidents)) {
      trafficIncidents.forEach((ti) => {
        if (typeof ti.latitude !== "number" || typeof ti.longitude !== "number") return;
        const el = document.createElement("div");
        el.style.width = "14px";
        el.style.height = "14px";
        el.style.borderRadius = "3px";
        el.style.transform = "rotate(45deg)";
        el.style.backgroundColor = (ti.delay_sec || 0) > 120 ? "#ef4444" : "#f59e0b";
        el.style.border = "2px solid #ffffff";
        el.style.cursor = "pointer";

        const popupHtml = `
          <div style="font-size:12px;line-height:1.4">
            <div style="font-weight:700;color:#f59e0b">TomTom Traffic Incident</div>
            <div style="font-weight:600">${ti.description || "Congestion / Delay"}</div>
            ${ti.from_road ? `<div style="color:#cbd5e1;font-size:11px">${ti.from_road}${ti.to_road ? ` → ${ti.to_road}` : ""}</div>` : ""}
            ${ti.delay_sec ? `<div style="color:#ef4444;font-size:11px">Delay: +${Math.round(ti.delay_sec / 60)} min</div>` : ""}
          </div>
        `;
        const marker = new Marker({ element: el })
          .setLngLat([ti.longitude, ti.latitude])
          .setPopup(new Popup({ offset: 12 }).setHTML(popupHtml))
          .addTo(map);
        markersRef.current.push(marker);
      });
    }
  }, [lat, lon, pois, incidents, earthquakes, trafficIncidents, activeLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    if (map.getLayer("cityverse-roads-layer")) map.removeLayer("cityverse-roads-layer");
    if (map.getSource("cityverse-roads-source")) map.removeSource("cityverse-roads-source");
    if (roadsGeoJson && activeLayers.ROADS !== false) {
      map.addSource("cityverse-roads-source", { type: "geojson", data: roadsGeoJson });
      map.addLayer({
        id: "cityverse-roads-layer",
        type: "line",
        source: "cityverse-roads-source",
        paint: {
          "line-color": [
            "match",
            ["get", "highway"],
            "motorway",
            "#ef4444",
            "trunk",
            "#f59e0b",
            "primary",
            "#22c55e",
            "secondary",
            "#06b6d4",
            "#38bdf8",
          ],
          "line-width": ["match", ["get", "highway"], "motorway", 4, "trunk", 3.5, "primary", 3, 2],
          "line-opacity": 0.78,
        },
      });
    }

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
          paint: { "fill-color": "#ef4444", "fill-opacity": 0.16 },
        });
        map.addLayer({
          id: "cityverse-inc-zone-line",
          type: "line",
          source: "cityverse-inc-zone-source",
          paint: { "line-color": "#ef4444", "line-width": 1.5, "line-opacity": 0.75 },
        });
      }
    }

    if (map.getLayer("cityverse-tomtom-flow-layer")) map.removeLayer("cityverse-tomtom-flow-layer");
    if (map.getSource("cityverse-tomtom-flow-source")) map.removeSource("cityverse-tomtom-flow-source");
    if (trafficFlowGeoJson && activeLayers.TRAFFIC !== false) {
      map.addSource("cityverse-tomtom-flow-source", { type: "geojson", data: trafficFlowGeoJson });
      map.addLayer({
        id: "cityverse-tomtom-flow-layer",
        type: "line",
        source: "cityverse-tomtom-flow-source",
        paint: {
          "line-color": ["coalesce", ["get", "color"], "#22c55e"],
          "line-width": 6,
          "line-opacity": 0.9,
        },
      });
    }

    if (map.getLayer("cityverse-tomtom-tiles-layer")) map.removeLayer("cityverse-tomtom-tiles-layer");
    if (map.getSource("cityverse-tomtom-tiles-source")) map.removeSource("cityverse-tomtom-tiles-source");
    if (activeLayers.TRAFFIC !== false && enableTrafficTiles !== false) {
      map.addSource("cityverse-tomtom-tiles-source", {
        type: "raster",
        tiles: [getTrafficTileTemplateUrl()],
        tileSize: 256,
        maxzoom: 20,
      });
      map.addLayer({
        id: "cityverse-tomtom-tiles-layer",
        type: "raster",
        source: "cityverse-tomtom-tiles-source",
        paint: { "raster-opacity": 0.85 },
      });
    }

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
  }, [roadsGeoJson, trafficFlowGeoJson, enableTrafficTiles, routeGeoJson, incidents, activeLayers.ROADS, activeLayers.TRAFFIC, activeLayers.INCIDENTS, styleLoaded]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-slate-800 bg-[#080c14] ${
        isFullscreen ? "fixed inset-3 z-50 h-auto" : heightClass
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      <div className="absolute top-3 left-3 right-12 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <div className="inline-flex rounded-lg bg-slate-900/95 border border-slate-700 p-0.5 text-[11px] shadow-lg">
            <button
              type="button"
              onClick={() => setBasemap("DARK_OSM")}
              className={`px-2 py-1 rounded ${basemap === "DARK_OSM" ? "bg-cyan-600 text-white font-medium" : "text-slate-300"}`}
            >
              Dark
            </button>
            <button
              type="button"
              onClick={() => setBasemap("OSM")}
              className={`px-2 py-1 rounded ${basemap === "OSM" ? "bg-cyan-600 text-white font-medium" : "text-slate-300"}`}
            >
              Streets
            </button>
            <button
              type="button"
              onClick={() => setBasemap("SATELLITE")}
              className={`px-2 py-1 rounded inline-flex items-center gap-1 ${
                basemap === "SATELLITE" ? "bg-cyan-600 text-white font-medium" : "text-slate-300"
              }`}
            >
              <Satellite className="w-3 h-3" />
              Satellite
            </button>
          </div>

          <div className="inline-flex rounded-lg bg-slate-900/95 border border-slate-700 p-0.5 text-[11px] shadow-lg">
            <button
              type="button"
              onClick={() => setCameraMode("2D")}
              className={`px-2 py-1 rounded ${cameraMode === "2D" ? "bg-slate-700 text-white" : "text-slate-300"}`}
            >
              <Layers className="w-3 h-3 inline mr-1" />
              2D
            </button>
            <button
              type="button"
              onClick={() => setCameraMode("3D_CITY")}
              className={`px-2 py-1 rounded ${cameraMode === "3D_CITY" ? "bg-purple-600 text-white" : "text-slate-300"}`}
            >
              <Box className="w-3 h-3 inline mr-1" />
              Tilt
            </button>
            <button
              type="button"
              onClick={() => setCameraMode("3D_STREET")}
              className={`px-2 py-1 rounded ${cameraMode === "3D_STREET" ? "bg-cyan-600 text-white" : "text-slate-300"}`}
            >
              <Compass className="w-3 h-3 inline mr-1" />
              Street
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-900/95 border border-slate-700 text-slate-200 hover:border-cyan-500/50 shadow-lg"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {providerWarning && (
        <div className="absolute top-14 left-3 z-10 bg-amber-950/90 border border-amber-500/40 text-amber-200 text-[11px] px-2.5 py-1 rounded-lg flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{providerWarning}</span>
        </div>
      )}

      <div className="hidden sm:flex absolute bottom-3 right-3 z-10 bg-slate-950/90 backdrop-blur-md border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10px] text-slate-300 flex-wrap items-center gap-3">
        <span className="text-slate-400">
          2D Engine:{" "}
          <strong className="text-cyan-300">
            {basemap === "SATELLITE" ? "Esri World Imagery" : "OpenStreetMap"}
          </strong>
        </span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" />Hospital</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" />Police</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />Fire</span>
        <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-500" />Shelter</span>
      </div>
    </div>
  );
}
