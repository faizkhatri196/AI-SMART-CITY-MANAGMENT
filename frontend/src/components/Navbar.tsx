"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck, Wifi, WifiOff, LogIn, LogOut, User as UserIcon } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { listQueuedSOS, syncOfflineSOSQueue } from "@/lib/offlineQueue";

export function Navbar() {
  const router = useRouter();
  const { user, logout, location } = useAuth();
  const [online, setOnline] = useState(true);
  const [queuedCount, setQueuedCount] = useState(0);

  useEffect(() => {
    setOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    const refreshQueue = async () => {
      const items = await listQueuedSOS();
      setQueuedCount(items.filter((i) => i.delivery_status !== "DELIVERED").length);
    };
    refreshQueue();

    const onOnline = async () => {
      setOnline(true);
      await syncOfflineSOSQueue();
      await refreshQueue();
    };
    const onOffline = () => setOnline(false);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const timer = setInterval(refreshQueue, 10000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(timer);
    };
  }, []);

  return (
    <header className="h-14 border-b border-slate-800/80 bg-[#080c14]/95 backdrop-blur-md px-4 flex items-center justify-between sticky top-0 z-30">
      <div className="flex items-center gap-6">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/40 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white leading-none">
              CityVerse <span className="text-cyan-400">OS</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono mt-0.5 hidden sm:block">
              DIGITAL TWIN &amp; EMERGENCY OS
            </div>
          </div>
        </Link>

        <nav className="hidden xl:flex items-center gap-4 text-xs font-medium text-slate-300">
          <Link href="/" className="hover:text-cyan-300">Home</Link>
          <Link href="/explore" className="hover:text-cyan-300">Explore City</Link>
          <Link href="/digital-twin" className="hover:text-cyan-300">Digital Twin</Link>
          <Link href="/traffic" className="hover:text-cyan-300">Traffic Intelligence</Link>
          <Link href="/emergency" className="hover:text-cyan-300">Emergency Response</Link>
          <Link href="/about" className="hover:text-cyan-300">About</Link>
        </nav>
      </div>

      <div className="flex items-center gap-2.5">
        {location.city ? (
          <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            {location.city}
          </span>
        ) : null}

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border ${online
            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
            : "bg-amber-500/15 text-amber-300 border-amber-500/30"
            }`}
        >
          {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{online ? "Online" : "Offline"}</span>
          {queuedCount > 0 ? <span className="ml-1 px-1.5 rounded bg-amber-500/20 text-[10px]">{queuedCount} queued</span> : null}
        </span>

        {user ? (
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-md bg-slate-900 border border-slate-800 text-xs">
              <UserIcon className="w-3.5 h-3.5 text-cyan-400" />
              <span className="text-slate-200 font-medium">{user.full_name}</span>
              <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 text-[10px] font-mono">
                {user.role}
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push("/");
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-medium text-cyan-300"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </Link>
        )}
      </div>
    </header>
  );
}
