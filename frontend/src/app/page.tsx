"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Box,
  Compass,
  Flame,
  Hospital,
  Navigation,
  Shield,
  ShieldCheck,
  Siren,
  Users,
} from "lucide-react";
import { CesiumGlobe3D } from "@/components/CesiumGlobe3D";
import { useAuth, getPortalForRole } from "@/lib/auth";

const CAPABILITIES = [
  {
    title: "Live City Intelligence",
    desc: "Real-time weather, air quality, seismic feeds, and disaster alerts anchored to your exact GPS coordinates.",
    href: "/command-center",
    icon: Activity,
    accent: "text-cyan-400",
  },
  {
    title: "3D Digital Twin",
    desc: "Interactive CesiumJS 3D globe with satellite imagery, optional Photorealistic 3D Tiles, and MapLibre 2D streets.",
    href: "/digital-twin",
    icon: Box,
    accent: "text-purple-400",
  },
  {
    title: "Emergency Response & 3D Simulation",
    desc: "Full incident lifecycle tracking, 3D fire & smoke plume simulation, nearby hydrants, and operator dispatch.",
    href: "/emergency",
    icon: Flame,
    accent: "text-orange-400",
  },
  {
    title: "Intelligent Traffic Management",
    desc: "Real OpenStreetMap road networks, OSRM emergency routing, alternative paths, and live traffic adapters.",
    href: "/traffic",
    icon: Navigation,
    accent: "text-emerald-400",
  },
  {
    title: "Citizen Services & Offline SOS",
    desc: "Location-first SOS intake with photo upload, IndexedDB offline queuing, and real-time incident tracking.",
    href: "/citizen",
    icon: Compass,
    accent: "text-amber-400",
  },
];

const PORTALS = [
  { role: "Citizen Portal", href: "/citizen", icon: Compass, desc: "Report emergencies, SOS, nearby facilities & alerts" },
  { role: "Fire Department", href: "/portal/fire", icon: Flame, desc: "3D fire & smoke view, hydrants & fire dispatch" },
  { role: "Police Command", href: "/portal/police", icon: Shield, desc: "Patrol coordination, public safety & road closures" },
  { role: "Hospital Desk", href: "/portal/hospital", icon: Hospital, desc: "Incoming trauma alerts & facility readiness" },
  { role: "Ambulance / EMS", href: "/portal/ems", icon: Siren, desc: "EMS dispatch, OSRM routing & arrival tracking" },
  { role: "City Operator", href: "/command-center", icon: Activity, desc: "Citywide geospatial command & multi-agency ops" },
  { role: "Administrator", href: "/admin", icon: Users, desc: "Role management, RBAC & security audit logs" },
];

export default function PublicHomepage() {
  const { user, location } = useAuth();

  return (
    <div className="max-w-7xl mx-auto space-y-10 pb-10">
      {/* Hero Section with Live 3D Globe Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pt-2">
        <div className="lg:col-span-6 space-y-5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-300 font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>CITYVERSE OS • GEOSPATIAL DIGITAL TWIN</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight">
            Intelligent Cities.{" "}
            <span className="text-cyan-400">Safer Communities.</span>
          </h1>

          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
            A real-time Smart City Digital Twin and Emergency Operations platform combining{" "}
            <strong className="text-white">MapLibre 2D GIS</strong>,{" "}
            <strong className="text-white">CesiumJS 3D Globe</strong>, verified environmental telemetry,
            and role-based multi-department emergency dispatch.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/command-center"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              <span>Explore Command Centre</span>
              <ArrowRight className="w-4 h-4" />
            </Link>

            {user ? (
              <Link
                href={getPortalForRole(user.role)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-medium text-sm"
              >
                <span>Open My Portal ({user.role})</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-medium text-sm"
              >
                <span>Sign In / Register</span>
              </Link>
            )}

            <Link
              href="/citizen"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-red-600/90 hover:bg-red-500 text-white font-semibold text-sm"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Citizen SOS</span>
            </Link>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="rounded-2xl overflow-hidden border border-slate-800 shadow-2xl">
            <CesiumGlobe3D
              lat={location.lat}
              lon={location.lon}
              heightClass="h-[340px] sm:h-[420px]"
            />
          </div>
        </div>
      </section>

      {/* Core Platform Capabilities */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Platform Capabilities</h2>
          <p className="text-xs text-slate-400">Real geographic data, live telemetry, and verified emergency workflows</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {CAPABILITIES.map((c) => {
            const Icon = c.icon;
            return (
              <Link
                key={c.title}
                href={c.href}
                className="surface-panel rounded-xl p-4 hover:border-cyan-500/40 transition-colors flex flex-col gap-2"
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

      {/* Department Portals */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Role-Based Department Portals</h2>
          <p className="text-xs text-slate-400">
            Dedicated operational workspaces protected by JWT authentication and RBAC
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {PORTALS.map((p) => {
            const Icon = p.icon;
            return (
              <Link
                key={p.role}
                href={p.href}
                className="surface-panel rounded-xl p-3.5 hover:border-purple-500/40 transition-colors space-y-1.5"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Icon className="w-4 h-4 text-cyan-400" />
                  <span>{p.role}</span>
                </div>
                <p className="text-[11px] text-slate-400">{p.desc}</p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
