"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Box,
  Compass,
  Flame,
  Globe2,
  Hospital,
  Navigation,
  Shield,
  ShieldCheck,
  Siren,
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
    desc: "Real road-network routing via OSRM, alternative emergency corridors, and optional licensed live traffic speed adapters.",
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
    desc: "Live Open-Meteo weather, air quality (PM2.5 / US AQI), USGS seismic activity, and GDACS disaster alerts.",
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
  { title: "Police", href: "/police", icon: Shield, desc: "Coordinate patrols, manage public safety incidents, and road access." },
  { title: "Fire Department", href: "/fire", icon: Flame, desc: "Inspect 3D fire scenes, nearby hydrants, and dispatch fire units." },
  { title: "Hospitals", href: "/hospital", icon: Hospital, desc: "Receive emergency intake notifications and coordinate trauma arrivals." },
  { title: "Ambulance / EMS", href: "/ambulance", icon: Siren, desc: "View assigned calls, calculate emergency routes, and log arrival." },
  { title: "City Operations", href: "/operations", icon: Activity, desc: "Monitor citywide incidents, traffic, hazards, and multi-agency response." },
];

export default function PublicLandingPage() {
  const { user, location } = useAuth();
  const [heroMode, setHeroMode] = useState<"IMAGE" | "3D_GLOBE">("IMAGE");

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-14 pb-12">
      {/* 2.2 Hero Section */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center pt-2">
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-300 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>CITYVERSE OS • UNDERSTAND YOUR CITY. PROTECT YOUR PEOPLE.</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            A Smarter Way to Understand and Protect Our Cities.
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            CityVerse OS connects real-world city intelligence, 3D digital twins, traffic management
            and emergency response into one unified platform.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/explore"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              <span>Explore CityVerse</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              href={user && user.role === "CITIZEN" ? "/citizen" : "/login?portal=citizen"}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 font-medium text-sm"
            >
              <span>Citizen Sign In</span>
            </Link>

            <Link
              href={user && user.role !== "CITIZEN" ? getPortalForRole(user.role) : "/login?portal=department"}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-purple-500/40 text-purple-200 font-medium text-sm"
            >
              <span>{user && user.role !== "CITIZEN" ? `Portal (${user.role})` : "Department Sign In"}</span>
            </Link>

            <Link
              href="/citizen"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-semibold text-sm transition-colors"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Report Emergency</span>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {heroMode === "IMAGE" ? "Digital Twin City Reference" : "Live Interactive CesiumJS 3D Globe"}
            </span>
            <button
              type="button"
              onClick={() => setHeroMode((m) => (m === "IMAGE" ? "3D_GLOBE" : "IMAGE"))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 font-medium"
            >
              <Globe2 className="w-3.5 h-3.5" />
              <span>{heroMode === "IMAGE" ? "Launch Interactive 3D Globe" : "Show Reference City"}</span>
            </button>
          </div>

          <div className="rounded-2xl overflow-hidden border border-slate-800 shadow-2xl bg-slate-950">
            {heroMode === "IMAGE" ? (
              <img
                src="/hero-city.jpg"
                alt="CityVerse OS 3D Urban Digital Twin Visualization"
                className="w-full h-[320px] sm:h-[400px] object-cover"
              />
            ) : (
              <CesiumGlobe3D
                lat={location.lat}
                lon={location.lon}
                heightClass="h-[320px] sm:h-[400px]"
              />
            )}
          </div>
        </div>
      </section>

      {/* 2.3 One Platform. The Entire City. */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold text-white">One Platform. The Entire City.</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            Six integrated capabilities built on real geographic and operational data
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {CAPABILITIES.map((c) => {
            const Icon = c.icon;
            return (
              <Link
                key={c.title}
                href={c.href}
                className="surface-panel rounded-xl p-5 hover:border-cyan-500/40 transition-colors flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between">
                  <Icon className={`w-5 h-5 ${c.accent}`} />
                  <ArrowRight className="w-4 h-4 text-slate-500" />
                </div>
                <div className="text-sm font-semibold text-white">{c.title}</div>
                <p className="text-xs text-slate-400 leading-relaxed">{c.desc}</p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 2.4 How CityVerse Works */}
      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold text-white">How CityVerse Works</h2>
          <p className="text-xs sm:text-sm text-slate-400">
            End-to-end emergency intelligence from citizen report to verified resolution
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {WORKFLOW_STEPS.map((w) => (
            <div key={w.step} className="surface-panel rounded-xl p-4 space-y-1.5">
              <div className="text-[11px] font-mono text-cyan-400 font-semibold">STEP {w.step}</div>
              <div className="text-sm font-semibold text-white">{w.title}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{w.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 2.5 & 2.6 Digital Twin & Emergency Response Callout */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-panel rounded-2xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-white">Explore Your City in 2D &amp; 3D</h2>
          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
            Inspect actual OpenStreetMap buildings, road networks, terrain elevation, satellite imagery,
            and nearby emergency facilities around your live GPS coordinates.
          </p>
          <Link
            href="/digital-twin"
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
            href="/operations"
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
            Role-based portals with backend-enforced permissions for every operational team
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {DEPARTMENTS.map((d) => {
            const Icon = d.icon;
            return (
              <Link
                key={d.title}
                href={d.href}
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
          <div className="text-sm font-semibold text-white">CITYVERSE OS</div>
          <p className="leading-relaxed">
            Understand Your City. Protect Your People. Respond Smarter.
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="font-semibold text-slate-200">Navigation</div>
          <div className="flex flex-col gap-1">
            <Link href="/explore" className="hover:text-cyan-300">Explore City</Link>
            <Link href="/digital-twin" className="hover:text-cyan-300">3D Digital Twin</Link>
            <Link href="/traffic" className="hover:text-cyan-300">Traffic Intelligence</Link>
            <Link href="/about" className="hover:text-cyan-300">About &amp; Data Sources</Link>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="font-semibold text-slate-200">Portals</div>
          <div className="flex flex-col gap-1">
            <Link href="/citizen" className="hover:text-cyan-300">Citizen Portal</Link>
            <Link href="/portal/fire" className="hover:text-cyan-300">Fire Department</Link>
            <Link href="/portal/police" className="hover:text-cyan-300">Police Command</Link>
            <Link href="/portal/hospital" className="hover:text-cyan-300">Hospital &amp; EMS</Link>
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="font-semibold text-slate-200">Transparency &amp; Access</div>
          <div className="flex flex-col gap-1">
            <Link href="/login" className="hover:text-cyan-300">Sign In</Link>
            <Link href="/register" className="hover:text-cyan-300">Register Citizen Account</Link>
            <span className="text-slate-500">All external feeds show source &amp; freshness status.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
