import { round2 } from "@/lib/money";
import type { MysBudgetLine } from "@/lib/types/database";

export const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

type PlanLine = Pick<MysBudgetLine, "amount" | "months" | "client_amount">;

// Planned cost for the whole year: amount x the months the line occurs in.
export function lineAnnual(line: PlanLine): number {
  return round2(line.amount * line.months.length);
}

// Planned billing to the client for the whole year. Null while billing is not
// planned - it is never derived or guessed.
export function lineAnnualBilling(line: PlanLine): number | null {
  return line.client_amount == null ? null : round2(line.client_amount * line.months.length);
}

// Planned cost per calendar month (index 0 = January).
export function plannedByMonth(lines: PlanLine[]): number[] {
  const out = ALL_MONTHS.map(() => 0);
  for (const l of lines) for (const m of l.months) if (m >= 1 && m <= 12) out[m - 1] += l.amount;
  return out.map(round2);
}

export function sumAnnual(lines: PlanLine[]): number {
  return round2(lines.reduce((s, l) => s + lineAnnual(l), 0));
}

// Behalf-payment plan: cost, billing and margin. Margin only counts lines
// whose billing IS planned, so an unpriced line can't fake a margin.
export function behalfPlan(lines: PlanLine[]) {
  const cost = sumAnnual(lines);
  const priced = lines.filter((l) => l.client_amount != null);
  const pricedCost = sumAnnual(priced);
  const billing = round2(priced.reduce((s, l) => s + (lineAnnualBilling(l) ?? 0), 0));
  return { cost, pricedCost, billing, margin: round2(billing - pricedCost), unpricedCost: round2(cost - pricedCost) };
}

// Planned commission per calendar month on the behalf-payment lines: billing
// minus cost, only for lines whose billing IS planned (index 0 = January).
export function commissionByMonth(lines: PlanLine[]): number[] {
  const out = ALL_MONTHS.map(() => 0);
  for (const l of lines) {
    if (l.client_amount == null) continue;
    for (const m of l.months) if (m >= 1 && m <= 12) out[m - 1] += l.client_amount - l.amount;
  }
  return out.map(round2);
}

type IncomeLine = Pick<MysBudgetLine, "amount" | "months">;

// Expected income per calendar month (index 0 = January) and for the year.
export function incomeByMonth(lines: IncomeLine[]): number[] {
  const out = ALL_MONTHS.map(() => 0);
  for (const l of lines) for (const m of l.months) if (m >= 1 && m <= 12) out[m - 1] += l.amount;
  return out.map(round2);
}

export function incomeAnnual(lines: IncomeLine[]): number {
  return round2(lines.reduce((s, l) => s + l.amount * l.months.length, 0));
}

// Sums dated amounts into calendar months (index 0 = January) for one year.
// A row with no date or a date outside `year` is not counted - never guessed.
export function sumByMonth(rows: { amount: number; date: string | null }[], year: number): number[] {
  const out = ALL_MONTHS.map(() => 0);
  for (const r of rows) {
    if (!r.date || Number(r.date.slice(0, 4)) !== year) continue;
    const m = Number(r.date.slice(5, 7));
    if (m >= 1 && m <= 12) out[m - 1] += r.amount;
  }
  return out.map(round2);
}

// Target attainment for an income target: what was reached against what was
// planned. Null % with no target (a % of nothing would mislead). Uncapped, so
// beating the target reads e.g. 125%.
export function attainment(target: number, actual: number): { pct: number | null; diff: number } {
  const t = round2(target);
  const a = round2(actual);
  return { pct: t > 0 ? Math.round((a / t) * 100) : null, diff: round2(a - t) };
}

// Which month the dashboard's "monthly goal" cards show for a chosen year:
// the current month in the current year, January for a future year (a plan
// being previewed), December for a past year (a closed year).
export function goalMonth(year: number, todayYear: number, todayMonth: number): number {
  if (year === todayYear) return todayMonth;
  return year > todayYear ? 1 : 12;
}
