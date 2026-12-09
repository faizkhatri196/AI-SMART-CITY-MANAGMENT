"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  AuthUser,
  clearAuthTokens,
  detectLocation,
  fetchMe,
  loginUser,
  logoutUser,
  registerUser,
  setAuthTokens,
} from "./api";

export type LocationStatusState =
  | "DETECTING"
  | "PERMISSION_REQUIRED"
  | "DETECTED"
  | "DENIED"
  | "UNAVAILABLE"
  | "MANUAL"
  | "LAST_KNOWN";

export interface LocationState {
  lat: number | null;
  lon: number | null;
  accuracy: number | null;
  city: string;
  address: string;
  country?: string;
  source: "GPS" | "MANUAL" | "MAP_PICKER" | "UNSET";
  status: LocationStatusState;
  errorMessage?: string;
  updatedAt?: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  location: LocationState;
  setLocationState: (loc: LocationState) => void;
  requestBrowserGPS: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (email: string, fullName: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  isOperator: boolean;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OPERATOR_ROLES = new Set([
  "ADMIN",
  "CITY_OPERATOR",
  "POLICE",
  "FIRE_DEPARTMENT",
  "AMBULANCE_EMS",
  "HOSPITAL",
]);

export function getPortalForRole(role?: string): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "CITY_OPERATOR":
      return "/command-center";
    case "FIRE_DEPARTMENT":
      return "/portal/fire";
    case "POLICE":
      return "/portal/police";
    case "HOSPITAL":
      return "/portal/hospital";
    case "AMBULANCE_EMS":
      return "/portal/ems";
    case "CITIZEN":
    default:
      return "/citizen";
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [location, setLocationStateInternal] = useState<LocationState>({
    lat: null,
    lon: null,
    accuracy: null,
    city: "",
    address: "",
    source: "UNSET",
    status: "PERMISSION_REQUIRED",
  });

  const updateLocation = useCallback((loc: LocationState) => {
    const withTime = { ...loc, updatedAt: loc.updatedAt || new Date().toISOString() };
    setLocationStateInternal(withTime);
    if (typeof window !== "undefined" && loc.lat !== null && loc.lon !== null) {
      localStorage.setItem("cv_selected_location", JSON.stringify(withTime));
    }
  }, []);

  const requestBrowserGPS = useCallback(async () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStateInternal((prev) => ({
        ...prev,
        status: "UNAVAILABLE",
        errorMessage: "Browser geolocation is not supported on this device. Please search for your city manually.",
      }));
      return;
    }

    setLocationStateInternal((prev) => ({
      ...prev,
      status: "DETECTING",
      errorMessage: undefined,
    }));

    return new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          const accuracy = pos.coords.accuracy ?? null;
          try {
            const details = await detectLocation(lat, lon, accuracy ?? undefined);
            updateLocation({
              lat,
              lon,
              accuracy,
              city: details.city || details.locality || "Detected Location",
              address: details.current_address || `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
              country: details.country || "",
              source: "GPS",
              status: "DETECTED",
            });
          } catch {
            updateLocation({
              lat,
              lon,
              accuracy,
              city: "Detected GPS Coordinates",
              address: `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
              source: "GPS",
              status: "DETECTED",
            });
          }
          resolve();
        },
        (err) => {
          if (err.code === err.PERMISSION_DENIED) {
            setLocationStateInternal((prev) => ({
              ...prev,
              status: prev.lat !== null ? "LAST_KNOWN" : "DENIED",
              errorMessage: "Location permission denied. Please search and select a location manually.",
            }));
          } else {
            setLocationStateInternal((prev) => ({
              ...prev,
              status: prev.lat !== null ? "LAST_KNOWN" : "UNAVAILABLE",
              errorMessage: "Unable to acquire GPS fix. Please select a location manually.",
            }));
          }
          resolve();
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    });
  }, [updateLocation]);

  useEffect(() => {
    const savedLoc = localStorage.getItem("cv_selected_location");
    if (savedLoc) {
      try {
        const parsed = JSON.parse(savedLoc);
        if (typeof parsed.lat === "number" && typeof parsed.lon === "number") {
          setLocationStateInternal({ ...parsed, status: "LAST_KNOWN" });
        }
      } catch {
        // ignore
      }
    }

    const token = localStorage.getItem("cv_access_token");
    if (!token) {
      setLoading(false);
      return;
    }
    fetchMe()
      .then((res) => setUser(res.user))
      .catch(() => {
        clearAuthTokens();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email: string, password: string) => {
    const res = await loginUser(email, password);
    setAuthTokens(res.access_token, res.refresh_token, res.user);
    setUser(res.user);
    return res.user;
  };

  const register = async (email: string, fullName: string, password: string) => {
    const res = await registerUser(email, fullName, password);
    setAuthTokens(res.access_token, res.refresh_token, res.user);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    await logoutUser();
    setUser(null);
  };

  const isOperator = Boolean(user && OPERATOR_ROLES.has(user.role));
  const isAdmin = Boolean(user && user.role === "ADMIN");

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        location,
        setLocationState: updateLocation,
        requestBrowserGPS,
        login,
        register,
        logout,
        isOperator,
        isAdmin,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
