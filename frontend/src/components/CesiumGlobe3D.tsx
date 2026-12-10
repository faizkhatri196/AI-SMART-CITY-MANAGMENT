"use client";

import React, { useEffect, useRef, useState } from "react";
import { Compass, Flame, Globe2, Maximize2, Minimize2, Satellite } from "lucide-react";
import type { MapIncident, MapPOI, MapQuake } from "./CityMapLibre";
import { getTrafficTileTemplateUrl } from "@/lib/api";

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
  roadsGeoJson?: any;
  routeGeoJson?: any;
  activeLayers?: Record<string, boolean>;
  selectedEntity?: {
    id?: string;
    name: string;
    category: string;
    latitude: number;
    longitude: number;
    height_m?: number | null;
  } | null;
  ambulanceAnimation?: {
    active: boolean;
    status: string;
    coordinates: [number, number][];
    progress: number;
    hospitalName: string;
  } | null;
  hazardMode?: "FIRE" | "FLOOD" | "EARTHQUAKE" | "ACCIDENT" | "COLLAPSE" | "MEDICAL" | null;
  orbitBuilding?: boolean;
  fireSimulation?: {
    lat: number;
    lon: number;
    label: string;
    radiusMeters?: number;
  } | null;
  onSelectBuilding?: (b: {
    id?: string;
    name: string;
    category: string;
    latitude: number;
    longitude: number;
    address?: string;
    height_m?: number | null;
    height_source?: string | null;
  }) => void;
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

function sanitizePolygonDegrees(ring: any[]): number[] | null {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const pts: [number, number][] = [];
  for (const pt of ring) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lo = Number(pt[0]);
    const la = Number(pt[1]);
    if (!Number.isFinite(lo) || !Number.isFinite(la) || Math.abs(la) > 90 || Math.abs(lo) > 180) continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.abs(prev[0] - lo) > 1e-7 || Math.abs(prev[1] - la) > 1e-7) {
      pts.push([lo, la]);
    }
  }
  if (pts.length > 2) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.abs(first[0] - last[0]) < 1e-7 && Math.abs(first[1] - last[1]) < 1e-7) {
      pts.pop();
    }
  }
  if (pts.length < 3) return null;
  const flat: number[] = [];
  pts.forEach(([lo, la]) => flat.push(lo, la));
  return flat;
}

function sanitizeLineDegreesHeights(coords: any[], heightM = 4): number[] | null {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const flat: number[] = [];
  let prevLo: number | null = null;
  let prevLa: number | null = null;
  for (const pt of coords) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const lo = Number(pt[0]);
    const la = Number(pt[1]);
    if (!Number.isFinite(lo) || !Number.isFinite(la) || Math.abs(la) > 90 || Math.abs(lo) > 180) continue;
    if (prevLo === null || Math.abs(prevLo - lo) > 1e-7 || Math.abs(prevLa! - la) > 1e-7) {
      flat.push(lo, la, heightM);
      prevLo = lo;
      prevLa = la;
    }
  }
  return flat.length >= 6 ? flat : null;
}

export function CesiumGlobe3D({
  lat,
  lon,
  pois = {},
  incidents = [],
  earthquakes = [],
  buildingsGeoJson = null,
  roadsGeoJson = null,
  routeGeoJson = null,
  activeLayers = {},
  selectedEntity = null,
  ambulanceAnimation = null,
  hazardMode = null,
  orbitBuilding = false,
  fireSimulation = null,
  onSelectBuilding,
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

        const osmUnderlay = new Cesium.OpenStreetMapImageryProvider({
          url: "https://tile.openstreetmap.org/",
        });
        const imageryProvider = new Cesium.UrlTemplateImageryProvider({
          url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
          maximumLevel: 17,
          credit: "Esri World Imagery",
        });

        const viewer = new Cesium.Viewer(containerRef.current, {
          baseLayer: new Cesium.ImageryLayer(osmUnderlay),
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
          showRenderLoopErrors: false,
        });
        viewer.imageryLayers.addImageryProvider(imageryProvider);

        viewer.scene.renderError.addEventListener((_scene: any, err: any) => {
          console.warn("Cesium render recovered:", err?.message || err);
        });

        viewer.scene.globe.enableLighting = false;
        viewer.scene.backgroundColor = Cesium.Color.fromCssColorString("#080c14");

        if (activeLayers?.TRAFFIC !== false) {
          viewer.imageryLayers.addImageryProvider(
            new Cesium.UrlTemplateImageryProvider({
              url: getTrafficTileTemplateUrl(),
              maximumLevel: 20,
              credit: "TomTom Live Traffic Flow",
            })
          );
        }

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
    if (activeLayers?.TRAFFIC !== false) {
      viewer.imageryLayers.addImageryProvider(
        new Cesium.UrlTemplateImageryProvider({
          url: getTrafficTileTemplateUrl(),
          maximumLevel: 20,
          credit: "TomTom Live Traffic Flow",
        })
      );
    }
  }, [basemap, activeLayers?.TRAFFIC, status]);

  useEffect(() => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium || status !== "READY") return;

    const targetLat = selectedEntity?.latitude ?? fireSimulation?.lat ?? lat;
    const targetLon = selectedEntity?.longitude ?? fireSimulation?.lon ?? lon;

    if (targetLat === null || targetLon === null) {
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(20, 20, 14_000_000),
        duration: 1.0,
      });
      return;
    }

    const isFocused = Boolean(selectedEntity || fireSimulation);
    const targetCenter = Cesium.Cartesian3.fromDegrees(targetLon, targetLat, 20);
    const rangeM = selectedEntity ? 520 : fireSimulation ? 680 : 2800;
    const pitchRad = Cesium.Math.toRadians(selectedEntity || fireSimulation ? -35 : -55);
    const headingRad = Cesium.Math.toRadians(isFocused ? 30 : 0);
    viewer.camera.flyToBoundingSphere(new Cesium.BoundingSphere(targetCenter, 40), {
      offset: new Cesium.HeadingPitchRange(headingRad, pitchRad, rangeM),
      duration: 1.2,
    });
  }, [lat, lon, selectedEntity?.latitude, selectedEntity?.longitude, fireSimulation?.lat, fireSimulation?.lon, status]);

  useEffect(() => {
    const viewer = viewerRef.current;
    if (!viewer || status !== "READY" || !orbitBuilding) return;
    const timer = setInterval(() => {
      try {
        viewer.camera.rotateRight(0.008);
      } catch {
        // ignore
      }
    }, 35);
    return () => clearInterval(timer);
  }, [orbitBuilding, status]);

  useEffect(() => {
    const viewer = viewerRef.current;
    const Cesium = window.Cesium;
    if (!viewer || !Cesium || status !== "READY") return;

    viewer.entities.removeAll();

    // Find closest building polygon to selectedEntity or fireSimulation
    const focusLat = fireSimulation?.lat ?? selectedEntity?.latitude ?? null;
    const focusLon = fireSimulation?.lon ?? selectedEntity?.longitude ?? null;
    let closestIdx = -1;
    if (focusLat !== null && focusLon !== null && buildingsGeoJson && Array.isArray(buildingsGeoJson.features)) {
      let bestDist = 1e9;
      buildingsGeoJson.features.slice(0, 120).forEach((feat: any, idx: number) => {
        const ring = feat?.geometry?.coordinates?.[0];
        if (!Array.isArray(ring) || ring.length < 3) return;
        const avgLon = ring.reduce((s: number, c: [number, number]) => s + c[0], 0) / ring.length;
        const avgLat = ring.reduce((s: number, c: [number, number]) => s + c[1], 0) / ring.length;
        const d = (avgLat - focusLat) ** 2 + (avgLon - focusLon) ** 2;
        if (d < bestDist) {
          bestDist = d;
          closestIdx = idx;
        }
      });
    }

    // Extrude real OSM Building Footprints when available
    if (buildingsGeoJson && Array.isArray(buildingsGeoJson.features)) {
      buildingsGeoJson.features.slice(0, 120).forEach((feat: any, idx: number) => {
        const flat = sanitizePolygonDegrees(feat?.geometry?.coordinates?.[0]);
        if (!flat) return;
        const props = feat.properties || {};
        const heightM = Math.max(4, Number(props.height_m || 10));
        const isFireTarget = Boolean(fireSimulation && idx === closestIdx);
        const isSelectedTarget = Boolean(!fireSimulation && selectedEntity && idx === closestIdx);

        try {
          viewer.entities.add({
            name: props.name || "Building",
            description: `<p>Height: ${heightM}m (${props.height_source || "osm"})</p>${props.address ? `<p>${props.address}</p>` : ""}`,
            polygon: {
              hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
              height: 0,
              extrudedHeight: heightM,
              material: isFireTarget
                ? Cesium.Color.ORANGERED.withAlpha(0.84)
                : isSelectedTarget
                  ? Cesium.Color.fromCssColorString("#10b981").withAlpha(0.84)
                  : Cesium.Color.fromCssColorString("#1e293b").withAlpha(0.82),
              outline: true,
              outlineColor: isFireTarget
                ? Cesium.Color.ORANGE
                : isSelectedTarget
                  ? Cesium.Color.fromCssColorString("#34d399")
                  : Cesium.Color.fromCssColorString("#38bdf8").withAlpha(0.35),
            },
          });
        } catch {
          // skip malformed polygon
        }
      });
    }

    // Selected Entity Highlight Beacon (+ clearly labelled Representative Footprint if OSM lacks polygon geometry)
    if (selectedEntity) {
      if (closestIdx === -1) {
        const dLat = 0.00018;
        const dLon = 0.00022;
        const sLon = selectedEntity.longitude;
        const sLat = selectedEntity.latitude;
        viewer.entities.add({
          name: `${selectedEntity.name} (Representative Footprint)`,
          description: "<p>OSM building polygon unavailable at this coordinate — showing representative 3D marker volume.</p>",
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray([
              sLon - dLon, sLat - dLat,
              sLon + dLon, sLat - dLat,
              sLon + dLon, sLat + dLat,
              sLon - dLon, sLat + dLat,
            ]),
            height: 0,
            extrudedHeight: fireSimulation ? 24 : 20,
            material: fireSimulation
              ? Cesium.Color.ORANGERED.withAlpha(0.75)
              : Cesium.Color.fromCssColorString("#10b981").withAlpha(0.68),
            outline: true,
            outlineColor: fireSimulation ? Cesium.Color.ORANGE : Cesium.Color.fromCssColorString("#34d399"),
          },
        });
      }
      viewer.entities.add({
        name: selectedEntity.name,
        position: Cesium.Cartesian3.fromDegrees(selectedEntity.longitude, selectedEntity.latitude, 36),
        label: {
          text: selectedEntity.name,
          font: "12px sans-serif",
          fillColor: Cesium.Color.WHITE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 2,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cesium.Cartesian2(0, -24),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        point: {
          pixelSize: 15,
          color: fireSimulation ? Cesium.Color.ORANGERED : Cesium.Color.fromCssColorString("#10b981"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 2,
        },
        ellipse: {
          semiMinorAxis: 85,
          semiMajorAxis: 85,
          height: 1,
          material: (fireSimulation ? Cesium.Color.ORANGERED : Cesium.Color.fromCssColorString("#10b981")).withAlpha(0.18),
          outline: true,
          outlineColor: fireSimulation ? Cesium.Color.ORANGE : Cesium.Color.fromCssColorString("#34d399"),
        },
      });
    }

    // Roads GeoJSON overlay in 3D
    if (roadsGeoJson && Array.isArray(roadsGeoJson.features) && activeLayers.ROADS !== false) {
      roadsGeoJson.features.slice(0, 140).forEach((feat: any) => {
        const flat = sanitizeLineDegreesHeights(feat?.geometry?.coordinates, 3);
        if (!flat) return;
        viewer.entities.add({
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArrayHeights(flat),
            width: 2.5,
            material: Cesium.Color.fromCssColorString("#06b6d4").withAlpha(0.55),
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
            height: 1,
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
        position: Cesium.Cartesian3.fromDegrees(fLon, fLat, 24),
        label: {
          text: `SIMULATED FIRE: ${fireSimulation.label}`,
          font: "bold 12px sans-serif",
          fillColor: Cesium.Color.ORANGE,
          outlineColor: Cesium.Color.BLACK,
          outlineWidth: 3,
          style: Cesium.LabelStyle.FILL_AND_OUTLINE,
          pixelOffset: new Cesium.Cartesian2(0, -34),
          disableDepthTestDistance: Number.POSITIVE_INFINITY,
        },
        ellipsoid: {
          radii: new Cesium.Cartesian3(22 * spreadScale, 22 * spreadScale, 42),
          material: Cesium.Color.ORANGERED.withAlpha(0.95),
        },
        ellipse: {
          semiMinorAxis: radiusM,
          semiMajorAxis: radiusM,
          height: 2,
          material: Cesium.Color.ORANGE.withAlpha(0.26),
          outline: true,
          outlineColor: Cesium.Color.ORANGERED,
        },
      });

      const puffs = [0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
        const alt = 48 + idx * 32;
        const ent = viewer.entities.add({
          position: Cesium.Cartesian3.fromDegrees(fLon + idx * 0.00009, fLat + idx * 0.00006, alt),
          ellipsoid: {
            radii: new Cesium.Cartesian3((18 + idx * 6) * spreadScale, (18 + idx * 6) * spreadScale, 16 + idx * 4),
            material: Cesium.Color.DIMGRAY.withAlpha(Math.max(0.24, 0.7 - idx * 0.06)),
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
      const flat = sanitizeLineDegreesHeights(routeGeoJson.coordinates, 6);
      if (flat) {
        viewer.entities.add({
          name: "OSRM Emergency Route",
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArrayHeights(flat),
            width: 5,
            material: Cesium.Color.fromCssColorString("#22d3ee"),
          },
        });
      }
    }

    // Hazard-specific 3D Visualizations (Explicitly labelled SIMULATION / ILLUSTRATIVE)
    const hLat = selectedEntity?.latitude ?? fireSimulation?.lat ?? lat;
    const hLon = selectedEntity?.longitude ?? fireSimulation?.lon ?? lon;
    if (hazardMode && hLat !== null && hLon !== null) {
      if (hazardMode === "FLOOD") {
        viewer.entities.add({
          name: "SIMULATED FLOOD DEPTH ZONE (+2.5m)",
          position: Cesium.Cartesian3.fromDegrees(hLon, hLat, 0),
          ellipse: {
            semiMinorAxis: 450,
            semiMajorAxis: 450,
            height: 0,
            extrudedHeight: 2.5,
            material: Cesium.Color.fromCssColorString("#0284c7").withAlpha(0.42),
            outline: true,
            outlineColor: Cesium.Color.CYAN,
          },
        });
      } else if (hazardMode === "EARTHQUAKE") {
        [180, 360, 560].forEach((rM, i) => {
          viewer.entities.add({
            name: `ILLUSTRATIVE SEISMIC WAVE RING ${i + 1}`,
            position: Cesium.Cartesian3.fromDegrees(hLon, hLat, 8),
            ellipse: {
              semiMinorAxis: rM,
              semiMajorAxis: rM,
              height: 2,
              material: Cesium.Color.AMBER.withAlpha(0.14 - i * 0.03),
              outline: true,
              outlineColor: Cesium.Color.ORANGE,
            },
          });
        });
      } else if (hazardMode === "ACCIDENT" || hazardMode === "COLLAPSE") {
        viewer.entities.add({
          name: `SIMULATED ${hazardMode} PERIMETER`,
          position: Cesium.Cartesian3.fromDegrees(hLon, hLat, 10),
          ellipse: {
            semiMinorAxis: 220,
            semiMajorAxis: 220,
            height: 2,
            material: Cesium.Color.CRIMSON.withAlpha(0.28),
            outline: true,
            outlineColor: Cesium.Color.RED,
          },
        });
      }
    }

    // Animated Simulated Ambulance along OSRM Route to Hospital
    if (ambulanceAnimation && ambulanceAnimation.active && ambulanceAnimation.coordinates.length >= 2) {
      const coords = ambulanceAnimation.coordinates;
      const flatAmb = sanitizeLineDegreesHeights(coords, 6);
      if (flatAmb) {
        viewer.entities.add({
          name: `SIMULATED AMBULANCE ROUTE → ${ambulanceAnimation.hospitalName}`,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArrayHeights(flatAmb),
            width: 6,
            material: Cesium.Color.fromCssColorString("#10b981"),
          },
        });
      }
      const idxFloat = Math.max(0, Math.min(coords.length - 1, ambulanceAnimation.progress * (coords.length - 1)));
      const i0 = Math.floor(idxFloat);
      const i1 = Math.min(coords.length - 1, i0 + 1);
      const frac = idxFloat - i0;
      const curLon = coords[i0][0] + (coords[i1][0] - coords[i0][0]) * frac;
      const curLat = coords[i0][1] + (coords[i1][1] - coords[i0][1]) * frac;

      viewer.entities.add({
        name: `SIMULATED EMS UNIT (${ambulanceAnimation.status})`,
        description: `<p><strong>SIMULATED VEHICLE MOVEMENT</strong> along verified OSRM route to ${ambulanceAnimation.hospitalName}.</p>`,
        position: Cesium.Cartesian3.fromDegrees(curLon, curLat, 18),
        ellipsoid: {
          radii: new Cesium.Cartesian3(14, 14, 10),
          material: Cesium.Color.WHITE,
        },
        point: {
          pixelSize: 16,
          color: Cesium.Color.fromCssColorString("#ef4444"),
          outlineColor: Cesium.Color.WHITE,
          outlineWidth: 3,
        },
      });
    }

    return () => {
      if (smokeTimer) clearInterval(smokeTimer);
    };
  }, [lat, lon, pois, incidents, earthquakes, buildingsGeoJson, roadsGeoJson, routeGeoJson, activeLayers, selectedEntity, ambulanceAnimation, hazardMode, fireSimulation, spreadStepIdx, status]);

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
