"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Bot,
  Box,
  Compass,
  Flame,
  Home,
  Hospital,
  Map,
  Navigation,
  Shield,
  Siren,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth";

export function Sidebar() {
  const pathname = usePathname();
  const { user, isOperator, isAdmin } = useAuth();
  const role = user?.role;

  const navItems = [
    { href: "/", label: "Public Home", icon: Home, show: true },
    { href: "/explore", label: "Explore City", icon: Compass, show: true },
    { href: "/operations", label: "City Operations", icon: Activity, show: true },
    { href: "/map", label: "2D GIS Map", icon: Map, show: true },
    { href: "/digital-twin", label: "3D Digital Twin", icon: Box, show: true },
    { href: "/traffic", label: "Traffic & Routing", icon: Navigation, show: true },
    { href: "/citizen", label: "Citizen Portal & SOS", icon: Compass, show: true },
    { href: "/fire", label: "Fire Department", icon: Flame, show: role === "FIRE_DEPARTMENT" || role === "CITY_OPERATOR" || isAdmin },
    { href: "/police", label: "Police Command", icon: Shield, show: role === "POLICE" || role === "CITY_OPERATOR" || isAdmin },
    { href: "/hospital", label: "Hospital Desk", icon: Hospital, show: role === "HOSPITAL" || role === "CITY_OPERATOR" || isAdmin },
    { href: "/ambulance", label: "Ambulance / EMS", icon: Siren, show: role === "AMBULANCE_EMS" || role === "CITY_OPERATOR" || isAdmin },
    { href: "/emergency", label: "Emergency Ops", icon: AlertTriangle, show: isOperator },
    { href: "/agents", label: "AI Intelligence", icon: Bot, show: isOperator },
    { href: "/admin", label: "Admin & Audit", icon: Users, show: isAdmin },
  ];

  return (
    <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-[#080c14] p-3 justify-between">
      <nav className="flex flex-col gap-1 overflow-y-auto">
        <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          CityVerse OS
        </div>
        {navItems
          .filter((i) => i.show)
          .map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/70 border border-transparent"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
      </nav>

      <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400 space-y-1">
        <div className="text-slate-200 font-medium text-[11px]">Verified Data Policy</div>
        <p className="leading-relaxed text-[10px] text-slate-400">
          Real geographic tiles, live telemetry timestamps, and explicit simulation labels.
        </p>
      </div>
    </aside>
  );
}
