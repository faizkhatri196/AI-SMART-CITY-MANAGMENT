"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchAuditLogs, fetchUsers, updateUserRole } from "@/lib/api";

export default function AdminPage() {
  const { isAdmin } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadAdminData = async () => {
    if (!isAdmin) return;
    try {
      const [uRes, lRes] = await Promise.all([fetchUsers(), fetchAuditLogs(40)]);
      setUsers(uRes.users || []);
      setRoles(uRes.available_roles || []);
      setLogs(lRes.logs || []);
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
        <p className="text-xs text-slate-400">User management and security audit logs require SUPER_ADMIN or CITY_ADMIN.</p>
        <Link href="/login" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <h1 className="text-xl font-semibold text-white flex items-center gap-2">
        <Users className="w-5 h-5 text-purple-400" />
        <span>User Management &amp; Security Audit Log</span>
      </h1>

      {error && <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">{error}</div>}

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
        <h2 className="text-sm font-semibold text-white mb-3">Recent Security Audit Events</h2>
        <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs">
          {logs.map((l) => (
            <div key={l.id} className="p-2 rounded bg-slate-900 border border-slate-800 flex flex-wrap justify-between gap-2">
              <div>
                <span className="font-mono text-cyan-300">{l.action}</span>{" "}
                <span className="text-slate-400">by {l.user_email || "anonymous"}</span>{" "}
                <span className="text-slate-500">({l.resource})</span>
              </div>
              <span className="font-mono text-slate-500">{l.created_at ? new Date(l.created_at).toLocaleString() : ""}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
