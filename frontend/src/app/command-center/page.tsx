"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudSun,
  Compass,
  Crosshair,
  Flame,
  Layers,
  Navigation,
  RefreshCw,
  ShieldAlert,
  Wind,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  createCityWebSocket,
  fetchActiveIncidents,
  fetchBuildings,
  fetchCityState,
  fetchDemoOverview,
  fetchPublicAlerts,
  fetchRadiusIntel,
  fetchRoadNetwork,
  fetchRoute,
} from "@/lib/api";
import { cacheFacilitiesLocally, getCachedFacilitiesLocally } from "@/lib/offlineQueue";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { CityMapLibre, MapPOI } from "@/components/CityMapLibre";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { StatusBadge } from "@/components/StatusBadge";
import {
  AmbulancePhase,
  BuildingIntelligencePanel,
  SelectedBuildingTarget,
} from "@/components/BuildingIntelligencePanel";

const ALL_17_LAYERS = [
  { key: "SATELLITE", label: "Satellite" },
  { key: "ROADS", label: "Roads" },
  { key: "TRAFFIC", label: "Traffic" },
  { key: "HOSPITALS", label: "Hospitals" },
  { key: "EMERGENCY", label: "Emergency" },
  { key: "POLICE", label: "Police" },
  { key: "FIRE_STATIONS", label: "Fire" },
  { key: "HYDRANTS", label: "Hydrants" },
  { key: "PHARMACIES", label: "Pharmacies" },
  { key: "SHELTERS", label: "Shelters" },
  { key: "EARTHQUAKES", label: "Earthquakes" },
  { key: "FLOOD_ALERTS", label: "Disasters" },
  { key: "WEATHER", label: "Weather" },
  { key: "AIR_QUALITY", label: "Air Quality" },
  { key: "INCIDENTS", label: "Incidents" },
  { key: "TRANSIT", label: "Transit" },
];

export default function CommandCenterPage() {
  const { location, requestBrowserGPS, isOperator } = useAuth();
  const [intel, setIntel] = useState<any>(null);
  const [fastTelemetry, setFastTelemetry] = useState<any>(null);
  const [roadsGeoJson, setRoadsGeoJson] = useState<any>(null);
  const [buildingsGeoJson, setBuildingsGeoJson] = useState<any>(null);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [gdacsAlerts, setGdacsAlerts] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [selectedCat, setSelectedCat] = useState("HOSPITALS");
  const [routeInfo, setRouteInfo] = useState<any>(null);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [mobileSheet, setMobileSheet] = useState<"none" | "layers" | "telemetry">("none");
  const [engineMode, setEngineMode] = useState<"MAPLIBRE" | "CESIUM">("MAPLIBRE");
  const [fireSimActive, setFireSimActive] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<SelectedBuildingTarget | null>(null);
  const [orbitBuilding, setOrbitBuilding] = useState(false);
  const [hazardMode, setHazardMode] = useState<"FIRE" | "FLOOD" | "EARTHQUAKE" | "ACCIDENT" | "COLLAPSE" | "MEDICAL" | null>(null);
  const [ambulancePhase, setAmbulancePhase] = useState<AmbulancePhase>("IDLE");
  const [ambulanceProgress, setAmbulanceProgress] = useState(0);
  const [ambulanceCoords, setAmbulanceCoords] = useState<[number, number][]>([]);
  const [ambulanceRouteMeta, setAmbulanceRouteMeta] = useState<{ distance_km?: number; duration_min?: number; origin?: string } | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [demoData, setDemoData] = useState<any>(null);

  const [activeLayers, setActiveLayers] = useState<Record<string, boolean>>({
    SATELLITE: false,
    ROADS: true,
    TRAFFIC: true,
    HOSPITALS: true,
    EMERGENCY: true,
    POLICE: true,
    FIRE_STATIONS: true,
    HYDRANTS: true,
    PHARMACIES: false,
    SHELTERS: true,
    EARTHQUAKES: true,
    FLOOD_ALERTS: true,
    WEATHER: true,
    AIR_QUALITY: true,
    INCIDENTS: true,
    TRANSIT: true,
  });

  useEffect(() => {
    if (location.status === "PERMISSION_REQUIRED" && location.lat === null) {
      requestBrowserGPS();
    }
    fetchCityState().then((d) => setFastTelemetry(d)).catch(() => {});
  }, []);

  const loadGeospatialContext = async (lat: number, lon: number, r: number) => {
    setLoading(true);
    setError(null);
    const cacheKey = `radius:${lat.toFixed(2)}:${lon.toFixed(2)}:${r}`;
    // Fetch fast telemetry immediately (Open-Meteo, AQI, USGS, TomTom) without waiting for Overpass
    fetchCityState(lat, lon)
      .then((cs) => {
        setFastTelemetry(cs);
        if (cs?.gdacs_alerts) setGdacsAlerts(cs.gdacs_alerts);
      })
      .catch(() => {});

    try {
      const [intelData, roadsData, buildingsData, alertsData] = await Promise.all([
        fetchRadiusIntel(lat, lon, r, "ALL"),
        fetchRoadNetwork(lat, lon, Math.min(r, 4)).catch(() => null),
        fetchBuildings(lat, lon, 380).catch(() => null),
        fetchPublicAlerts(lat, lon).catch(() => null),
      ]);
      setIntel(intelData);
      if (roadsData?.geojson) setRoadsGeoJson(roadsData.geojson);
      if (buildingsData?.geojson) setBuildingsGeoJson(buildingsData.geojson);
      if (alertsData?.gdacs) setGdacsAlerts(alertsData.gdacs);
      await cacheFacilitiesLocally(cacheKey, intelData);
    } catch (err: any) {
      const cached = await getCachedFacilitiesLocally(cacheKey);
      if (cached) {
        setIntel({ ...cached.data, pois_status: "STALE", pois_fetched_at: cached.cached_at });
      } else {
        setError(err?.message || "Failed to load spatial intelligence");
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (location.lat !== null && location.lon !== null) {
      loadGeospatialContext(location.lat, location.lon, radiusKm);
    }
  }, [location.lat, location.lon, radiusKm]);

  useEffect(() => {
    if (!isOperator) return;
    fetchActiveIncidents()
      .then((res) => setIncidents(res.incidents || []))
      .catch(() => {});

    const ws = createCityWebSocket((evt) => {
      if (evt?.event_type === "INCIDENT_RECEIVED" || evt?.event_type === "INCIDENT_UPDATED") {
        fetchActiveIncidents()
          .then((res) => setIncidents(res.incidents || []))
          .catch(() => {});
      }
    });
    return () => {
      ws?.close();
    };
  }, [isOperator]);

  const handleRouteToPOI = async (poi: MapPOI) => {
    if (location.lat === null || location.lon === null) return;
    try {
      const res = await fetchRoute(location.lat, location.lon, poi.latitude, poi.longitude, "driving");
      if (res.primary_route) {
        setRouteInfo({ target: poi.name, ...res.primary_route, status: res.status });
      }
    } catch {
      // ignore
    }
  };

  const handleInspectTarget = async (poi: MapPOI) => {
    setHazardMode(null);
    setFireSimActive(false);
    setAmbulancePhase("IDLE");
    setSelectedTarget({
      id: poi.id,
      name: poi.name,
      category: poi.category || selectedCat,
      latitude: poi.latitude,
      longitude: poi.longitude,
      phone: poi.phone,
      opening_hours: poi.opening_hours,
      source: poi.source || "OpenStreetMap Overpass",
    });
    try {
      const [bldRes, rdRes] = await Promise.all([
        fetchBuildings(poi.latitude, poi.longitude, 320),
        fetchRoadNetwork(poi.latitude, poi.longitude, 1.5),
      ]);
      if (bldRes?.geojson) {
        setBuildingsGeoJson(bldRes.geojson);
        const feat = (bldRes.geojson.features || [])[0];
        if (feat?.properties) {
          setSelectedTarget((prev) =>
            prev
              ? {
                  ...prev,
                  height_m: feat.properties.height_m || null,
                  height_source: feat.properties.height_source || null,
                  address: feat.properties.address || prev.address,
                }
              : prev
          );
        }
      }
      if (rdRes?.geojson) setRoadsGeoJson(rdRes.geojson);
    } catch {
      // keep map functional even if building footprint lookup fails
    }
  };

  useEffect(() => {
    if (ambulancePhase === "IDLE" || ambulancePhase === "COMPLETED") return;
    const timer = setInterval(() => {
      setAmbulanceProgress((p) => {
        const next = p + 0.04;
        if (next >= 1.0) {
          setAmbulancePhase("COMPLETED");
          return 1.0;
        }
        if (next > 0.88) setAmbulancePhase("AT_HOSPITAL");
        else if (next > 0.65) setAmbulancePhase("ARRIVING");
        else if (next > 0.15) setAmbulancePhase("EN_ROUTE");
        return next;
      });
    }, 350);
    return () => clearInterval(timer);
  }, [ambulancePhase]);

  const handleSimulateAmbulance = async () => {
    if (!selectedTarget) return;
    const startLat = selectedTarget.latitude + 0.011;
    const startLon = selectedTarget.longitude - 0.011;
    setEngineMode("CESIUM");
    setAmbulanceProgress(0);
    setAmbulancePhase("DISPATCHED");
    try {
      const r = await fetchRoute(startLat, startLon, selectedTarget.latitude, selectedTarget.longitude, "driving");
      const coords = r?.primary_route?.geometry?.coordinates || [
        [startLon, startLat],
        [selectedTarget.longitude, selectedTarget.latitude],
      ];
      setAmbulanceCoords(coords);
      setAmbulanceRouteMeta({
        distance_km: r?.primary_route?.distance_km ?? 1.6,
        duration_min: r?.primary_route?.duration_min ?? 4.2,
        origin: "Simulated Dispatch Point",
      });
    } catch {
      setAmbulanceCoords([
        [startLon, startLat],
        [selectedTarget.longitude, selectedTarget.latitude],
      ]);
    }
  };

  const handleToggleDemoMode = async () => {
    const next = !demoMode;
    setDemoMode(next);
    if (next && !demoData) {
      try {
        const res = await fetchDemoOverview(15);
        setDemoData(res);
      } catch {
        // ignore
      }
    }
  };

  const weather = intel?.weather?.status === "LIVE" ? intel.weather : (fastTelemetry?.weather || intel?.weather);
  const aqi = intel?.air_quality?.status === "LIVE" ? intel.air_quality : (fastTelemetry?.air_quality || intel?.air_quality);
  const quakes = intel?.earthquakes?.status === "LIVE" ? intel.earthquakes : (fastTelemetry?.earthquakes || intel?.earthquakes);
  const traffic = intel?.traffic?.status === "LIVE" ? intel.traffic : (fastTelemetry?.traffic || intel?.traffic);
  const pendingFallback = loading ? "LOADING" : location.lat === null ? "LOCATION_REQUIRED" : "UNAVAILABLE";
  const categories: Record<string, MapPOI[]> = intel?.categories || {};
  const activeList = categories[selectedCat] || [];

  const fireSimulation =
    fireSimActive && (selectedTarget || (location.lat !== null && location.lon !== null))
      ? {
          lat: selectedTarget?.latitude ?? location.lat!,
          lon: selectedTarget?.longitude ?? location.lon!,
          label: selectedTarget ? `Fire Sim @ ${selectedTarget.name}` : `Fire Drill @ ${location.city || "Active Area"}`,
          radiusMeters: 320,
        }
      : null;

  return (
    <div className="relative flex flex-col gap-2 h-[calc(100dvh-8.5rem)] lg:h-[calc(100vh-5rem)] min-h-[500px]">
      {/* Top Bar */}
      <div className="surface-panel rounded-xl p-2.5 flex flex-col gap-2 z-20">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex-1 min-w-[260px]">
            <LocationSelectorBar compact />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg bg-slate-900 border border-slate-700 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setEngineMode("MAPLIBRE")}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  engineMode === "MAPLIBRE" ? "bg-cyan-500/20 text-cyan-200" : "text-slate-400 hover:text-white"
                }`}
              >
                2D MapLibre
              </button>
              <button
                type="button"
                onClick={() => setEngineMode("CESIUM")}
                className={`px-2.5 py-1 rounded-md font-medium ${
                  engineMode === "CESIUM" ? "bg-purple-500/25 text-purple-200" : "text-slate-400 hover:text-white"
                }`}
              >
                3D CesiumJS
              </button>
            </div>

            {location.lat !== null && (
              <button
                type="button"
                onClick={() => {
                  setFireSimActive((v) => {
                    const next = !v;
                    if (next) setEngineMode("CESIUM");
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                  fireSimActive
                    ? "bg-orange-600 text-white border-orange-500"
                    : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-orange-300"
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{fireSimActive ? "Stop 3D Fire Sim" : "3D Fire Sim"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleDemoMode}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                demoMode
                  ? "bg-amber-500/20 border-amber-500/50 text-amber-200"
                  : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
              }`}
            >
              <span>{demoMode ? "DEMO DATA — SYNTHETIC (ON)" : "Demo Mode"}</span>
            </button>

            <Link
              href="/citizen"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-xs font-semibold text-white"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">SOS</span>
            </Link>

            {location.lat !== null && location.lon !== null && (
              <button
                type="button"
                onClick={() => loadGeospatialContext(location.lat!, location.lon!, radiusKm)}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              </button>
            )}
          </div>
        </div>
        {error && <div className="text-xs text-rose-300 bg-rose-500/10 px-2.5 py-1 rounded">{error}</div>}
        {demoMode && (
          <div className="text-[11px] text-amber-200 bg-amber-500/15 border border-amber-500/35 px-3 py-1 rounded flex flex-wrap justify-between items-center gap-2">
            <span>
              <strong>DEMO DATA — SYNTHETIC:</strong> Displaying isolated Faker demo sandbox ({demoData?.citizen_count ?? 1000} synthetic citizens, {demoData?.entity_counts?.EMERGENCY_REPORT ?? 50} demo emergencies). Synthetic records cannot dispatch real units.
            </span>
          </div>
        )}
      </div>

      {/* Main Map Area */}
      <div className="relative flex-1 min-h-0 rounded-xl overflow-hidden">
        {engineMode === "CESIUM" ? (
          <CesiumGlobe3D
            lat={location.lat}
            lon={location.lon}
            pois={categories}
            incidents={incidents}
            earthquakes={quakes?.events || []}
            buildingsGeoJson={buildingsGeoJson}
            roadsGeoJson={roadsGeoJson}
            routeGeoJson={routeInfo?.geometry || null}
            activeLayers={activeLayers}
            selectedEntity={selectedTarget}
            ambulanceAnimation={
              ambulancePhase !== "IDLE" && selectedTarget
                ? {
                    active: true,
                    status: ambulancePhase,
                    coordinates: ambulanceCoords,
                    progress: ambulanceProgress,
                    hospitalName: selectedTarget.name,
                  }
                : null
            }
            hazardMode={hazardMode}
            orbitBuilding={orbitBuilding}
            fireSimulation={fireSimulation}
            heightClass="h-full w-full"
          />
        ) : (
          <CityMapLibre
            lat={location.lat}
            lon={location.lon}
            pois={categories}
            incidents={incidents}
            earthquakes={quakes?.events || []}
            roadsGeoJson={roadsGeoJson}
            trafficFlowGeoJson={traffic?.flow_geojson || null}
            trafficIncidents={traffic?.incidents || []}
            enableTrafficTiles={traffic?.tile_layer_enabled}
            routeGeoJson={routeInfo?.geometry || null}
            activeLayers={activeLayers}
            initial3D={false}
            onSelectPoi={(poi) => handleInspectTarget(poi)}
            onSelectIncident={(inc) => {
              if (inc.latitude !== null && inc.longitude !== null) {
                handleInspectTarget({
                  id: inc.id,
                  name: `${inc.tracking_id} — ${inc.title}`,
                  category: inc.category,
                  latitude: inc.latitude,
                  longitude: inc.longitude,
                  source: "CityVerse Incident DB",
                });
              }
            }}
            heightClass="h-full w-full"
          />
        )}

        {location.lat === null && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 w-[92%] max-w-md">
            <div className="surface-elevated rounded-2xl p-4 text-center space-y-2.5 shadow-2xl border border-cyan-500/30">
              <div className="flex items-center justify-center gap-2">
                <Crosshair className="w-4 h-4 text-cyan-400" />
                <h1 className="text-sm font-semibold text-white">Location Intelligence Initialization</h1>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                {location.status === "DETECTING"
                  ? "Requesting your browser GPS coordinates..."
                  : location.errorMessage || "Grant browser GPS permission or search for any city above."}
              </p>
              <button
                type="button"
                onClick={() => requestBrowserGPS()}
                disabled={location.status === "DETECTING"}
                className="w-full py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs inline-flex items-center justify-center gap-2"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{location.status === "DETECTING" ? "Detecting..." : "Use My Current GPS Location"}</span>
              </button>
            </div>
          </div>
        )}

        {/* Left Panel */}
        <div
          className={`hidden md:flex flex-col absolute top-14 left-3 bottom-12 z-10 transition-all duration-200 ${
            showLeftPanel ? "w-72 xl:w-80" : "w-9"
          }`}
        >
          {showLeftPanel ? (
            <div className="surface-panel rounded-xl p-3 flex flex-col gap-2.5 h-full overflow-hidden shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Layers &amp; Nearby Facilities</span>
                </span>
                <button type="button" onClick={() => setShowLeftPanel(false)} className="p-1 rounded hover:bg-slate-800 text-slate-400">
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto pr-1">
                {ALL_17_LAYERS.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    onClick={() => setActiveLayers((prev) => ({ ...prev, [l.key]: !prev[l.key] }))}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium border ${
                      activeLayers[l.key]
                        ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200"
                        : "bg-slate-900/80 border-slate-800 text-slate-400"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
                <span className="text-[11px] font-medium text-slate-300 flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-cyan-400" /> OSM Infrastructure
                </span>
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                  className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[11px] text-slate-200"
                >
                  <option value={2}>2 km</option>
                  <option value={5}>5 km</option>
                  <option value={10}>10 km</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-1">
                {["HOSPITALS", "POLICE", "FIRE_STATIONS", "HYDRANTS", "SHELTERS", "TRANSIT"].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSelectedCat(c)}
                    className={`px-1.5 py-0.5 rounded text-[10px] ${
                      selectedCat === c ? "bg-slate-800 text-cyan-300" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {c.replace("_", " ")} ({(categories[c] || []).length})
                  </button>
                ))}
              </div>

              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                {activeList.length === 0 ? (
                  <div className="text-[11px] text-slate-500 py-4 text-center">
                    {location.lat === null ? "Waiting for location..." : `No ${selectedCat.toLowerCase()} within ${radiusKm} km.`}
                  </div>
                ) : (
                  activeList.map((poi) => (
                    <div
                      key={poi.id}
                      onClick={() => handleInspectTarget(poi)}
                      className={`p-2 rounded-lg border text-[11px] space-y-0.5 cursor-pointer transition-colors ${
                        selectedTarget?.id === poi.id
                          ? "bg-emerald-500/15 border-emerald-500/45"
                          : "bg-slate-900/85 border-slate-800 hover:border-cyan-500/40"
                      }`}
                    >
                      <div className="flex justify-between gap-1">
                        <span className="font-medium text-white truncate">{poi.name}</span>
                        <span className="font-mono text-cyan-300 shrink-0">
                          {poi.distance_km}km {poi.direction}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-[10px] text-slate-400">
                        <span className="text-emerald-300">Inspect 3D</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRouteToPOI(poi);
                          }}
                          className="text-cyan-400 hover:text-cyan-300 font-medium"
                        >
                          Route →
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setShowLeftPanel(true)} className="surface-panel rounded-lg p-2 text-cyan-300 hover:text-white">
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right Panel */}
        <div
          className={`hidden lg:flex flex-col absolute top-14 right-12 bottom-12 z-10 transition-all duration-200 ${
            showRightPanel ? "w-72 xl:w-[320px]" : "w-9"
          }`}
        >
          {showRightPanel ? (
            selectedTarget ? (
              <BuildingIntelligencePanel
                target={selectedTarget}
                geometryQuality={
                  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
                    ? "Google Photorealistic 3D Tiles"
                    : selectedTarget.height_m
                      ? "OSM 3D Height Extrusion (Non-Photorealistic)"
                      : "OSM 2D Footprint + Standard Extrusion"
                }
                ambulancePhase={ambulancePhase}
                ambulanceRouteMeta={ambulanceRouteMeta}
                fireSimActive={fireSimActive}
                orbitActive={orbitBuilding}
                onClose={() => {
                  setSelectedTarget(null);
                  setOrbitBuilding(false);
                  setHazardMode(null);
                  setAmbulancePhase("IDLE");
                }}
                onFocus3D={() => setEngineMode("CESIUM")}
                onToggleOrbit={() => {
                  setEngineMode("CESIUM");
                  setOrbitBuilding((v) => !v);
                }}
                onSimulateAmbulanceToHospital={handleSimulateAmbulance}
                onToggleFireSim={() => {
                  setEngineMode("CESIUM");
                  setFireSimActive((v) => !v);
                }}
                onTriggerHazardMode={(mode) => {
                  setEngineMode("CESIUM");
                  setHazardMode((prev) => (prev === mode ? null : mode));
                }}
              />
            ) : (
            <div className="surface-panel rounded-xl p-3 flex flex-col gap-2.5 h-full overflow-y-auto shadow-xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Live Environmental &amp; Hazard Feed</span>
                <button type="button" onClick={() => setShowRightPanel(false)} className="p-1 rounded hover:bg-slate-800 text-slate-400">
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {activeLayers.WEATHER && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <CloudSun className="w-3.5 h-3.5 text-cyan-400" /> Open-Meteo
                    </span>
                    <StatusBadge status={weather?.status || pendingFallback} timestamp={weather?.fetched_at} />
                  </div>
                  {weather?.temp_c !== undefined && (
                    <div className="text-sm font-semibold text-white">
                      {weather.temp_c}°C • <span className="text-xs font-normal text-slate-300">{weather.weather_condition}</span>
                    </div>
                  )}
                </div>
              )}

              {activeLayers.AIR_QUALITY && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Wind className="w-3.5 h-3.5 text-emerald-400" /> Air Quality
                    </span>
                    <StatusBadge status={aqi?.status || pendingFallback} timestamp={aqi?.fetched_at} />
                  </div>
                  {aqi?.aqi !== undefined && (
                    <div className="text-xs text-slate-200">
                      US AQI <strong className="text-white">{aqi.aqi}</strong> ({aqi.category}) • PM2.5: {aqi.pm25}
                    </div>
                  )}
                </div>
              )}

              {activeLayers.TRAFFIC && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <Navigation className="w-3.5 h-3.5 text-purple-400" /> Traffic Flow
                    </span>
                    <StatusBadge status={traffic?.status || pendingFallback} timestamp={traffic?.fetched_at} />
                  </div>
                  <div className="text-[11px] text-slate-300 space-y-0.5">
                    {traffic?.status === "LIVE" ? (
                      <>
                        <div>
                          <strong className="text-white">{traffic.current_speed_kmh} km/h</strong> (Free-flow {traffic.free_flow_speed_kmh} km/h) • {traffic.congestion_level}
                        </div>
                        <div className="text-[10px] text-cyan-300">
                          {traffic.sample_segments?.length || 0} arterial corridors · {traffic.incidents?.length || 0} live incidents
                        </div>
                      </>
                    ) : (
                      "Live speed requires TOMTOM_API_KEY. OSRM routing is LIVE."
                    )}
                  </div>
                </div>
              )}

              {activeLayers.EARTHQUAKES && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-400" /> USGS Seismic
                    </span>
                    <StatusBadge status={quakes?.status || pendingFallback} timestamp={quakes?.fetched_at} />
                  </div>
                  {(quakes?.events || []).slice(0, 2).map((q: any, i: number) => (
                    <div key={i} className="text-[11px] text-slate-300 truncate">
                      {q.title} {q.distance_km !== undefined ? `(${q.distance_km} km)` : ""}
                    </div>
                  ))}
                </div>
              )}

              {activeLayers.FLOOD_ALERTS && gdacsAlerts && (
                <div className="p-2.5 rounded-lg bg-slate-900/85 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">GDACS Disasters</span>
                    <StatusBadge status={gdacsAlerts.status || "UNAVAILABLE"} timestamp={gdacsAlerts.fetched_at} />
                  </div>
                  {(gdacsAlerts.events || []).slice(0, 2).map((ev: any, i: number) => (
                    <div key={i} className="text-[11px] text-amber-300 truncate">
                      {ev.title} ({ev.alert_level})
                    </div>
                  ))}
                </div>
              )}

              {routeInfo && (
                <div className="p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-xs space-y-1">
                  <div className="font-semibold text-cyan-300">OSRM Route → {routeInfo.target}</div>
                  <div className="text-white">
                    {routeInfo.distance_km} km • {routeInfo.duration_min} min
                  </div>
                  <button type="button" onClick={() => setRouteInfo(null)} className="text-[10px] text-slate-400 hover:text-white">
                    Clear Route
                  </button>
                </div>
              )}
            </div>
            )
          ) : (
            <button type="button" onClick={() => setShowRightPanel(true)} className="surface-panel rounded-lg p-2 text-cyan-300 hover:text-white">
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Mobile Sheet Triggers */}
        <div className="lg:hidden absolute bottom-14 left-3 z-20 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileSheet((s) => (s === "layers" ? "none" : "layers"))}
            className="md:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border bg-slate-900/90 border-slate-700 text-slate-200 shadow-lg"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Layers &amp; OSM</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileSheet((s) => (s === "telemetry" ? "none" : "telemetry"))}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border bg-slate-900/90 border-slate-700 text-slate-200 shadow-lg"
          >
            <CloudSun className="w-3.5 h-3.5" />
            <span>Live Feed</span>
          </button>
        </div>

        {mobileSheet !== "none" && (
          <div className="lg:hidden absolute inset-x-2 bottom-12 z-30 max-h-[65%] surface-elevated rounded-xl p-3.5 overflow-y-auto shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-xs font-semibold text-white">
                {mobileSheet === "layers" ? "Layers & Nearby Facilities" : "Live Telemetry"}
              </span>
              <button type="button" onClick={() => setMobileSheet("none")} className="text-xs text-slate-300 px-2 py-0.5 rounded bg-slate-800">
                Close
              </button>
            </div>
            {mobileSheet === "layers" ? (
              <div className="flex flex-wrap gap-1.5">
                {ALL_17_LAYERS.map((l) => (
                  <button
                    key={l.key}
                    type="button"
                    onClick={() => setActiveLayers((prev) => ({ ...prev, [l.key]: !prev[l.key] }))}
                    className={`px-2 py-1 rounded text-[11px] border ${
                      activeLayers[l.key] ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-200" : "bg-slate-900 border-slate-800 text-slate-400"
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="p-2 rounded bg-slate-900 border border-slate-800 flex justify-between">
                  <span>Weather: {weather?.temp_c !== undefined ? `${weather.temp_c}°C` : "—"}</span>
                  <StatusBadge status={weather?.status || "UNAVAILABLE"} />
                </div>
                <div className="p-2 rounded bg-slate-900 border border-slate-800 flex justify-between">
                  <span>AQI: {aqi?.aqi ?? "—"}</span>
                  <StatusBadge status={aqi?.status || "UNAVAILABLE"} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Incident & Event Timeline Strip */}
      <div className="hidden sm:flex items-center justify-between gap-3 px-3 py-1.5 surface-panel rounded-xl text-[11px] text-slate-300">
        <div className="flex items-center gap-2 overflow-x-auto">
          <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          <span className="font-semibold text-white shrink-0">Timeline:</span>
          {incidents.length === 0 ? (
            <span className="text-slate-400">
              {isOperator ? "No active incidents reported." : "Sign in as Operator/Department for live incident queue."}
            </span>
          ) : (
            incidents.slice(0, 4).map((inc) => (
              <span key={inc.id} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 shrink-0">
                <strong className="text-red-300">{inc.tracking_id}</strong> ({inc.status})
              </span>
            ))
          )}
        </div>
        <span className="font-mono text-[10px] text-slate-400 shrink-0">
          {location.lat !== null ? `${location.lat.toFixed(4)}, ${location.lon?.toFixed(4)}` : "No GPS Fix"}
        </span>
      </div>
    </div>
  );
}
