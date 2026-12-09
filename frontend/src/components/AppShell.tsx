"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Box, Compass, Home, Lock, LogIn, Navigation, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth";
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
  const { user, loading } = useAuth();
  const isPublicPage = PUBLIC_EXACT_ROUTES.has(pathname);

  if (isPublicPage) {
    return (
      <div className="min-h-screen flex flex-col bg-[#06090f] text-slate-100">
        <Navbar />
        <main className="flex-1 min-w-0 overflow-x-hidden">{children}</main>
      </div>
    );
  }

  if (!loading && !user) {
    return (
      <div className="min-h-screen flex flex-col bg-[#06090f] text-slate-100">
        <Navbar />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full surface-panel rounded-2xl p-7 border border-slate-800 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center">
              <Lock className="w-6 h-6 text-cyan-400" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-white">Sign In Required</h1>
              <p className="text-xs text-slate-400 leading-relaxed">
                CityVerse OS operational modules, 3D Digital Twin, Traffic Intelligence, and Department
                Portals require an authenticated session.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2 justify-center">
              <Link
                href={`/login?next=${encodeURIComponent(pathname)}`}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In to Continue</span>
              </Link>
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Back to Home</span>
              </Link>
            </div>
          </div>
        </main>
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
