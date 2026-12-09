"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bot, Cpu, Play, Send, ShieldAlert } from "lucide-react";
import { useAuth } from "@/lib/auth";
import {
  fetchAIGatewayTelemetry,
  fetchAgentsStatus,
  sendCopilotQuery,
  triggerAgentsCycle,
} from "@/lib/api";

export default function AIIntelligencePage() {
  const { isOperator, location } = useAuth();
  const [agents, setAgents] = useState<any[]>([]);
  const [telemetry, setTelemetry] = useState<any>(null);
  const [runningCycle, setRunningCycle] = useState(false);
  const [query, setQuery] = useState("");
  const [copilotRes, setCopilotRes] = useState<any>(null);
  const [asking, setAsking] = useState(false);

  const loadAll = async () => {
    if (!isOperator) return;
    try {
      const [aRes, tRes] = await Promise.all([fetchAgentsStatus(), fetchAIGatewayTelemetry()]);
      setAgents(aRes.agents || []);
      setTelemetry(tRes);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadAll();
  }, [isOperator]);

  if (!isOperator) {
    return (
      <div className="max-w-lg mx-auto mt-10 surface-panel rounded-xl p-6 text-center space-y-3">
        <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
        <h1 className="text-base font-semibold text-white">Operator Access Required</h1>
        <p className="text-xs text-slate-400">Sign in as an operator or administrator to inspect multi-agent orchestration and LLM telemetry.</p>
        <Link href="/login" className="inline-block px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 text-xs font-semibold">
          Sign In
        </Link>
      </div>
    );
  }

  const handleCycle = async () => {
    setRunningCycle(true);
    try {
      await triggerAgentsCycle(location.lat ?? undefined, location.lon ?? undefined);
      await loadAll();
    } finally {
      setRunningCycle(false);
    }
  };

  const handleCopilot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setAsking(true);
    try {
      const res = await sendCopilotQuery(query.trim(), location.lat ?? undefined, location.lon ?? undefined);
      setCopilotRes(res);
      await loadAll();
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Bot className="w-5 h-5 text-cyan-400" />
            <span>AI Intelligence &amp; Multi-Agent Centre</span>
          </h1>
          <p className="text-xs text-slate-400">
            Tool-equipped specialized agents, RAG incident retrieval, and verified LLM gateway telemetry
          </p>
        </div>
        <button
          type="button"
          onClick={handleCycle}
          disabled={runningCycle}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{runningCycle ? "Running Parallel Cycle..." : "Run Parallel Agent Cycle"}</span>
        </button>
      </div>

      {/* Copilot Query Box */}
      <div className="surface-panel rounded-xl p-4 space-y-3">
        <form onSubmit={handleCopilot} className="flex gap-2">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask CityVerse Copilot (e.g., 'Find nearest hospitals', 'Check air quality & weather', 'Show earthquake alerts')..."
            className="flex-1 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
          />
          <button
            type="submit"
            disabled={asking}
            className="px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{asking ? "Analyzing..." : "Ask Copilot"}</span>
          </button>
        </form>
        {copilotRes && (
          <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-xs space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Tool: <strong className="text-cyan-300">{copilotRes.tool_action}</strong></span>
              <span>Provider: <strong className="text-purple-300">{copilotRes.provider || "grounded"}</strong></span>
            </div>
            <div className="text-slate-200 whitespace-pre-wrap leading-relaxed">{copilotRes.reply}</div>
          </div>
        )}
      </div>

      {/* Agents Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {agents.map((a) => (
          <div key={a.name} className="surface-panel rounded-xl p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-white">{a.name}</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px]">{a.status}</span>
            </div>
            <div className="text-slate-400">{a.department}</div>
            <div className="flex flex-wrap gap-1 pt-1">
              {(a.tools || []).map((t: string) => (
                <span key={t} className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-mono text-cyan-300">
                  {t}
                </span>
              ))}
            </div>
            <div className="text-[11px] text-slate-400 pt-1">
              Completed cycles: <strong className="text-white">{a.tasks_completed}</strong>
              {a.critical_action_requires_human ? " • Human-Approval Gated" : ""}
            </div>
          </div>
        ))}
      </div>

      {/* LLM Gateway Telemetry (Real Config Status Only) */}
      {telemetry && (
        <div className="surface-panel rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-purple-400" />
              <span>AI Gateway Telemetry</span>
            </h2>
            <div className="text-xs text-slate-400 font-mono">
              Calls: {telemetry.total_calls} • Tokens: {telemetry.total_tokens_used} • Est. Cost: ${telemetry.total_cost_usd}
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(telemetry.providers || []).map((p: any) => (
              <div key={p.provider} className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-xs flex justify-between items-center">
                <div>
                  <div className="font-semibold text-white uppercase">{p.provider}</div>
                  <div className="text-[11px] text-slate-400 font-mono">{p.model}</div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                    p.configured ? "bg-emerald-500/15 text-emerald-300" : "bg-slate-800 text-slate-400"
                  }`}
                >
                  {p.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
