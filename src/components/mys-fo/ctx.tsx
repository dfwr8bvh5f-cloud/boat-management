"use client";

import { createContext, useContext } from "react";
import type { Locale } from "@/lib/i18n/dictionaries";
import { makeT, type LabelKey } from "@/lib/mys-fo/labels";

export type ReportMode = "internal" | "partner";

export type FoContextValue = {
  locale: Locale;
  t: (key: LabelKey, vars?: Record<string, string | number>) => string;
  mode: ReportMode;
  intl: string;
};

const Ctx = createContext<FoContextValue | null>(null);

export const INTL_LOCALE: Record<Locale, string> = { he: "he-IL", en: "en-GB", el: "el-GR" };

export function FoProvider({ locale, mode, children }: { locale: Locale; mode: ReportMode; children: React.ReactNode }) {
  const value: FoContextValue = { locale, mode, intl: INTL_LOCALE[locale], t: makeT(locale) };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFo(): FoContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFo must be used inside FoProvider");
  return v;
}
