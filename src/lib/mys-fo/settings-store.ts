"use client";

import { useCallback, useEffect, useState } from "react";
import { defaultSettings, mergeSettings } from "./defaults";
import type { FoSettings } from "./types";

// The report's editable assumptions (fees, salaries, balances, scenarios,
// classification overrides) are presentation settings, not financial
// records, so they are kept in this browser's localStorage - no database
// table or migration is involved, and the underlying income / expense /
// commission records are never modified by editing them.
const KEY = "mys-financial-overview-settings-v1";

export function useFoSettings() {
  const [settings, setSettings] = useState<FoSettings>(defaultSettings);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time load of browser-only storage
      if (raw) setSettings(mergeSettings(JSON.parse(raw)));
    } catch (e) {
      console.error("Financial Overview: could not read saved assumptions", e);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(settings));
    } catch (e) {
      console.error("Financial Overview: could not save assumptions", e);
    }
  }, [settings, hydrated]);

  const update = useCallback((fn: (s: FoSettings) => FoSettings) => setSettings((s) => fn(s)), []);
  const reset = useCallback(() => setSettings(defaultSettings()), []);
  return { settings, update, reset, hydrated };
}
