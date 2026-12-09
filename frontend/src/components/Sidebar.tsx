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
  Map,
  Navigation,
  Shield,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth";

export function Sidebar() {
  const pathname = usePathname();
  const { isOperator, isAdmin } = useAuth();

  const navItems = [
    { href: "/", label: "Command Centre", icon: Activity, show: true },
    { href: "/map", label: "Live GIS Map", icon: Map, show: true },
    { href: "/digital-twin", label: "3D Digital Twin", icon: Box, show: true },
    { href: "/traffic", label: "Traffic & Routing", icon: Navigation, show: true },
    { href: "/emergency", label: "Emergency Ops", icon: AlertTriangle, show: isOperator },
    { href: "/agents", label: "AI Intelligence", icon: Bot, show: isOperator },
    { href: "/citizen", label: "Citizen Portal & SOS", icon: Compass, show: true },
    { href: "/admin", label: "Users & Audit", icon: Users, show: isAdmin },
  ];

  return (
    <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-slate-800/80 bg-[#080c14] p-3 justify-between">
      <nav className="flex flex-col gap-1">
        <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Operations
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

      <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 text-[11px] text-slate-400 space-y-1.5">
        <div className="flex items-center gap-1.5 text-slate-200 font-medium">
          <Shield className="w-3.5 h-3.5 text-emerald-400" />
          <span>Zero-Fabrication Policy</span>
        </div>
        <p className="leading-relaxed text-[10px] text-slate-400">
          All geospatial, weather, air quality, and emergency states display verified source status and freshness timestamps.
        </p>
      </div>
    </aside>
  );
}
