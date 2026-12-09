"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  CloudOff,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { fetchMySOS, fetchPublicAlerts, submitCitizenSOS, trackIncident } from "@/lib/api";
import {
  enqueueOfflineSOS,
  listQueuedSOS,
  QueuedSOS,
  syncOfflineSOSQueue,
} from "@/lib/offlineQueue";
import { LocationSelectorBar } from "@/components/LocationSelectorBar";
import { StatusBadge } from "@/components/StatusBadge";

const CATEGORIES = [
  "Fire",
  "Road Accident",
  "Medical",
  "Flood",
  "Earthquake",
  "Building Collapse",
  "Industrial Accident",
  "Chemical Hazard",
  "Public Safety",
  "Natural Disaster",
  "Other",
];

export default function CitizenPortalPage() {
  const { user, location } = useAuth();
  const [category, setCategory] = useState("Medical");
  const [severity, setSeverity] = useState("HIGH");
  const [description, setDescription] = useState("");
  const [manualAddress, setManualAddress] = useState("");
  const [imageData, setImageData] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<{ type: "delivered" | "queued" | "error"; text: string } | null>(null);

  const [offlineQueue, setOfflineQueue] = useState<QueuedSOS[]>([]);
  const [myIncidents, setMyIncidents] = useState<any[]>([]);
  const [trackId, setTrackId] = useState("");
  const [trackedIncident, setTrackedIncident] = useState<any>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<any>(null);

  const refreshAll = async () => {
    setOfflineQueue(await listQueuedSOS());
    if (user) {
      try {
        const res = await fetchMySOS();
        setMyIncidents(res.incidents || []);
      } catch {
        // ignore if offline
      }
    }
    try {
      const al = await fetchPublicAlerts(location.lat ?? undefined, location.lon ?? undefined);
      setAlerts(al);
    } catch {
      // ignore if offline
    }
  };

  useEffect(() => {
    refreshAll();
  }, [user, location.lat, location.lon]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setSubmitBanner({ type: "error", text: "Image must be under 1 MB." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result));
    reader.readAsDataURL(file);
  };

  const handleSubmitSOS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setSubmitBanner({ type: "error", text: "Please sign in first to submit a verified SOS." });
      return;
    }
    const addr = manualAddress.trim() || location.address;
    if (location.lat === null && !addr) {
      setSubmitBanner({ type: "error", text: "Provide GPS location or enter a manual address." });
      return;
    }

    setSubmitting(true);
    setSubmitBanner(null);
    const clientSubmissionId =
      typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `sos-${Date.now()}`;

    const payload = {
      category,
      description,
      latitude: location.lat ?? undefined,
      longitude: location.lon ?? undefined,
      address: addr || undefined,
      location_source: location.source !== "UNSET" ? location.source : "MANUAL",
      gps_accuracy_m: location.accuracy ?? undefined,
      image_data: imageData,
      severity,
      client_submission_id: clientSubmissionId,
    };

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await enqueueOfflineSOS(payload);
      setOfflineQueue(await listQueuedSOS());
      setDescription("");
      setImageData(undefined);
      setSubmitBanner({
        type: "queued",
        text: "Device is offline. SOS queued locally in IndexedDB — it has NOT reached emergency services yet and will auto-sync when online.",
      });
      setSubmitting(false);
      return;
    }

    try {
      const res = await submitCitizenSOS(payload);
      setDescription("");
      setImageData(undefined);
      setSubmitBanner({
        type: "delivered",
        text: `SOS received (Tracking ID: ${res.tracking_id}). Queued for operator verification — dispatch requires operator confirmation.`,
      });
      await refreshAll();
    } catch {
      await enqueueOfflineSOS(payload);
      setOfflineQueue(await listQueuedSOS());
      setSubmitBanner({
        type: "queued",
        text: "Network unreachable. SOS saved to local offline queue — NOT yet delivered to emergency services.",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncNow = async () => {
    await syncOfflineSOSQueue();
    await refreshAll();
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackedIncident(null);
    if (!trackId.trim()) return;
    try {
      const res = await trackIncident(trackId.trim());
      setTrackedIncident(res.incident);
    } catch (err: any) {
      setTrackError(err?.message || "Incident not found");
    }
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-white">Citizen Portal &amp; Offline-First SOS</h1>
          <p className="text-xs text-slate-400">
            Submit emergency reports with GPS or manual location, track status, and view public hazard alerts
          </p>
        </div>
        {!user && (
          <Link
            href="/login"
            className="px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/35 text-xs font-medium text-cyan-300"
          >
            Sign In to Submit SOS
          </Link>
        )}
      </div>

      <LocationSelectorBar />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* SOS Form */}
        <form onSubmit={handleSubmitSOS} className="surface-panel rounded-xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400" />
              <span>Emergency SOS Intake</span>
            </h2>
            <span className="text-[11px] text-slate-400">Offline Queue Ready</span>
          </div>

          {submitBanner && (
            <div
              className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
                submitBanner.type === "delivered"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  : submitBanner.type === "queued"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                  : "bg-red-500/10 border-red-500/30 text-red-300"
              }`}
            >
              {submitBanner.type === "delivered" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CloudOff className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{submitBanner.text}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Urgency</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MODERATE">MODERATE</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">
              Location / Landmark {location.address ? "(Auto-filled from GPS/Search if left blank)" : "(Required if no GPS)"}
            </label>
            <input
              type="text"
              value={manualAddress}
              onChange={(e) => setManualAddress(e.target.value)}
              placeholder={location.address || "Enter street address or landmark"}
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Description</label>
            <textarea
              required
              minLength={5}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the emergency, injuries, or hazards clearly..."
              className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer">
              <Camera className="w-3.5 h-3.5" />
              <span>{imageData ? "Image Attached" : "Attach Photo (optional)"}</span>
              <input type="file" accept="image/*" onChange={handleImageChange} className="hidden" />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>Submit SOS Report</span>
            </button>
          </div>
        </form>

        {/* Tracking + Offline Queue */}
        <div className="space-y-4">
          <div className="surface-panel rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-white">Track Incident by ID</h2>
            <form onSubmit={handleTrack} className="flex gap-2">
              <input
                type="text"
                value={trackId}
                onChange={(e) => setTrackId(e.target.value)}
                placeholder="e.g. SOS-20261209-A1B2"
                className="flex-1 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white border border-slate-700 inline-flex items-center gap-1"
              >
                <Search className="w-3.5 h-3.5" /> Track
              </button>
            </form>
            {trackError && <div className="text-xs text-red-400">{trackError}</div>}
            {trackedIncident && (
              <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-cyan-300 font-semibold">{trackedIncident.tracking_id}</span>
                  <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-medium">
                    {trackedIncident.status}
                  </span>
                </div>
                <div className="text-slate-300">{trackedIncident.description}</div>
                <div className="space-y-1 pt-1 border-t border-slate-800">
                  {(trackedIncident.timeline || []).map((ev: any) => (
                    <div key={ev.id} className="text-[11px] text-slate-400 flex justify-between gap-2">
                      <span>
                        <strong className="text-slate-200">{ev.to_status}</strong> — {ev.note}
                      </span>
                      <span className="font-mono shrink-0">{new Date(ev.created_at).toLocaleTimeString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="surface-panel rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>Local Offline Queue ({offlineQueue.length})</span>
              </h2>
              <button
                type="button"
                onClick={handleSyncNow}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Sync Now
              </button>
            </div>
            {offlineQueue.length === 0 ? (
              <div className="text-xs text-slate-500">No offline SOS items queued on this device.</div>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {offlineQueue.map((q) => (
                  <div key={q.client_submission_id} className="p-2 rounded bg-slate-900 border border-slate-800 text-xs flex justify-between gap-2">
                    <div>
                      <div className="font-medium text-white">{q.category}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-xs">{q.description}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded self-start text-[10px] font-mono ${
                        q.delivery_status === "DELIVERED"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {q.delivery_status === "DELIVERED" ? q.tracking_id : q.delivery_status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* My Submitted Incidents + Public Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-panel rounded-xl p-4 space-y-2.5">
          <h2 className="text-sm font-semibold text-white">My Recent Reports</h2>
          {myIncidents.length === 0 ? (
            <div className="text-xs text-slate-500">No submitted incidents found for your account.</div>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {myIncidents.map((inc) => (
                <div key={inc.id} className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono text-cyan-300">{inc.tracking_id}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">{inc.status}</span>
                  </div>
                  <div className="text-slate-300">{inc.title}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="surface-panel rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Public Hazard &amp; GDACS Alerts</h2>
            <StatusBadge status={alerts?.gdacs?.status || "UNAVAILABLE"} timestamp={alerts?.gdacs?.fetched_at} />
          </div>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {(alerts?.gdacs?.events || []).slice(0, 5).map((ev: any, idx: number) => (
              <div key={idx} className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 text-xs">
                <div className="font-medium text-amber-300">{ev.title}</div>
                <div className="text-[11px] text-slate-400">
                  {ev.country} • Alert Level: {ev.alert_level}
                  {ev.distance_km !== undefined ? ` • ${ev.distance_km} km away` : ""}
                </div>
              </div>
            ))}
            {!(alerts?.gdacs?.events || []).length && (
              <div className="text-xs text-slate-500">No active GDACS alerts loaded.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
