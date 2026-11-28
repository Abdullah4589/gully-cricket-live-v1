import { useColorScheme, useWindowDimensions } from "react-native";
import { create } from "zustand";

import { readThemePreference, writeThemePreference } from "./db/database";
import type { ThemePreference } from "./db/database";

export type ThemeMode = ThemePreference;
export type ResolvedTheme = "light" | "dark";

export interface Palette {
  background: string;
  card: string;
  surfaceAlt: string;
  cream: string;
  amber: string;
  clay: string;
  six: string;
  extra: string;
  muted: string;
  line: string;
  ink: string;
  headerBg: string;
  headerInk: string;
}

export const lightColors: Palette = {
  background: "#f3f5f8",
  card: "#ffffff",
  surfaceAlt: "#f8fafc",
  cream: "#111827",
  amber: "#0284c7",
  clay: "#dc2626",
  six: "#15803d",
  extra: "#d97706",
  muted: "#526071",
  line: "#dbe3ec",
  ink: "#ffffff",
  headerBg: "#0369a1",
  headerInk: "#ffffff",
};

export const darkColors: Palette = {
  background: "#0b1118",
  card: "#131c26",
  surfaceAlt: "#1a2634",
  cream: "#f1f5f9",
  amber: "#38bdf8",
  clay: "#ef4444",
  six: "#22c55e",
  extra: "#f59e0b",
  muted: "#94a3b8",
  line: "#243242",
  ink: "#0b1118",
  headerBg: "#0f172a",
  headerInk: "#f8fafc",
};

export const colors = darkColors;
export const hit = 44;

/**
 * NOAA solar elevation approximation for local sunrise and sunset in minutes
 * from midnight. Falls back to 06:00–18:00 at extreme latitudes.
 */
export function solarWindowMinutes(
  date: Date,
  latDeg = 24.86,
  lonDeg = -(date.getTimezoneOffset() / 4),
): { sunrise: number; sunset: number } {
  const rad = Math.PI / 180;
  const yearStart = new Date(date.getFullYear(), 0, 0).getTime();
  const dayOfYear = Math.floor((date.getTime() - yearStart) / 86_400_000);
  const gamma = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const lat = latDeg * rad;
  const cosHa = Math.cos(90.833 * rad) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl);
  if (cosHa < -1 || cosHa > 1 || Number.isNaN(cosHa)) {
    return { sunrise: 360, sunset: 1080 };
  }
  const haDeg = Math.acos(cosHa) / rad;
  const tzOffsetMin = -date.getTimezoneOffset();
  const sunrise = 720 - 4 * (lonDeg + haDeg) - eqTime + tzOffsetMin;
  const sunset = 720 - 4 * (lonDeg - haDeg) - eqTime + tzOffsetMin;
  return { sunrise, sunset };
}

export function isDarkBySun(date: Date = new Date(), latDeg = 24.86, lonDeg?: number): boolean {
  const nowMin = date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  const win = solarWindowMinutes(date, latDeg, lonDeg ?? -(date.getTimezoneOffset() / 4));
  return nowMin < win.sunrise || nowMin >= win.sunset;
}

export function resolveThemeMode(
  mode: ThemeMode,
  deviceScheme: "light" | "dark" | null | undefined,
  now: Date = new Date(),
): ResolvedTheme {
  if (mode === "light" || mode === "dark") {
    return mode;
  }
  if (mode === "sun") {
    return isDarkBySun(now) ? "dark" : "light";
  }
  return deviceScheme === "light" ? "light" : "dark";
}

interface ThemeStore {
  mode: ThemeMode;
  tick: number;
  hydrate: () => Promise<void>;
  setMode: (mode: ThemeMode) => Promise<void>;
  bumpTick: () => void;
}

export const useThemeStore = create<ThemeStore>((set) => ({
  mode: "device",
  tick: 0,
  async hydrate() {
    try {
      const mode = await readThemePreference();
      set({ mode });
    } catch {
      // Keep default if settings cannot be read yet.
    }
  },
  async setMode(mode) {
    set({ mode });
    try {
      await writeThemePreference(mode);
    } catch {
      // Non-fatal in tests or before DB init.
    }
  },
  bumpTick() {
    set((state) => ({ tick: state.tick + 1 }));
  },
}));

export function useTheme() {
  const mode = useThemeStore((store) => store.mode);
  const setMode = useThemeStore((store) => store.setMode);
  useThemeStore((store) => store.tick);
  const deviceScheme = useColorScheme();
  const resolved = resolveThemeMode(mode, deviceScheme);
  return {
    mode,
    resolved,
    isDark: resolved === "dark",
    colors: resolved === "dark" ? darkColors : lightColors,
    setMode,
  };
}

export function useResponsive() {
  const { width } = useWindowDimensions();
  return {
    width,
    isDesktop: width >= 840,
    maxWidth: 1120,
  };
}
