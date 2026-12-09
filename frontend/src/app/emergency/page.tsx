"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, ShieldAlert, Truck, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  fetchActiveIncidents,
  fetchPendingApprovals,
  fetchResources,
  processHumanApproval,
  triggerDisaster,
  resolveDisaster,
  updateIncidentStatus,
} from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

const LIFECYCLE = [
  "REPORTED",
  "UNDER_REVIEW",
  "VERIFIED",
  "DISPATCHED",
  "RESPONDING",
  "ON_SCENE",
  "CONTAINED",
  "RESOLVED",
  "ESCALATED",
  "REJECTED",
  "CANCELLED",
];

export default function EmergencyOpsPage() {
  const { isOperator, location } = useAuth();
  const [incidents, setIncidents] = useState<any[]>([]);
  const [resources, setResources] = useState<any[]>([]);
  const [approvals, setApprovals] = useState<any[]>([]);
  const [simDisaster, setSimDisaster] = useState<any>(null);
  const [selectedResource, setSelectedResource] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    if (!isOperator) return;
    try {
      const [incRes, resRes, appRes] = await Promise.all([
        fetchActiveIncidents(),
        fetchResources(),
        fetchPendingApprovals().catch(() => ({ pending: [] })),
      ]);
      setIncidents(incRes.incidents || []);
      setSimDisaster(incRes.active_disaster_simulation || null);
      setResources(resRes.resources || []);
      setApprovals(appRes.pending || []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || "Failed to load emergency operations");
    }
  };

  useEffect(() => {
    loadData();
    const timer = setInterval(loadData, 10000);
    return () => clearInterval(timer);
  }, [isOperator]);

  if (!isOperator) {
    return (
      <div className="max-w-lg mx-auto mt-10 surface-panel rounded-xl p-6 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h1 className="text-base font-semibold text-white">Operator Authorization Required</h1>
        <p className="text-xs text-slate-400">
          Emergency dispatch, incident verification, and resource assignment are restricted to authorized operators and responders.
        </p>
        <Link
          href="/login"
          className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold"
        >
          Sign In as Operator
        </Link>
      </div>
    );
  }

  const handleStatusChange = async (incId: string, newStatus: string) => {
    try {
      await updateIncidentStatus(incId, {
        status: newStatus,
        resource_id: selectedResource[incId] || undefined,
      });
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Status update failed");
    }
  };

  const handleApproval = async (reqId: string, approved: boolean) => {
    try {
      await processHumanApproval(reqId, approved, approved ? "Approved by operator" : "Rejected by operator");
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Approval processing failed");
    }
  };

  const handleRunDrill = async () => {
    try {
      await triggerDisaster("Flood", 7, location.city || "Selected Sector", location.lat ?? undefined, location.lon ?? undefined);
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Simulation failed");
    }
  };

  const handleResolveDrill = async () => {
    try {
      await resolveDisaster();
      await loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to resolve simulation");
    }
  };

  const availableUnits = resources.filter((r) => r.status === "AVAILABLE");

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white">Emergency Operations Centre</h1>
          <p className="text-xs text-slate-400">
            Authorized incident verification, unit dispatch, lifecycle tracking, and AI human-in-the-loop approvals
          </p>
        </div>
        <div className="flex items-center gap-2">
          {simDisaster ? (
            <button
              type="button"
              onClick={handleResolveDrill}
              className="px-3 py-1.5 rounded-lg bg-purple-500/20 border border-purple-400/40 text-xs text-purple-200"
            >
              End Simulated Drill
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRunDrill}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-200"
            >
              Run Simulated Drill
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>
      )}

      {simDisaster && (
        <div className="p-3 rounded-xl bg-purple-500/15 border border-purple-500/35 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <StatusBadge status="SIMULATED" />
            <span className="text-purple-200 font-medium">
              Training Drill Active: {simDisaster.type} at {simDisaster.location} (Severity {simDisaster.severity}/10)
            </span>
          </div>
          <span className="text-[11px] text-purple-300 font-mono">{simDisaster.id}</span>
        </div>
      )}

      {/* Human-in-the-Loop Approvals */}
      {approvals.length > 0 && (
        <div className="surface-panel rounded-xl p-4 space-y-2.5 border-amber-500/30">
          <h2 className="text-sm font-semibold text-amber-300">Pending AI Human-in-the-Loop Approvals ({approvals.length})</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {approvals.map((a) => (
              <div key={a.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-white">{a.agent_name}</span>
                  <span className="px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 text-[10px]">{a.risk_level}</span>
                </div>
                <div className="text-slate-300">{a.reason}</div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleApproval(a.id, true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApproval(a.id, false)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Incident Queue */}
        <div className="lg:col-span-2 surface-panel rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            <span>Incident Command Queue ({incidents.length})</span>
          </h2>
          {incidents.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">No incidents recorded yet.</div>
          ) : (
            <div className="space-y-3">
              {incidents.map((inc) => (
                <div key={inc.id} className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-cyan-300 font-semibold">{inc.tracking_id}</span>
                      <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-300 text-[10px] font-semibold">
                        {inc.severity}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-mono">
                        {inc.status}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {inc.assigned_department} • {new Date(inc.created_at).toLocaleString()}
                    </span>
                  </div>

                  <div className="text-white font-medium">{inc.title}</div>
                  <div className="text-slate-300">{inc.description}</div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800">
                    <select
                      value={selectedResource[inc.id] || ""}
                      onChange={(e) => setSelectedResource((p) => ({ ...p, [inc.id]: e.target.value }))}
                      className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                    >
                      <option value="">Assign unit (optional)</option>
                      {availableUnits.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.callsign} ({u.resource_type})
                        </option>
                      ))}
                    </select>

                    <div className="flex flex-wrap gap-1">
                      {LIFECYCLE.map((st) => (
                        <button
                          key={st}
                          type="button"
                          disabled={inc.status === st}
                          onClick={() => handleStatusChange(inc.id, st)}
                          className={`px-2 py-1 rounded text-[10px] font-medium border ${
                            inc.status === st
                              ? "bg-cyan-500/20 border-cyan-500/40 text-cyan-300"
                              : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                          }`}
                        >
                          {st.replace("_", " ")}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Emergency Resources */}
        <div className="surface-panel rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Truck className="w-4 h-4 text-emerald-400" />
            <span>Fleet &amp; Units ({resources.length})</span>
          </h2>
          <div className="space-y-2">
            {resources.map((r) => (
              <div key={r.id} className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <div className="font-mono font-semibold text-white">{r.callsign}</div>
                  <div className="text-[11px] text-slate-400">{r.department}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                    r.status === "AVAILABLE"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {r.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
