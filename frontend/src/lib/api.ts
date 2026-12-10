function getApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_BASE) return process.env.NEXT_PUBLIC_API_BASE;
  if (typeof window !== "undefined") {
    const h = window.location.hostname;
    if (h !== "localhost" && h !== "127.0.0.1") {
      return "/api/v1";
    }
  }
  return "http://localhost:8000/api/v1";
}
const WS_BASE = process.env.NEXT_PUBLIC_WS_BASE || "";

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  department?: string;
  is_active: boolean;
}

function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("cv_access_token");
}

function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("cv_refresh_token");
}

export function setAuthTokens(access: string, refresh: string, user: AuthUser) {
  if (typeof window === "undefined") return;
  localStorage.setItem("cv_access_token", access);
  localStorage.setItem("cv_refresh_token", refresh);
  localStorage.setItem("cv_user", JSON.stringify(user));
}

export function clearAuthTokens() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("cv_access_token");
  localStorage.removeItem("cv_refresh_token");
  localStorage.removeItem("cv_user");
}

async function tryRefreshToken(): Promise<string | null> {
  const refresh = getStoredRefreshToken();
  if (!refresh) return null;
  try {
    const res = await fetch(`${getApiBase()}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) {
      clearAuthTokens();
      return null;
    }
    const data = await res.json();
    setAuthTokens(data.access_token, data.refresh_token, data.user);
    return data.access_token;
  } catch {
    return null;
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }
  const token = getStoredAccessToken();
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let res = await fetch(`${getApiBase()}${path}`, { ...options, headers });
  if (res.status === 401 && getStoredRefreshToken()) {
    const newAccess = await tryRefreshToken();
    if (newAccess) {
      headers.set("Authorization", `Bearer ${newAccess}`);
      res = await fetch(`${getApiBase()}${path}`, { ...options, headers });
    }
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || detail;
    } catch {
      // ignore parse error
    }
    throw new Error(detail);
  }
  return res.json();
}

// Auth
export const loginUser = (email: string, password: string) =>
  apiFetch<{ access_token: string; refresh_token: string; user: AuthUser }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });

export const registerUser = (email: string, full_name: string, password: string) =>
  apiFetch<{ access_token: string; refresh_token: string; user: AuthUser }>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, full_name, password }),
  });

export const logoutUser = async () => {
  const refresh = getStoredRefreshToken();
  try {
    await apiFetch("/auth/logout", {
      method: "POST",
      body: JSON.stringify({ refresh_token: refresh }),
    });
  } finally {
    clearAuthTokens();
  }
};

export const fetchMe = () => apiFetch<{ user: AuthUser }>("/auth/me");
export const fetchUsers = () => apiFetch<{ users: AuthUser[]; available_roles: string[] }>("/users");
export const updateUserRole = (userId: string, role: string, is_active?: boolean) =>
  apiFetch(`/users/${userId}/role`, {
    method: "PATCH",
    body: JSON.stringify({ role, is_active }),
  });
export const fetchAuditLogs = (limit = 50) => apiFetch(`/audit-logs?limit=${limit}`);

// Location & Live Data
export async function detectLocation(lat?: number, lon?: number, accuracy?: number) {
  const params = new URLSearchParams();
  if (lat !== undefined) params.append("lat", lat.toString());
  if (lon !== undefined) params.append("lon", lon.toString());
  if (accuracy !== undefined) params.append("gps_accuracy_m", accuracy.toString());
  if (typeof Intl !== "undefined") params.append("user_tz", Intl.DateTimeFormat().resolvedOptions().timeZone);
  if (typeof navigator !== "undefined") params.append("user_lang", navigator.language);
  return apiFetch(`/location/detect?${params.toString()}`);
}

export const searchLocations = (q: string) =>
  apiFetch(`/location/search?q=${encodeURIComponent(q)}`);

export const fetchRadiusIntel = (lat: number, lon: number, radius_km = 5.0, category = "ALL") =>
  apiFetch(`/location/radius-intel?lat=${lat}&lon=${lon}&radius_km=${radius_km}&category=${encodeURIComponent(category)}`);

export const fetchRoadNetwork = (lat: number, lon: number, radius_km = 3.0) =>
  apiFetch(`/location/roads?lat=${lat}&lon=${lon}&radius_km=${radius_km}`);

export const fetchBuildings = (lat: number, lon: number, radius_m = 400) =>
  apiFetch(`/location/buildings?lat=${lat}&lon=${lon}&radius_m=${radius_m}`);

export const fetchRoute = (startLat: number, startLon: number, endLat: number, endLon: number, profile = "driving") =>
  apiFetch(`/location/route?start_lat=${startLat}&start_lon=${startLon}&end_lat=${endLat}&end_lon=${endLon}&profile=${profile}`);

export const fetchCityState = (lat?: number, lon?: number) => {
  const qs = lat !== undefined && lon !== undefined ? `?lat=${lat}&lon=${lon}` : "";
  return apiFetch(`/city/state${qs}`);
};

export const fetchLiveTraffic = (lat: number, lon: number) =>
  apiFetch(`/traffic/live?lat=${lat}&lon=${lon}`);

export const getTrafficTileTemplateUrl = () => `${getApiBase()}/traffic/tile/{z}/{x}/{y}.png`;

export const fetchPublicAlerts = (lat?: number, lon?: number) => {
  const qs = lat !== undefined && lon !== undefined ? `?lat=${lat}&lon=${lon}` : "";
  return apiFetch(`/alerts${qs}`);
};

// Emergency Operations & SOS
export const submitCitizenSOS = (payload: {
  category: string;
  description: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  location_source: string;
  gps_accuracy_m?: number;
  image_data?: string;
  severity?: string;
  client_submission_id?: string;
}) =>
  apiFetch("/citizen/sos", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const fetchMySOS = () => apiFetch("/citizen/sos/my");
export const trackIncident = (trackingId: string) => apiFetch(`/incidents/track/${encodeURIComponent(trackingId)}`);
export const fetchActiveIncidents = (status?: string) =>
  apiFetch(`/incidents/active${status ? `?status=${encodeURIComponent(status)}` : ""}`);
export const updateIncidentStatus = (
  incidentId: string,
  payload: { status: string; note?: string; assigned_department?: string; severity?: string; resource_id?: string }
) =>
  apiFetch(`/incidents/${incidentId}/status`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
export const fetchResources = () => apiFetch("/resources");

// AI & Simulations
export const sendCopilotQuery = (query: string, user_lat?: number, user_lon?: number) =>
  apiFetch("/copilot/query", {
    method: "POST",
    body: JSON.stringify({ query, user_lat, user_lon }),
  });

export const fetchAgentsStatus = () => apiFetch("/agents/status");
export const triggerAgentsCycle = (lat?: number, lon?: number) => {
  const qs = lat !== undefined && lon !== undefined ? `?lat=${lat}&lon=${lon}` : "";
  return apiFetch(`/agents/run-cycle${qs}`, { method: "POST" });
};
export const simulateScenario = (scenario_key: string, severity = 8, location = "Selected Sector") =>
  apiFetch("/scenario/simulate", {
    method: "POST",
    body: JSON.stringify({ scenario_key, severity, location }),
  });
export const triggerDisaster = (disaster_type: string, severity = 8, location = "Selected Sector", lat?: number, lon?: number) =>
  apiFetch("/disaster/trigger", {
    method: "POST",
    body: JSON.stringify({ disaster_type, severity, location, lat, lon }),
  });
export const resolveDisaster = () => apiFetch("/disaster/resolve", { method: "POST" });
export const fetchPendingApprovals = () => apiFetch("/human-approval/pending");
export const processHumanApproval = (req_id: string, approved: boolean, comment = "") =>
  apiFetch("/human-approval/process", {
    method: "POST",
    body: JSON.stringify({ req_id, approved, comment }),
  });
export const fetchAIGatewayTelemetry = () => apiFetch("/telemetry/ai-gateway");
export const fetchAdminDataSources = () => apiFetch("/admin/data-sources");
export const runAdminHealthChecks = () => apiFetch("/admin/data-sources/health-check", { method: "POST" });
export const fetchDemoOverview = (limit = 25) => apiFetch(`/demo/overview?limit=${limit}`);
export const triggerDemoSeed = (count = 1000) => apiFetch(`/demo/seed?count=${count}`, { method: "POST" });

export function createCityWebSocket(onMessage: (event: any) => void): WebSocket | null {
  const token = getStoredAccessToken();
  if (!token || typeof window === "undefined") return null;
  const h = window.location.hostname;
  const wsUrl = WS_BASE || (h === "localhost" || h === "127.0.0.1" ? "ws://localhost:8000/ws/city" : "");
  if (!wsUrl) return null;
  try {
    const ws = new WebSocket(`${wsUrl}?token=${encodeURIComponent(token)}`);
    ws.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data));
      } catch {
        // ignore parse errors
      }
    };
    return ws;
  } catch {
    return null;
  }
}
