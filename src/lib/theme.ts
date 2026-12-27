import { useLayoutEffect, useState } from "react";
import type { ThemePref } from "@/shared";
import { THEME_STORAGE_KEY } from "@/tokens/theme-contract";
import { applyTheme, readTheme, prefersDark } from "./theme-state";

// The library and popup share an extension origin. Storage events update
// the other view, while the initiating view updates its own local state.
export function useTheme() {
  const [pref, setPreference] = useState(readTheme);
  useLayoutEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) setPreference(readTheme());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useLayoutEffect(() => {
    const apply = () => applyTheme(pref);
    apply();
    if (pref !== "system") return;
    prefersDark.addEventListener("change", apply);
    return () => prefersDark.removeEventListener("change", apply);
  }, [pref]);
  function setPref(value: ThemePref) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, value);
    } catch {
      console.warn("[THEME_SAVE_FAILED]");
    }
    setPreference(value);
  }
  return { pref, setPref };
}
