"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Box,
  Compass,
  Flame,
  Globe2,
  Hospital,
  Layers,
  Navigation,
  Shield,
  ShieldCheck,
  Siren,
  Sparkles,
  Users,
  Wind,
} from "lucide-react";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { getPortalForRole, useAuth } from "@/lib/auth";

const CAPABILITIES = [
  {
    title: "1. City Digital Twin",
    desc: "Explore 2D OpenStreetMap streets, satellite imagery, and CesiumJS 3D city geometry with building footprints and height data.",
    href: "/digital-twin",
    icon: Box,
    accent: "text-purple-400",
  },
  {
    title: "2. Traffic Intelligence",
    desc: "Real road-network routing via OSRM, alternative emergency corridors, intersection analytics, and optional TomTom live traffic flow.",
    href: "/traffic",
    icon: Navigation,
    accent: "text-cyan-400",
  },
  {
    title: "3. Emergency Response",
    desc: "Building-level 3D incident inspection, fire & smoke simulation, nearby hydrants, and verified operator dispatch.",
    href: "/emergency",
    icon: Flame,
    accent: "text-orange-400",
  },
  {
    title: "4. Citizen Services",
    desc: "Location-aware SOS reporting, photo attachments, offline IndexedDB queue, and live incident status tracking.",
    href: "/citizen",
    icon: Compass,
    accent: "text-amber-400",
  },
  {
    title: "5. Department Coordination",
    desc: "Dedicated role-based portals for Police, Fire, Hospitals, Ambulance/EMS, and City Operations.",
    href: "/operations",
    icon: Shield,
    accent: "text-blue-400",
  },
  {
    title: "6. Environmental Intelligence",
    desc: "Live Open-Meteo & OpenWeatherMap telemetry, air quality (PM2.5 / US AQI), USGS seismic activity, and GDACS disaster alerts.",
    href: "/explore",
    icon: Wind,
    accent: "text-emerald-400",
  },
];

const WORKFLOW_STEPS = [
  { step: "01", title: "Citizen Report", desc: "A citizen submits an SOS or incident with GPS or manual location." },
  { step: "02", title: "Location Identification", desc: "Reverse geocoding and OSM queries locate the street and nearby building." },
  { step: "03", title: "Incident Verification", desc: "Authorized operators review the report and verify severity." },
  { step: "04", title: "3D City Inspection", desc: "Teams inspect surrounding buildings, roads, and hydrants in 3D." },
  { step: "05", title: "Resource Dispatch", desc: "Available Fire, Police, or EMS units are assigned to the incident." },
  { step: "06", title: "Emergency Routing", desc: "Road-network routes and travel times are calculated from unit locations." },
  { step: "07", title: "Department Coordination", desc: "Police, Fire, EMS, and Hospitals receive role-scoped updates." },
  { step: "08", title: "Incident Resolution", desc: "Every status transition is persisted with timestamps in the audit trail." },
];

const DEPARTMENTS = [
  { title: "Citizens", href: "/citizen", icon: Compass, desc: "Report emergencies, share GPS, track status, and find nearby facilities." },
  { title: "Police", href: "/police", icon: Shield, desc: "Manage road closures, public safety incidents, and patrol coordination." },
  { title: "Fire Department", href: "/fire", icon: Flame, desc: "Inspect 3D fire & smoke scenes, nearby hydrants, and dispatch fire units." },
  { title: "Hospitals", href: "/hospital", icon: Hospital, desc: "Monitor ER/ICU capacity, receive trauma intake alerts, and coordinate arrivals." },
  { title: "Ambulance / EMS", href: "/ambulance", icon: Siren, desc: "View assigned calls, dual-leg incident-to-hospital routes, and log arrival." },
  { title: "City Operations", href: "/operations", icon: Activity, desc: "Monitor citywide incidents, traffic, hazards, and multi-agency response." },
];

export default function PublicLandingPage() {
  const { user, location } = useAuth();
  const [heroMode, setHeroMode] = useState<"CITY_TWIN" | "TRAFFIC_TWIN" | "3D_GLOBE">("CITY_TWIN");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-16 pb-16">
      {/* 2.2 Animated Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-2">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="lg:col-span-6 space-y-5"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-300 font-medium">
            <Sparkles className="w-3.5 h-3.5" />
            <span>CITYVERSE OS • UNDERSTAND YOUR CITY. PROTECT YOUR PEOPLE.</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            A Smarter Way to Understand and Protect Our Cities.
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            CityVerse OS connects real-world city intelligence, 3D digital twins, traffic management
            and emergency response into one unified platform. Sign in to unlock your role-specific
            operational workspace.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href={user ? "/explore" : "/login?next=%2Fexplore"}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-all shadow-lg shadow-cyan-500/20"
            >
              <span>Explore CityVerse</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href={user && user.role === "CITIZEN" ? "/citizen" : "/login?portal=citizen"}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-medium text-sm transition-colors"
            >
              <span>Citizen Sign In</span>
            </Link>

            <Link
              href={user && user.role !== "CITIZEN" ? getPortalForRole(user.role) : "/login?portal=department"}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-purple-500/40 text-purple-200 font-medium text-sm transition-colors"
            >
              <span>{user && user.role !== "CITIZEN" ? `Portal (${user.role})` : "Department Sign In"}</span>
            </Link>

            <Link
              href={user ? "/citizen" : "/login?portal=citizen&next=%2Fcitizen"}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-semibold text-sm transition-colors"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Report Emergency</span>
            </Link>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="lg:col-span-6 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-slate-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
              {heroMode === "CITY_TWIN"
                ? "3D Digital Twin Urban Showcase"
                : heroMode === "TRAFFIC_TWIN"
                  ? "Intelligent Traffic & Emergency Routing"
                  : "Live Interactive CesiumJS 3D Globe"}
            </span>
            <div className="flex items-center gap-1 bg-slate-900/90 p-1 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setHeroMode("CITY_TWIN")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  heroMode === "CITY_TWIN" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                3D City
              </button>
              <button
                type="button"
                onClick={() => setHeroMode("TRAFFIC_TWIN")}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  heroMode === "TRAFFIC_TWIN" ? "bg-emerald-500/20 text-emerald-300" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Traffic Twin
              </button>
              <button
                type="button"
                onClick={() => setHeroMode("3D_GLOBE")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  heroMode === "3D_GLOBE" ? "bg-purple-500/25 text-purple-200" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Globe2 className="w-3 h-3" />
                <span>Live Globe</span>
              </button>
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-800 shadow-2xl bg-slate-950 relative">
            <AnimatePresence mode="wait">
              {heroMode === "CITY_TWIN" && (
                <motion.div
                  key="city"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                  className="relative"
                >
                  <img
                    src="/hero-city.jpg"
                    alt="CityVerse OS 3D Urban Digital Twin Visualization"
                    className="w-full h-[320px] sm:h-[400px] object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#06090f] via-transparent to-transparent pointer-events-none" />
                  <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="px-2.5 py-1 rounded-lg bg-slate-950/85 border border-cyan-500/30 text-cyan-200 backdrop-blur">
                      MapLibre 2D + CesiumJS 3D • Real OSM Buildings &amp; Roads
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-slate-950/85 border border-orange-500/30 text-orange-200 backdrop-blur">
                      3D Fire &amp; Smoke Plume Simulation Ready
                    </div>
                  </div>
                </motion.div>
              )}

              {heroMode === "TRAFFIC_TWIN" && (
                <motion.div
                  key="traffic"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                  className="h-[320px] sm:h-[400px] p-6 bg-gradient-to-br from-slate-950 via-[#0a1220] to-slate-950 flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-cyan-300 flex items-center gap-2">
                      <Navigation className="w-4 h-4" />
                      <span>Road-Network Corridor &amp; OSRM Emergency Routing</span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] text-emerald-300">
                      OSRM + TomTom Adapter
                    </span>
                  </div>

                  {/* Animated Traffic Corridor SVG Preview */}
                  <div className="relative h-44 rounded-xl bg-slate-900/70 border border-slate-800 overflow-hidden p-4 flex items-center justify-center">
                    <svg viewBox="0 0 400 120" className="w-full h-full">
                      <path d="M20 90 Q120 20 210 60 T380 30" fill="none" stroke="#1e293b" strokeWidth="14" strokeLinecap="round" />
                      <motion.path
                        d="M20 90 Q120 20 210 60 T380 30"
                        fill="none"
                        stroke="#22c55e"
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray="16 10"
                        animate={{ strokeDashoffset: [0, -52] }}
                        transition={{ repeat: Infinity, duration: 2.2, ease: "linear" }}
                      />
                      <motion.path
                        d="M40 25 Q160 100 350 85"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeDasharray="12 8"
                        animate={{ strokeDashoffset: [0, 40] }}
                        transition={{ repeat: Infinity, duration: 2.8, ease: "linear" }}
                      />
                      <circle cx="210" cy="60" r="7" fill="#ef4444" />
                      <circle cx="210" cy="60" r="14" fill="none" stroke="#ef4444" strokeOpacity="0.45" strokeWidth="2" />
                    </svg>
                    <div className="absolute top-2.5 right-2.5 text-[10px] px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-slate-300">
                      Green: Clear · Amber: Moderate · Red: Incident Zone
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                      <div className="text-slate-400">Routing Engine</div>
                      <div className="font-semibold text-white">OSRM Road Graph</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                      <div className="text-slate-400">Live Flow</div>
                      <div className="font-semibold text-cyan-300">TomTom Segment</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-800">
                      <div className="text-slate-400">Emergency ETA</div>
                      <div className="font-semibold text-emerald-300">Real-Time Calc</div>
                    </div>
                  </div>
                </motion.div>
              )}

              {heroMode === "3D_GLOBE" && (
                <motion.div
                  key="globe"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35 }}
                >
                  <CesiumGlobe3D
                    lat={location.lat ?? 20.5937}
                    lon={location.lon ?? 78.9629}
                    heightClass="h-[320px] sm:h-[400px]"
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      </section>

      {/* 2.3 One Platform. The Entire City. */}
      <motion.section
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5 }}
        className="space-y-5"
      >
        <div>
          <h2 className="text-2xl font-bold text-white">One Platform. The Entire City.</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Six integrated capabilities built on real geographic and operational data
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {CAPABILITIES.map((cap, idx) => {
            const Icon = cap.icon;
            return (
              <motion.div
                key={cap.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.4, delay: idx * 0.06 }}
              >
                <Link
                  href={user ? cap.href : `/login?next=${encodeURIComponent(cap.href)}`}
                  className="surface-panel rounded-2xl p-5 hover:border-cyan-500/40 transition-all group flex flex-col justify-between gap-4 h-full block"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <Icon className={`w-5 h-5 ${cap.accent}`} />
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-cyan-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="text-sm font-semibold text-white">{cap.title}</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">{cap.desc}</p>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      </motion.section>

      {/* 2.4 How CityVerse Works */}
      <motion.section
        initial={{ opacity: 0, y: 24 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5 }}
        className="space-y-5"
      >
        <div>
          <h2 className="text-2xl font-bold text-white">How CityVerse Works</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            End-to-end emergency intelligence from citizen report to verified resolution
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {WORKFLOW_STEPS.map((item, idx) => (
            <motion.div
              key={item.step}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.35, delay: idx * 0.05 }}
              className="surface-panel rounded-xl p-4 space-y-2 border-slate-800/80 hover:border-cyan-500/30 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold text-cyan-400">STEP {item.step}</span>
                <Layers className="w-3.5 h-3.5 text-slate-600" />
              </div>
              <div className="text-sm font-semibold text-white">{item.title}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{item.desc}</p>
            </motion.div>
          ))}
        </div>
      </motion.section>

      {/* 2.5 & 2.6 Digital Twin + Emergency Intelligence */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Explore Your City in 2D &amp; 3D</h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Inspect actual OpenStreetMap buildings, road networks, terrain elevation, satellite imagery,
            and nearby emergency facilities around your live GPS coordinates.
          </p>
          <Link
            href={user ? "/digital-twin" : "/login?next=%2Fdigital-twin"}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold"
          >
            <span>EXPLORE THE DIGITAL TWIN</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="surface-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Coordinated Multi-Hazard Emergency Response</h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Coordinate responses for fires, road accidents, medical emergencies, floods, and earthquakes
            with building-level 3D fire &amp; smoke simulations, hydrant lookup, and OSRM emergency routing.
          </p>
          <Link
            href={user ? "/operations" : "/login?portal=department&next=%2Foperations"}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
          >
            <span>OPEN CITY OPERATIONS</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </section>

      {/* 2.7 Department Collaboration */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold text-white">Department Collaboration</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Distinct role-based portals with backend-enforced permissions and tailored workflows
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {DEPARTMENTS.map((d) => {
            const Icon = d.icon;
            return (
              <Link
                key={d.title}
                href={user ? d.href : `/login?next=${encodeURIComponent(d.href)}`}
                className="surface-panel rounded-xl p-4 hover:border-purple-500/40 transition-colors space-y-1.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Icon className="w-4 h-4 text-cyan-400" />
                  <span>{d.title}</span>
                </div>
                <p className="text-xs text-slate-400">{d.desc}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 2.8 Footer */}
      <footer className="border-t border-slate-800/80 pt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 text-xs text-slate-400">
        <div className="space-y-2">
          <div className="text-sm font-semibold text-white">
            CityVerse <span className="text-cyan-400">OS</span>
          </div>
          <p className="leading-relaxed">
            Unified Smart City Digital Twin, Traffic Intelligence, and Multi-Agency Emergency Response Platform.
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="text-slate-200 font-semibold">Platform</div>
          <div><Link href="/explore" className="hover:text-cyan-300">Explore City</Link></div>
          <div><Link href="/digital-twin" className="hover:text-cyan-300">3D Digital Twin</Link></div>
          <div><Link href="/traffic" className="hover:text-cyan-300">Traffic Intelligence</Link></div>
          <div><Link href="/about" className="hover:text-cyan-300">About &amp; Data Sources</Link></div>
        </div>
        <div className="space-y-1.5">
          <div className="text-slate-200 font-semibold">Department Portals</div>
          <div><Link href="/citizen" className="hover:text-cyan-300">Citizen SOS Portal</Link></div>
          <div><Link href="/fire" className="hover:text-cyan-300">Fire Department</Link></div>
          <div><Link href="/police" className="hover:text-cyan-300">Police Command</Link></div>
          <div><Link href="/hospital" className="hover:text-cyan-300">Hospital Desk</Link></div>
          <div><Link href="/ambulance" className="hover:text-cyan-300">Ambulance / EMS</Link></div>
        </div>
        <div className="space-y-1.5">
          <div className="text-slate-200 font-semibold">Governance &amp; Legal</div>
          <div className="flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-cyan-400" />
            <span>RBAC Enforced (JWT + Audit Log)</span>
          </div>
          <div>Privacy &amp; Location Consent Policy</div>
          <div>Terms of Use · OpenStreetMap &amp; Cesium Attribution</div>
        </div>
      </footer>
    </div>
  );
}
