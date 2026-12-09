import React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export default function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto space-y-6 py-4">
      <div className="surface-panel rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold">
          <ShieldCheck className="w-4 h-4" />
          <span>ABOUT CITYVERSE OS</span>
        </div>
        <h1 className="text-2xl font-bold text-white">Understand Your City. Protect Your People. Respond Smarter.</h1>
        <p className="text-sm text-slate-300 leading-relaxed">
          CityVerse OS is an open-architecture Smart City Digital Twin and Emergency Operations platform.
          Every map layer, environmental metric, and emergency workflow is designed around real geographic
          coordinates and strict data-source transparency.
        </p>
      </div>

      <div className="surface-panel rounded-2xl p-6 space-y-3 text-xs text-slate-300">
        <h2 className="text-base font-semibold text-white">Verified Data Providers &amp; Coverage</h2>
        <ul className="space-y-2 list-disc list-inside">
          <li><strong>2D Maps &amp; Infrastructure</strong>: OpenStreetMap, Overpass API, Nominatim (geocoding), and OSRM (road-network routing).</li>
          <li><strong>3D Globe &amp; City</strong>: CesiumJS + Esri World Imagery, with optional Cesium Ion World Terrain / OSM Buildings and Google Photorealistic 3D Tiles when configured.</li>
          <li><strong>Weather &amp; Air Quality</strong>: Open-Meteo Forecast &amp; Air Quality APIs (plus optional OpenAQ v3).</li>
          <li><strong>Seismic &amp; Disasters</strong>: USGS Earthquake Hazards GeoJSON feed &amp; GDACS Global Disaster Alerts.</li>
          <li><strong>Traffic Flow</strong>: Optional TomTom Traffic Flow adapter; when unconfigured, traffic speed is explicitly marked unavailable rather than simulated.</li>
        </ul>
        <div className="pt-2">
          <Link href="/explore" className="text-cyan-400 hover:text-cyan-300 font-medium">
            Explore your city now →
          </Link>
        </div>
      </div>
    </div>
  );
}
