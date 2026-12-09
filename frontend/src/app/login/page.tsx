"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, ShieldCheck } from "lucide-react";
import { getPortalForRole, useAuth } from "@/lib/auth";

const DEMO_ACCOUNTS = [
  { label: "Citizen", email: "citizen@cityverse.local", pw: "Citizen@CityVerse2026!" },
  { label: "Fire Dept", email: "fire@cityverse.local", pw: "Fire@CityVerse2026!" },
  { label: "Police", email: "police@cityverse.local", pw: "Police@CityVerse2026!" },
  { label: "Hospital", email: "hospital@cityverse.local", pw: "Hospital@CityVerse2026!" },
  { label: "Ambulance/EMS", email: "ems@cityverse.local", pw: "Ems@CityVerse2026!" },
  { label: "City Operator", email: "operator@cityverse.local", pw: "Operator@CityVerse2026!" },
  { label: "Admin", email: "admin@cityverse.local", pw: "Admin@CityVerse2026!" },
];

export default function LoginPage() {
  const { login, register } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const loggedUser =
        mode === "login"
          ? await login(email, password)
          : await register(email, fullName, password);
      router.push(getPortalForRole(loggedUser.role));
    } catch (err: any) {
      setError(err?.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-6 surface-panel rounded-2xl p-6 space-y-5">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center">
          <ShieldCheck className="w-5 h-5 text-cyan-400" />
        </div>
        <div>
          <h1 className="text-lg font-semibold text-white">
            {mode === "login" ? "Sign in to CityVerse OS" : "Create Citizen Account"}
          </h1>
          <p className="text-xs text-slate-400">
            Role-aware portal access with JWT refresh token rotation
          </p>
        </div>
      </div>

      <div className="flex rounded-lg bg-slate-900 p-1 border border-slate-800 text-xs">
        <button
          type="button"
          onClick={() => setMode("login")}
          className={`flex-1 py-1.5 rounded-md font-medium ${mode === "login" ? "bg-slate-800 text-white" : "text-slate-400"}`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => setMode("register")}
          className={`flex-1 py-1.5 rounded-md font-medium ${mode === "register" ? "bg-slate-800 text-white" : "text-slate-400"}`}
        >
          Register (Citizen)
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === "register" && (
          <div>
            <label className="block text-xs text-slate-300 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-500"
              placeholder="Aarav Mehta"
            />
          </div>
        )}
        <div>
          <label className="block text-xs text-slate-300 mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-500"
            placeholder="you@cityverse.local"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Password</label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-500"
            placeholder="Minimum 8 characters"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          <span>{mode === "login" ? "Sign In" : "Create Account"}</span>
        </button>
      </form>

      {mode === "login" && (
        <div className="pt-3 border-t border-slate-800 space-y-2">
          <div className="text-[11px] text-slate-400 font-medium">Development Role Accounts:</div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.label}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.pw);
                }}
                className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
              >
                {acc.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
