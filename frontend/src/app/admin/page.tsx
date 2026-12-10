"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Database, ExternalLink, RefreshCw, ShieldAlert, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  fetchAdminDataSources,
  fetchAuditLogs,
  fetchDemoOverview,
  fetchUsers,
  runAdminHealthChecks,
  triggerDemoSeed,
  updateUserRole,
} from "@/lib/api";

export default function AdminPage() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<"USERS" | "SOURCES" | "DEMO">("SOURCES");
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [demoOverview, setDemoOverview] = useState<any>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    try {
      const [uRes, lRes, dsRes, dmRes] = await Promise.all([
        fetchUsers(),
        fetchAuditLogs(40),
        fetchAdminDataSources().catch(() => ({ providers: [] })),
        fetchDemoOverview(20).catch(() => null),
      ]);
      setUsers(uRes.users || []);
      setRoles(uRes.available_roles || []);
      setLogs(lRes.logs || []);
      setProviders(dsRes.providers || []);
      setDemoOverview(dmRes);
    } catch (err: any) {
      setError(err?.message || "Failed to load admin data");
    }
  };

  useEffect(() => {
    loadAdminData();
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto mt-10 surface-panel rounded-xl p-6 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h1 className="text-base font-semibold text-white">Administrator Access Required</h1>
        <p className="text-xs text-slate-400">User management, data-source governance, and audit logs require ADMIN role.</p>
        <Link href="/login" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const handleHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      const res = await runAdminHealthChecks();
      setProviders(res.providers || []);
    } catch (e: any) {
      setError(e?.message || "Health check failed");
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    try {
      await triggerDemoSeed(1000);
      const dmRes = await fetchDemoOverview(20);
      setDemoOverview(dmRes);
    } catch (e: any) {
      setError(e?.message || "Demo seeding failed");
    } finally {
      setSeedingDemo(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-white flex items-center gap-2">
          <Users className="w-5 h-5 text-purple-400" />
          <span>Admin Governance, Data Sources &amp; Audit Console</span>
        </h1>

        <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setTab("SOURCES")}
            className={`px-3 py-1.5 rounded-md font-medium ${tab === "SOURCES" ? "bg-cyan-500 text-slate-950" : "text-slate-300"}`}
          >
            API Registry ({providers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("DEMO")}
            className={`px-3 py-1.5 rounded-md font-medium ${tab === "DEMO" ? "bg-amber-500 text-slate-950" : "text-slate-300"}`}
          >
            Faker Demo Sandbox
          </button>
          <button
            type="button"
            onClick={() => setTab("USERS")}
            className={`px-3 py-1.5 rounded-md font-medium ${tab === "USERS" ? "bg-purple-500 text-white" : "text-slate-300"}`}
          >
            Users &amp; Audit ({users.length})
          </button>
        </div>
      </div>

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

      {tab === "SOURCES" && (
        <div className="surface-panel rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>Allowlisted Public &amp; Geospatial API Registry</span>
              </h2>
              <p className="text-xs text-slate-400">
                Curated, rate-limited providers only. Secret keys are never displayed or sent to browsers.
              </p>
            </div>
            <button
              type="button"
              onClick={handleHealthCheck}
              disabled={checkingHealth}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? "animate-spin" : ""}`} />
              <span>{checkingHealth ? "Checking Providers..." : "Run Live Health Checks"}</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Provider</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Auth / Env Var</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Rate Limit / Freshness</th>
                  <th className="py-2">Last Success / Docs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {providers.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-white">{p.provider_name}</div>
                      <div className="text-[11px] text-slate-400">{p.purpose}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">{p.category}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-300">
                      {p.env_var_name ? (
                        <span className={p.key_configured ? "text-emerald-300" : "text-amber-300"}>
                          {p.env_var_name} ({p.key_configured ? "SET" : "MISSING"})
                        </span>
                      ) : (
                        "Open / None"
                      )}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                          p.integration_status === "HEALTHY"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : p.integration_status === "CONFIGURED"
                              ? "bg-cyan-500/20 text-cyan-300"
                              : p.integration_status === "SYNTHETIC_LOCAL"
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {p.integration_status}
                      </span>
                      {p.error_detail && <div className="text-[10px] text-rose-300 mt-0.5">{p.error_detail}</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] text-slate-300">
                      <div>{p.rate_limit}</div>
                      <div className="text-slate-500">{p.data_freshness}</div>
                    </td>
                    <td className="py-2.5 text-[11px]">
                      <div className="text-slate-300 font-mono">
                        {p.last_successful_health_check
                          ? new Date(p.last_successful_health_check).toLocaleTimeString()
                          : p.latency_ms !== null && p.latency_ms !== undefined
                            ? `${p.latency_ms}ms`
                            : "—"}
                      </div>
                      <a
                        href={p.docs_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-cyan-400 hover:underline"
                      >
                        <span>Docs</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "DEMO" && (
        <div className="surface-panel rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-2 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono mb-1">
                DEMO DATA — SYNTHETIC (Faker `is_synthetic=true`)
              </div>
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Database className="w-4 h-4 text-amber-400" />
                <span>Isolated Development &amp; Demonstration Dataset</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={handleSeedDemo}
              disabled={seedingDemo}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold"
            >
              {seedingDemo ? "Seeding 1,000 Citizens..." : "Re-seed Demo Data (Idempotent)"}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-center text-xs">
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.citizen_count ?? 0}</div>
              <div className="text-[10px] text-amber-300">Citizens</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.entity_counts?.EMERGENCY_REPORT ?? 0}</div>
              <div className="text-[10px] text-slate-400">Emergencies</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.entity_counts?.TRAFFIC_INCIDENT ?? 0}</div>
              <div className="text-[10px] text-slate-400">Traffic</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.entity_counts?.HOSPITAL ?? 0}</div>
              <div className="text-[10px] text-slate-400">Hospitals</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.entity_counts?.POLICE_STATION ?? 0}</div>
              <div className="text-[10px] text-slate-400">Police</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.entity_counts?.FIRE_STATION ?? 0}</div>
              <div className="text-[10px] text-slate-400">Fire Stations</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-lg font-bold text-white">{demoOverview?.entity_counts?.AMBULANCE ?? 0}</div>
              <div className="text-[10px] text-slate-400">Ambulances</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Citizen ID</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Area</th>
                  <th className="py-2 pr-3">Fictional Email (.invalid)</th>
                  <th className="py-2 pr-3">Masked Phone</th>
                  <th className="py-2">Synthetic Flag</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {(demoOverview?.citizens_preview || []).map((c: any) => (
                  <tr key={c.citizen_id}>
                    <td className="py-1.5 pr-3 font-mono text-amber-300">{c.citizen_id}</td>
                    <td className="py-1.5 pr-3 text-white">{c.full_name}</td>
                    <td className="py-1.5 pr-3 text-slate-300">{c.area}</td>
                    <td className="py-1.5 pr-3 font-mono text-slate-400">{c.email}</td>
                    <td className="py-1.5 pr-3 font-mono text-slate-400">{c.masked_phone}</td>
                    <td className="py-1.5">
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono">
                        DEMO DATA — SYNTHETIC
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "USERS" && (
        <div className="space-y-4">
          <div className="surface-panel rounded-xl p-4 overflow-x-auto">
            <h2 className="text-sm font-semibold text-white mb-3">Registered Accounts ({users.length})</h2>
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2 pr-4 text-white font-medium">{u.full_name}</td>
                    <td className="py-2 pr-4 text-slate-300 font-mono">{u.email}</td>
                    <td className="py-2 pr-4">
                      <select
                        value={u.role}
                        onChange={async (e) => {
                          await updateUserRole(u.id, e.target.value);
                          await loadAdminData();
                        }}
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-cyan-300"
                      >
                        {roles.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2">
                      <span className={u.is_active ? "text-emerald-400" : "text-red-400"}>
                        {u.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="surface-panel rounded-xl p-4">
            <h2 className="text-sm font-semibold text-white mb-3">Security Audit Trail ({logs.length})</h2>
            <div className="space-y-1.5 max-h-96 overflow-y-auto text-xs">
              {logs.map((l) => (
                <div key={l.id} className="p-2.5 rounded bg-slate-900/70 border border-slate-800 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono text-cyan-300">{l.action}</span>{" "}
                    <span className="text-slate-400">on {l.resource}</span>{" "}
                    <span className="text-slate-300">by {l.user_email || "anonymous"} ({l.role || "-"})</span>
                  </div>
                  <div className="text-slate-500 font-mono">{new Date(l.created_at).toLocaleString()}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
