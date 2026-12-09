"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Box, Compass, Home, Navigation } from "lucide-react";
import { Navbar } from "./Navbar";
import { Sidebar } from "./Sidebar";

const PUBLIC_EXACT_ROUTES = new Set([
  "/",
  "/about",
  "/login",
  "/register",
  "/forgot-password",
]);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const isPublicPage = PUBLIC_EXACT_ROUTES.has(pathname);

  if (isPublicPage) {
    return (
      <div className="min-h-screen flex flex-col bg-[#06090f] text-slate-100">
        <Navbar />
        <main className="flex-1 min-w-0 overflow-x-hidden">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#06090f] text-slate-100">
      <Navbar />
      <div className="flex flex-1 min-h-0">
        <Sidebar />
        <main className="flex-1 min-w-0 overflow-x-hidden pb-16 lg:pb-0">{children}</main>
      </div>
      {/* Mobile Bottom Nav for authenticated operational routes */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-[#080c14]/95 backdrop-blur border-t border-slate-800 flex items-center justify-around px-2 text-[10px]">
        <Link href="/" className="flex flex-col items-center gap-0.5 text-slate-300 hover:text-cyan-400">
          <Home className="w-4 h-4" />
          <span>Home</span>
        </Link>
        <Link href="/explore" className="flex flex-col items-center gap-0.5 text-slate-300 hover:text-cyan-400">
          <Activity className="w-4 h-4" />
          <span>Explore</span>
        </Link>
        <Link href="/digital-twin" className="flex flex-col items-center gap-0.5 text-slate-300 hover:text-cyan-400">
          <Box className="w-4 h-4" />
          <span>3D Twin</span>
        </Link>
        <Link href="/traffic" className="flex flex-col items-center gap-0.5 text-slate-300 hover:text-cyan-400">
          <Navigation className="w-4 h-4" />
          <span>Traffic</span>
        </Link>
        <Link href="/citizen" className="flex flex-col items-center gap-0.5 text-rose-400 font-medium">
          <Compass className="w-4 h-4" />
          <span>SOS</span>
        </Link>
      </nav>
    </div>
  );
}
