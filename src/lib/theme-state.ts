import type { ThemePref } from "@/shared";
import { DARK_QUERY, THEME_STORAGE_KEY } from "@/tokens/theme-contract";

export const prefersDark = window.matchMedia(DARK_QUERY);

export function readTheme(): ThemePref {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    if (value === "system" || value === "dark") return value;
  } catch {
    console.warn("[THEME_READ_FAILED]");
  }
  return "light";
}

export function applyTheme(preference: ThemePref) {
  const dark = preference === "system" ? prefersDark.matches : preference === "dark";
  document.documentElement.classList.toggle("dark", dark);
}
