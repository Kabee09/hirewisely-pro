import { create } from "zustand";
import { authAPI } from "../lib/api";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

async function tryRefresh() {
  const refresh = localStorage.getItem("refresh_token");
  if (!refresh) return false;
  try {
    const res = await fetch(`${BASE}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refresh }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    localStorage.setItem("access_token", data.access_token);
    localStorage.setItem("refresh_token", data.refresh_token);
    return true;
  } catch {
    return false;
  }
}

export const useAuthStore = create((set, get) => ({
  user: null, loading: true, onboarding: null, error: null,
  init: async () => {
    const token = localStorage.getItem("access_token");
    if (!token) { set({ loading: false }); return; }
    try {
      const [meRes, obRes] = await Promise.all([authAPI.me(), authAPI.onboarding()]);
      set({ user: meRes.data, onboarding: obRes.data, loading: false });
    } catch {
      const refreshed = await tryRefresh();
      if (refreshed) {
        try {
          const [meRes, obRes] = await Promise.all([authAPI.me(), authAPI.onboarding()]);
          set({ user: meRes.data, onboarding: obRes.data, loading: false });
          return;
        } catch {}
      }
      localStorage.removeItem("access_token");
      localStorage.removeItem("refresh_token");
      set({ user: null, loading: false });
    }
  },
  register: async (email, password, role) => {
    set({ error: null });
    try {
      const { data } = await authAPI.register({ email, password, role });
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      await get().init();
      return { ok: true };
    } catch (err) {
      const msg = err.response?.data?.detail || "Registration failed";
      const pwErrors = typeof msg === "object" ? msg.password_errors : null;
      set({ error: pwErrors ? pwErrors.join(" · ") : msg });
      return { ok: false };
    }
  },
  login: async (email, password) => {
    set({ error: null });
    try {
      const { data } = await authAPI.login({ email, password });
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      await get().init();
      return { ok: true };
    } catch (err) {
      const detail = err.response?.data?.detail;
      const msg = typeof detail === "string"
        ? detail
        : err.response?.status >= 500
          ? "Server error — try again or restart the backend"
          : "Invalid credentials";
      set({ error: msg });
      return { ok: false };
    }
  },
  logout: () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    set({ user: null, onboarding: null });
  },
  refreshOnboarding: async () => {
    try { const { data } = await authAPI.onboarding(); set({ onboarding: data }); } catch {}
  },
  clearError: () => set({ error: null }),
}));
