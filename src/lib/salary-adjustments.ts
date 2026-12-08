// A salary period can carry any number of extras (positive) and deductions
// (negative). The database still has just the two original columns,
// `bonus_amount` and `bonus_description` (no schema change), so:
//
//  - bonus_amount is always the NET total of every line, so every existing
//    total / expense calculation that reads it keeps working untouched;
//  - bonus_description holds the lines themselves: a plain string when
//    there's a single line (exactly what older rows already contain), or a
//    JSON array once there are several.

import { round2 } from "@/lib/money";

export type SalaryAdjustment = { amount: number; description: string };


export function adjustmentsTotal(items: SalaryAdjustment[]): number {
  return round2(items.reduce((sum, i) => sum + i.amount, 0));
}

export function parseAdjustments(amount: number | null, description: string | null): SalaryAdjustment[] {
  if (description && description.startsWith("[")) {
    try {
      const raw: unknown = JSON.parse(description);
      if (Array.isArray(raw)) {
        const items = raw
          .filter(
            (r): r is { amount: number; description?: string } =>
              typeof r === "object" && r !== null && typeof (r as { amount?: unknown }).amount === "number"
          )
          .map((r) => ({ amount: r.amount, description: r.description ?? "" }))
          .filter((r) => r.amount !== 0);
        if (items.length > 0) return items;
      }
    } catch {
      // Not our JSON - an ordinary description that happens to start with "[".
    }
  }
  if (amount == null || amount === 0) return [];
  return [{ amount, description: description ?? "" }];
}

export function serializeAdjustments(items: SalaryAdjustment[]): { bonus_amount: number | null; bonus_description: string | null } {
  const kept = items.filter((i) => i.amount !== 0).map((i) => ({ amount: round2(i.amount), description: i.description.trim() }));
  if (kept.length === 0) return { bonus_amount: null, bonus_description: null };
  return {
    bonus_amount: adjustmentsTotal(kept),
    bonus_description: kept.length === 1 ? kept[0].description || null : JSON.stringify(kept),
  };
}
