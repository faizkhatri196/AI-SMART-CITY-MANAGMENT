"use client";

import React, { useEffect, useRef, useState } from "react";
import { Compass, Flame, Globe2, Maximize2, Minimize2, Satellite } from "lucide-react";
import type { MapIncident, MapPOI, MapQuake } from "./CityMapLibre";

declare global {
  interface Window {
    CESIUM_BASE_URL?: string;
    Cesium?: any;
  }
}

interface CesiumGlobe3DProps {
  lat: number | null;
  lon: number | null;
  pois?: Record<string, MapPOI[]>;
  incidents?: MapIncident[];
  earthquakes?: MapQuake[];
  buildingsGeoJson?: any;
  routeGeoJson?: any;
  activeLayers?: Record<string, boolean>;
  fireSimulation?: {
    lat: number;
    lon: number;
    label: string;
    radiusMeters?: number;
  } | null;
  heightClass?: string;
}

let cesiumLoadPromise: Promise<any> | null = null;

function loadCesiumAssets(): Promise<any> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.Cesium) return Promise.resolve(window.Cesium);
  if (cesiumLoadPromise) return cesiumLoadPromise;

  cesiumLoadPromise = new Promise((resolve, reject) => {
    window.CESIUM_BASE_URL = "/cesium";

    if (!document.getElementById("cesium-widgets-css")) {
      const link = document.createElement("link");
      link.id = "cesium-widgets-css";
      link.rel = "stylesheet";
      link.href = "/cesium/Widgets/widgets.css";
      document.head.appendChild(link);
    }

    const script = document.createElement("script");
    script.src = "/cesium/Cesium.js";
    script.async = true;
    script.onload = () => {
      if (window.Cesium) resolve(window.Cesium);
      else reject(new Error("Cesium failed to initialize"));
    };
    script.onerror = () => reject(new Error("Failed to load /cesium/Cesium.js"));
    document.head.appendChild(script);
  });

  return cesiumLoadPromise;
}

const CATEGORY_HEX: Record<string, string> = {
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

const SPREAD_STEPS = [
  { label: "T+0m Report", scale: 0.45 },
  { label: "T+5m", scale: 0.75 },
  { label: "T+15m", scale: 1.0 },
  { label: "T+30m", scale: 1.4 },
];

export function CesiumGlobe3D({
  lat,
  lon,
  pois = {},
  incidents = [],
  earthquakes = [],
  buildingsGeoJson = null,
  routeGeoJson = null,
  activeLayers = {},
  fireSimulation = null,
  heightClass = "h-full w-full",
}: CesiumGlobe3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewerRef = useRef<any>(null);
  const firstMountRef = useRef(true);
  const [status, setStatus] = useState<"LOADING" | "READY" | "ERROR">("LOADING");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [basemap, setBasemap] = useState<"SATELLITE" | "OSM">("SATELLITE");
  const [tierLabel, setTierLabel] = useState("CesiumJS 3D Globe • OSM Building Footprints (Non-Photorealistic)");
  const [spreadStepIdx, setSpreadStepIdx] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    let destroyed = false;

    loadCesiumAssets()
      .then(async (Cesium) => {
        if (destroyed || !containerRef.current || viewerRef.current) return;

        const ionToken = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN || "";
        const googleKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "";
        if (ionToken) {
          Cesium.Ion.defaultAccessToken = ionToken;
        }

        const imageryProvider = new Cesium.UrlTemplateImageryProvider({
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          maximumLevel: 18,
          credit: "Esri World Imagery",
        });

        const viewer = new Cesium.Viewer(containerRef.current, {
          baseLayer: new Cesium.ImageryLayer(imageryProvider),
          baseLayerPicker: false,
          geocoder: false,
          homeButton: false,
          sceneModePicker: false,
          navigationHelpButton: false,
          animation: false,
          timeline: false,
          fullscreenButton: false,
          infoBox: true,
          selectionIndicator: true,
          requestRenderMode: false,
        });

        viewer.scene.globe.enableLighting = false;
        viewer.scene.backgroundColor = Cesium.Color.fromCssColorString("#080c14");

        if (ionToken) {
          try {
            viewer.scene.setTerrain(Cesium.Terrain.fromWorldTerrain());
            const osmBuildings = await Cesium.createOsmBuildingsAsync();
            viewer.scene.primitives.add(osmBuildings);
            setTierLabel("CesiumJS + World Terrain + OSM 3D Buildings");
          } catch {
            // fallback to ellipsoid + local OSM footprints
          }
        }

        if (googleKey) {
          try {
            Cesium.GoogleMaps.defaultApiKey = googleKey;
            const tileset = await Cesium.createGooglePhotorealistic3DTileset();
            viewer.scene.primitives.add(tileset);
            setTierLabel("Google Photorealistic 3D Tiles + CesiumJS");
          } catch {
            // keep base satellite globe
          }
        }

        viewerRef.current = viewer;
        setStatus("READY");
      })
      .catch((err) => {
        if (!destroyed) {
          setErrorMsg(err?.message || "3D Globe unavailable");
          setStatus("ERROR");
        }
      });

    return () => {
      destroyed = true;
      if (viewerRef.current) {
        viewerRef.current.destroy();
        viewerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium || status !== "READY") return;

    viewer.imageryLayers.removeAll();
    if (basemap === "SATELLITE") {
      viewer.imageryLayers.addImageryProvider(
        new Cesium.UrlTemplateImageryProvider({
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          maximumLevel: 18,
          credit: "Esri World Imagery",
        })
      );
    } else {
      viewer.imageryLayers.addImageryProvider(
        new Cesium.OpenStreetMapImageryProvider({
          url: "https://tile.openstreetmap.org/",
        })
      );
    }
  }, [basemap, status]);

  useEffect(() => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium || status !== "READY") return;

    const targetLat = fireSimulation?.lat ?? lat;
    const targetLon = fireSimulation?.lon ?? lon;

    if (targetLat === null || targetLon === null) {
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(20, 20, 14_000_000),
        duration: 1.0,
      });
      return;
    }

    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(
        targetLon,
        targetLat,
        fireSimulation ? 1250 : 3800
      ),
      orientation: {
        heading: Cesium.Math.toRadians(fireSimulation ? 25 : 0),
        pitch: Cesium.Math.toRadians(fireSimulation ? -40 : -62),
        roll: 0,
      },
      duration: 1.2,
    });
  }, [lat, lon, fireSimulation?.lat, fireSimulation?.lon, status]);

  useEffect(() => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium || status !== "READY") return;

    viewer.entities.removeAll();

    // Extrude real OSM Building Footprints when available
    if (buildingsGeoJson && Array.isArray(buildingsGeoJson.features)) {
      buildingsGeoJson.features.slice(0, 120).forEach((feat: any, idx: number) => {
        const ring = feat?.geometry?.coordinates?.[0];
        if (!Array.isArray(ring) || ring.length < 3) return;
        const flat: number[] = [];
        ring.forEach(([lo, la]: [number, number]) => flat.push(lo, la));
        const props = feat.properties || {};
        const heightM = Number(props.height_m || 10);
        const isTargetBuilding = Boolean(fireSimulation && idx === 0);

        viewer.entities.add({
          name: props.name || "Building",
          description: `<p>Height: ${heightM}m (${props.height_source || "osm"})</p>${props.address ? `<p>${props.address}</p>` : ""}`,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
            height: 0,
            extrudedHeight: heightM,
            material: isTargetBuilding
              ? Cesium.Color.ORANGERED.withAlpha(0.75)
              : Cesium.Color.fromCssColorString("#1e293b").withAlpha(0.82),
            outline: true,
            outlineColor: isTargetBuilding ? Cesium.Color.ORANGE : Cesium.Color.fromCssColorString("#38bdf8").withAlpha(0.35),
          },
        });
      });
    }

    if (lat !== null && lon !== null) {
      viewer.entities.add({
        name: "Active Location",
        position: Cesium.Cartesian3.fromDegrees(lon, lat, 15),
        point: {
          pixelSize: 12,
          color: Cesium.Color.fromCssColorString("#22d3ee"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
      });
    }

    Object.entries(pois).forEach(([cat, items]) => {
      if (activeLayers[cat] === false) return;
      const hex = CATEGORY_HEX[cat] || "#22d3ee";
      (items || []).forEach((p) => {
        if (typeof p.latitude !== "number" || typeof p.longitude !== "number") return;
        viewer.entities.add({
          name: p.name,
          description: `<p>${cat.replace("_", " ")} • ${p.distance_km ?? ""} km ${p.direction ?? ""}</p>`,
          position: Cesium.Cartesian3.fromDegrees(p.longitude, p.latitude, 14),
          point: {
            pixelSize: 9,
            color: Cesium.Color.fromCssColorString(hex),
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 1,
          },
        });
      });
    });

    if (activeLayers.INCIDENTS !== false) {
      incidents.forEach((inc) => {
        if (inc.latitude === null || inc.longitude === null) return;
        const radiusMeters = inc.severity === "CRITICAL" ? 600 : 300;
        viewer.entities.add({
          name: `${inc.tracking_id} — ${inc.title}`,
          description: `<p>Status: ${inc.status} • Severity: ${inc.severity}</p>`,
          position: Cesium.Cartesian3.fromDegrees(inc.longitude, inc.latitude, 22),
          point: {
            pixelSize: 13,
            color: Cesium.Color.RED,
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 2,
          },
          ellipse: {
            semiMinorAxis: radiusMeters,
            semiMajorAxis: radiusMeters,
            material: Cesium.Color.RED.withAlpha(0.22),
            outline: true,
            outlineColor: Cesium.Color.RED,
          },
        });
      });
    }

    let smokeTimer: ReturnType<typeof setInterval> | null = null;
    if (fireSimulation) {
      const fLat = fireSimulation.lat;
      const fLon = fireSimulation.lon;
      const spreadScale = SPREAD_STEPS[spreadStepIdx]?.scale || 1.0;
      const radiusM = (fireSimulation.radiusMeters || 280) * spreadScale;

      viewer.entities.add({
        name: `SIMULATION: ${fireSimulation.label}`,
        description: "<p><strong>SIMULATION — NOT A VERIFIED FIRE-PERIMETER MEASUREMENT.</strong></p>",
        position: Cesium.Cartesian3.fromDegrees(fLon, fLat, 18),
        ellipsoid: {
          radii: new Cesium.Cartesian3(18 * spreadScale, 18 * spreadScale, 32),
          material: Cesium.Color.ORANGERED.withAlpha(0.92),
        },
        ellipse: {
          semiMinorAxis: radiusM,
          semiMajorAxis: radiusM,
          material: Cesium.Color.ORANGE.withAlpha(0.22),
          outline: true,
          outlineColor: Cesium.Color.ORANGERED,
        },
      });

      const puffs = [0, 1, 2, 3, 4, 5].map((idx) => {
        const alt = 45 + idx * 38;
        const ent = viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(fLon + idx * 0.0001, fLat + idx * 0.00007, alt),
          ellipsoid: {
            radii: new Cesium.Cartesian3((18 + idx * 7) * spreadScale, (18 + idx * 7) * spreadScale, 16 + idx * 5),
            material: Cesium.Color.DIMGRAY.withAlpha(Math.max(0.2, 0.62 - idx * 0.07)),
          },
        });
        return { ent, alt };
      });

      smokeTimer = setInterval(() => {
        puffs.forEach((p) => {
          p.alt += 7;
          if (p.alt > 270) p.alt = 45;
          p.ent.position = Cesium.Cartesian3.fromDegrees(
            fLon + (p.alt / 270) * 0.00045,
            fLat + (p.alt / 270) * 0.00028,
            p.alt
          );
        });
      }, 150);
    }

    if (activeLayers.EARTHQUAKES !== false) {
      earthquakes.forEach((q) => {
        if (q.latitude === null || q.longitude === null) return;
        viewer.entities.add({
          name: `USGS: ${q.title}`,
          position: Cesium.Cartesian3.fromDegrees(q.longitude, q.latitude, 25),
          point: {
            pixelSize: Math.max(8, Math.min(20, Math.round((q.mag || 2) * 3))),
            color: Cesium.Color.fromCssColorString("#f59e0b"),
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 1,
          },
        });
      });
    }

    if (routeGeoJson && Array.isArray(routeGeoJson.coordinates)) {
      const flat: number[] = [];
      routeGeoJson.coordinates.forEach(([lo, la]: [number, number]) => {
        flat.push(lo, la);
      });
      if (flat.length >= 4) {
        viewer.entities.add({
          name: "OSRM Emergency Route",
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(flat),
            width: 5,
            material: Cesium.Color.fromCssColorString("#22d3ee"),
            clampToGround: true,
          },
        });
      }
    }

    return () => {
      if (smokeTimer) clearInterval(smokeTimer);
    };
  }, [lat, lon, pois, incidents, earthquakes, buildingsGeoJson, routeGeoJson, activeLayers, fireSimulation, spreadStepIdx, status]);

  const flyPreset = (heightMeters: number, pitchDeg: number) => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium) return;
    const tLat = fireSimulation?.lat ?? lat ?? 20;
    const tLon = fireSimulation?.lon ?? lon ?? 20;
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(tLon, tLat, heightMeters),
      orientation: { heading: 0, pitch: Cesium.Math.toRadians(pitchDeg), roll: 0 },
      duration: 1.0,
    });
  };

  return (
    <div
      className={`relative rounded-xl overflow-hidden border border-slate-800 bg-[#080c14] ${
        isFullscreen ? "fixed inset-3 z-50 h-auto" : heightClass
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      {status === "LOADING" && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#080c14]/90 text-xs text-cyan-300 z-20">
          Initializing CesiumJS 3D Globe...
        </div>
      )}

      {status === "ERROR" && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#080c14] text-xs text-rose-300 p-4 z-20">
          {errorMsg || "Failed to initialize 3D Globe"}
        </div>
      )}

      <div className="absolute top-3 left-3 right-12 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            onClick={() => setBasemap((b) => (b === "SATELLITE" ? "OSM" : "SATELLITE"))}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/95 border border-slate-700 text-cyan-200 hover:border-cyan-500/50 backdrop-blur-md"
          >
            <Satellite className="w-3.5 h-3.5" />
            <span>{basemap === "SATELLITE" ? "Esri Satellite" : "OSM Streets"}</span>
          </button>

          <button
            type="button"
            onClick={() => flyPreset(12_000_000, -88)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/95 border border-slate-700 text-slate-200 hover:border-cyan-500/50 backdrop-blur-md"
          >
            <Globe2 className="w-3.5 h-3.5" />
            <span>Globe</span>
          </button>

          <button
            type="button"
            onClick={() => flyPreset(1200, -42)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/95 border border-slate-700 text-slate-200 hover:border-cyan-500/50 backdrop-blur-md"
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Building View</span>
          </button>

          {fireSimulation && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-orange-600/95 text-white">
              <Flame className="w-3.5 h-3.5" />
              SIMULATION — NOT A VERIFIED PERIMETER
            </span>
          )}

          <button
            type="button"
            onClick={() => setIsFullscreen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-900/95 border border-slate-700 text-slate-200 hover:border-cyan-500/50 backdrop-blur-md"
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {fireSimulation && (
        <div className="absolute bottom-11 left-3 z-10 bg-slate-950/90 backdrop-blur-md border border-orange-500/40 rounded-lg px-2.5 py-1.5 flex items-center gap-2 text-[11px]">
          <span className="text-orange-300 font-semibold">Spread Sim:</span>
          {SPREAD_STEPS.map((st, idx) => (
            <button
              key={st.label}
              type="button"
              onClick={() => setSpreadStepIdx(idx)}
              className={`px-2 py-0.5 rounded ${
                spreadStepIdx === idx ? "bg-orange-600 text-white" : "bg-slate-900 text-slate-300"
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>
      )}

      <div className="hidden sm:flex absolute bottom-3 right-3 z-10 bg-slate-950/85 backdrop-blur-md border border-slate-800 rounded-lg px-2.5 py-1.5 text-[10px] text-slate-300">
        <strong className="text-purple-300">{tierLabel}</strong>
      </div>
    </div>
  );
}
