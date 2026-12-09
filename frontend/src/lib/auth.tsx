"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { AuthUser, clearAuthTokens, fetchMe, loginUser, logoutUser, registerUser, setAuthTokens } from "./api";

interface LocationState {
  lat: number | null;
  lon: number | null;
  accuracy: number | null;
  city: string;
  address: string;
  source: "GPS" | "MANUAL" | "MAP_PICKER" | "UNSET";
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  location: LocationState;
  setLocationState: (loc: LocationState) => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (email: string, fullName: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  isOperator: boolean;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const OPERATOR_ROLES = new Set([
  "SUPER_ADMIN",
  "CITY_ADMIN",
  "EMERGENCY_OPERATOR",
  "DEPARTMENT_MANAGER",
  "POLICE_OFFICER",
  "FIRE_RESPONDER",
  "MEDICAL_RESPONDER",
]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [location, setLocationState] = useState<LocationState>({
    lat: null,
    lon: null,
    accuracy: null,
    city: "",
    address: "",
    source: "UNSET",
  });

  useEffect(() => {
    const savedLoc = localStorage.getItem("cv_selected_location");
    if (savedLoc) {
      try {
        setLocationState(JSON.parse(savedLoc));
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

  const updateLocation = (loc: LocationState) => {
    setLocationState(loc);
    if (typeof window !== "undefined" && loc.lat !== null && loc.lon !== null) {
      localStorage.setItem("cv_selected_location", JSON.stringify(loc));
    }
  };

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
  const isAdmin = Boolean(user && (user.role === "SUPER_ADMIN" || user.role === "CITY_ADMIN"));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        location,
        setLocationState: updateLocation,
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
