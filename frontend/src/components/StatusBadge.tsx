"use client";

import React from "react";

type Freshness = "LIVE" | "DELAYED" | "STALE" | "SIMULATED" | "UNAVAILABLE" | string;

export function StatusBadge({
  status,
  timestamp,
  label,
}: {
  status: Freshness;
  timestamp?: string | null;
  label?: string;
}) {
  const norm = (status || "UNAVAILABLE").toUpperCase();
  const styles: Record<string, string> = {
    LIVE: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    DELAYED: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    STALE: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    SIMULATED: "bg-purple-500/15 text-purple-300 border-purple-500/30",
    LOADING: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
    LOCATION_REQUIRED: "bg-slate-800/80 text-slate-300 border-slate-700",
    UNAVAILABLE: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  };
  const cls = styles[norm] || styles.UNAVAILABLE;

  const formattedTime = timestamp
    ? new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : null;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border ${cls}`}
      title={timestamp ? `Updated: ${timestamp}` : undefined}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          norm === "LIVE"
            ? "bg-emerald-400"
            : norm === "SIMULATED"
            ? "bg-purple-400"
            : norm === "UNAVAILABLE"
            ? "bg-rose-400"
            : "bg-amber-400"
        }`}
      />
      <span>{label ? `${label}: ${norm}` : norm}</span>
      {formattedTime && <span className="opacity-70 font-mono text-[10px]">{formattedTime}</span>}
    </span>
  );
}
