import { round2 } from "@/lib/money";
import {
  buildClassifyContext,
  classifyExpenses,
  classifyIncome,
  type ClassifiedExpense,
  type IncomePart,
} from "./classify";
import { buildCommissions, type CommissionSet } from "./commissions";
import { buildProjects, type Project } from "./projects";
import type { FoData, FoSettings, Flag, OpexKey } from "./types";
import { OPEX_GROUP } from "./types";
import { addMonths, buildNameIndex, endOfMonth, monthsBetween, normName, sum, ym, yearMonths } from "./util";

// =====================================================================
// Line keys
// =====================================================================

export const REV_LINES = ["rev_management", "rev_guarding", "rev_commissions", "rev_technical", "rev_project", "rev_charter", "rev_storage", "rev_other"] as const;
export const DC_LINES = ["dc_technical", "dc_project", "dc_other"] as const;
export const OX_LINES = ["ox_salaries", "ox_bonus", "ox_et", "ox_efka", "ox_office", "ox_vehicle", "ox_professional", "ox_marketing_travel", "ox_other"] as const;
export type RevLine = (typeof REV_LINES)[number];
export type DcLine = (typeof DC_LINES)[number];
export type OxLine = (typeof OX_LINES)[number];
export type BaseLine = RevLine | DcLine | OxLine | "tax_corporate";
export const BASE_LINES: BaseLine[] = [...REV_LINES, ...DC_LINES, ...OX_LINES, "tax_corporate"];

export type Lines = Record<BaseLine, number> & {
  rev_total: number;
  dc_total: number;
  gp_technical: number;
  gp_total: number;
  ox_total: number;
  operating_profit: number;
  profit_after_tax: number;
};

export function emptyBase(): Record<BaseLine, number> {
  return Object.fromEntries(BASE_LINES.map((k) => [k, 0])) as Record<BaseLine, number>;
}

export function finalizeLines(base: Record<BaseLine, number>): Lines {
  const rev_total = sum(REV_LINES.map((k) => base[k]));
  const dc_total = sum(DC_LINES.map((k) => base[k]));
  const ox_total = sum(OX_LINES.map((k) => base[k]));
  const gp_total = round2(rev_total - dc_total);
  const operating_profit = round2(gp_total - ox_total);
  return {
    ...base,
    rev_total,
    dc_total,
    gp_technical: round2(base.rev_technical + base.rev_project - base.dc_technical - base.dc_project),
    gp_total,
    ox_total,
    operating_profit,
    profit_after_tax: round2(operating_profit - base.tax_corporate),
  };
}

export const addLines = (a: Lines, b: Lines): Lines => {
  const base = emptyBase();
  for (const k of BASE_LINES) base[k] = round2(a[k] + b[k]);
  return finalizeLines(base);
};

export const marginPct = (profit: number, revenue: number): number | null => (revenue > 0 ? round2((profit / revenue) * 100) : null);

// =====================================================================
// Events
// =====================================================================

export type Basis = "accrual" | "cash";

export type FoEvent = {
  month: string;
  line: BaseLine;
  amount: number;
  yacht: string | null;
  // opex category / person / supplier detail
  sub?: string;
  ref?: string;
  label?: string;
  date?: string | null;
};

export type AdvanceResult = {
  id: string;
  yacht: string;
  receivedAmount: number;
  schedule: { month: string; amount: number }[];
  absorbedPartIds: string[];
  matchedGross: number;
  agreedTotal: number;
  shortfall: number;
};

export type Model = {
  today: string;
  currentMonth: string;
  lastCompleteMonth: string;
  firstDataMonth: string | null;
  firstDataDate: string | null;
  parts: IncomePart[];
  expenses: ClassifiedExpense[];
  commissions: CommissionSet;
  projects: Project[];
  advances: AdvanceResult[];
  flags: Flag[];
  yachtNames: string[];
  data: FoData;
  settings: FoSettings;
};

export function buildModel(data: FoData, settings: FoSettings): Model {
  const ctx = buildClassifyContext(data, settings);
  const parts = classifyIncome(data, settings, ctx);
  const expenses = classifyExpenses(data, settings);
  const commissions = buildCommissions(data.commissions, data.commissionPayments, parts);
  const projects = buildProjects(data, expenses, parts, ctx);
  const advances = buildAdvances(settings, parts);

  const dates: string[] = [
    ...data.income.map((i) => i.income_date),
    ...data.expenses.filter((e) => !e.is_payment_plan && e.expense_date).map((e) => e.expense_date as string),
    ...data.commissions.map((c) => c.invoice_date).filter((d): d is string => !!d),
  ].filter(Boolean);
  const firstDataDate = dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null;
  const currentMonth = ym(data.today);

  const model: Model = {
    today: data.today,
    currentMonth,
    lastCompleteMonth: addMonths(currentMonth, -1),
    firstDataMonth: firstDataDate ? ym(firstDataDate) : null,
    firstDataDate,
    parts,
    expenses,
    commissions,
    projects,
    advances,
    flags: [],
    yachtNames: [...new Set([...settings.yachts.map((y) => y.yacht), ...data.boats.map((b) => b.name)])],
    data,
    settings,
  };
  model.flags = buildFlags(model);
  return model;
}

export type MonthStatus = "actual" | "incomplete" | "future" | "nodata";

export function monthStatus(model: Model, month: string): MonthStatus {
  if (month > model.currentMonth) return "future";
  if (month === model.currentMonth) return "incomplete";
  if (!model.firstDataMonth || month < model.firstDataMonth) return "nodata";
  // Records start part-way through the first month - it cannot be a full month.
  if (month === model.firstDataMonth && model.firstDataDate && Number(model.firstDataDate.slice(8, 10)) > 10) return "incomplete";
  return "actual";
}

function buildAdvances(settings: FoSettings, parts: IncomePart[]): AdvanceResult[] {
  return settings.advances.map((a) => {
    const key = normName(a.yacht);
    const months = Math.max(1, Math.round(a.months));
    const per = round2(a.receivedAmount / months);
    const schedule = Array.from({ length: months }, (_, i) => ({
      month: addMonths(a.startMonth, i),
      amount: i === months - 1 ? round2(a.receivedAmount - per * (months - 1)) : per,
    }));
    const windowFrom = `${addMonths(a.startMonth, -6)}-01`;
    const windowTo = endOfMonth(schedule[schedule.length - 1].month);
    const candidates = parts.filter(
      (p) =>
        (p.cls === "management" || p.cls === "guarding") &&
        normName(p.yacht) === key &&
        p.cashDate >= windowFrom &&
        p.cashDate <= windowTo
    );
    const whole = candidates.find((p) => Math.abs(p.gross - a.receivedAmount) <= 0.01);
    let absorbed: IncomePart[];
    if (whole) absorbed = [whole];
    else {
      absorbed = candidates.filter((p) => Math.abs(p.gross - per) <= 0.01).slice(0, months);
    }
    const matchedGross = round2(absorbed.reduce((s, p) => s + p.gross, 0));
    const agreedTotal = round2(a.agreedMonthlyFee * months);
    return {
      id: a.id,
      yacht: a.yacht,
      receivedAmount: a.receivedAmount,
      schedule,
      absorbedPartIds: absorbed.map((p) => p.id),
      matchedGross,
      agreedTotal,
      shortfall: round2(agreedTotal - a.receivedAmount),
    };
  });
}

const PART_LINE: Partial<Record<IncomePart["cls"], BaseLine>> = {
  management: "rev_management",
  guarding: "rev_guarding",
  storage: "rev_storage",
  charter_commission: "rev_charter",
  other_revenue: "rev_other",
};

export function opexLine(key: OpexKey): BaseLine {
  const g = OPEX_GROUP[key];
  return g === "office" ? "ox_office" : g === "vehicle" ? "ox_vehicle" : g === "professional" ? "ox_professional" : g === "marketing_travel" ? "ox_marketing_travel" : "ox_other";
}

export function buildEvents(model: Model, basis: Basis): FoEvent[] {
  const events: FoEvent[] = [];
  const accrual = basis === "accrual";
  const absorbed = new Set(model.advances.flatMap((a) => a.absorbedPartIds));

  for (const p of model.parts) {
    let line = PART_LINE[p.cls];
    if (p.cls === "technical_service" && !p.serviceWithoutCost) line = "rev_technical";
    if (!line) continue;
    if (accrual && absorbed.has(p.id)) continue;
    events.push({ month: accrual ? p.accrualMonth : ym(p.cashDate), line, amount: p.net, yacht: p.yacht, ref: p.incomeId, label: p.description, date: p.cashDate });
  }

  if (accrual) {
    for (const a of model.advances) {
      const svc = model.settings.yachts.find((y) => normName(y.yacht) === normName(a.yacht))?.service;
      for (const s of a.schedule) {
        events.push({ month: s.month, line: svc === "guarding" ? "rev_guarding" : "rev_management", amount: s.amount, yacht: a.yacht, label: `Advance allocation - ${a.yacht}`, sub: "advance" });
      }
    }
  }

  for (const c of model.commissions.lines) {
    if (accrual) {
      if (c.earnedMonth && c.net !== 0) events.push({ month: c.earnedMonth, line: "rev_commissions", amount: c.net, yacht: null, sub: c.supplier, ref: c.id, label: c.supplier });
    } else {
      for (const col of c.collections) events.push({ month: ym(col.date), line: "rev_commissions", amount: col.netAmount, yacht: null, sub: c.supplier, ref: c.id, label: c.supplier, date: col.date });
    }
  }

  for (const pr of model.projects) {
    if (!pr.countsInProfit) continue;
    const revLine: BaseLine = pr.kind === "project" ? "rev_project" : "rev_technical";
    const dcLine: BaseLine = pr.kind === "project" ? "dc_project" : "dc_technical";
    if (accrual) {
      if (!pr.date) continue;
      events.push({ month: ym(pr.date), line: revLine, amount: pr.price, yacht: pr.yacht, ref: pr.id, label: pr.description, date: pr.date });
      events.push({ month: ym(pr.date), line: dcLine, amount: pr.cost, yacht: pr.yacht, ref: pr.id, label: pr.description, date: pr.date });
    } else {
      let remaining = pr.price;
      for (const r of pr.receipts) {
        const amt = Math.min(r.amount, Math.max(0, remaining));
        remaining -= amt;
        if (amt <= 0) continue;
        events.push({ month: ym(r.date), line: revLine, amount: round2(amt), yacht: pr.yacht, ref: pr.id, label: pr.description, date: r.date });
        events.push({ month: ym(r.date), line: dcLine, amount: round2((amt * pr.cost) / pr.price), yacht: pr.yacht, ref: pr.id, label: pr.description, date: r.date });
      }
    }
  }

  for (const e of model.expenses) {
    const date = e.row.expense_date;
    if (!date) continue;
    const base = { yacht: null, ref: e.row.id, label: e.row.description, date, amount: e.row.amount };
    switch (e.kind) {
      case "direct_cost":
        events.push({ ...base, month: ym(date), line: "dc_other" });
        break;
      case "efka":
        events.push({ ...base, month: ym(date), line: "ox_efka" });
        break;
      case "corporate_tax":
        events.push({ ...base, month: ym(date), line: "tax_corporate" });
        break;
      case "payroll": {
        const month = accrual ? (e.employmentMonth ?? ym(date)) : ym(date);
        const line: BaseLine = e.person === "eden_tsafrir" ? "ox_et" : e.isBonus ? "ox_bonus" : "ox_salaries";
        events.push({ ...base, month, line, sub: e.personName ?? undefined });
        break;
      }
      case "opex":
        events.push({ ...base, month: ym(date), line: opexLine(e.opexKey ?? "other_opex"), sub: e.opexKey });
        break;
      default:
        break;
    }
  }
  return events;
}

export function monthlyBase(events: FoEvent[], months: string[]): Map<string, Record<BaseLine, number>> {
  const out = new Map<string, Record<BaseLine, number>>();
  for (const m of months) out.set(m, emptyBase());
  for (const e of events) {
    const row = out.get(e.month);
    if (row) row[e.line] = round2(row[e.line] + e.amount);
  }
  return out;
}

// =====================================================================
// Reference-period averages (variable lines, EFKA, opex categories)
// =====================================================================

export type RefAverages = {
  months: string[];
  count: number;
  base: Record<BaseLine, number>;
  opexByKey: Partial<Record<OpexKey, number>>;
  // Average monthly total remuneration (salaries + bonus + E&T) actually booked.
  remunerationActual: number;
};

export function referenceMonths(model: Model): string[] {
  const { referenceFrom, referenceTo } = model.settings;
  return monthsBetween(referenceFrom, referenceTo).filter((m) => monthStatus(model, m) === "actual");
}

export function referenceAverages(model: Model, accrualEvents: FoEvent[]): RefAverages {
  const months = referenceMonths(model);
  const n = months.length;
  const base = emptyBase();
  const opexByKey: Partial<Record<OpexKey, number>> = {};
  if (n > 0) {
    const set = new Set(months);
    for (const e of accrualEvents) {
      if (!set.has(e.month)) continue;
      base[e.line] += e.amount;
      if (e.sub && e.line.startsWith("ox_") && e.line !== "ox_efka" && !["ox_salaries", "ox_bonus", "ox_et"].includes(e.line)) {
        opexByKey[e.sub as OpexKey] = (opexByKey[e.sub as OpexKey] ?? 0) + e.amount;
      }
    }
    for (const k of BASE_LINES) base[k] = round2(base[k] / n);
    for (const k of Object.keys(opexByKey) as OpexKey[]) opexByKey[k] = round2((opexByKey[k] ?? 0) / n);
  }
  return { months, count: n, base, opexByKey, remunerationActual: round2(base.ox_salaries + base.ox_bonus + base.ox_et) };
}

// =====================================================================
// Payroll assumptions
// =====================================================================

export function payrollNormalised(settings: FoSettings) {
  const p = settings.payroll;
  const base = round2(p.employees.reduce((s, e) => s + e.monthlySalary, 0));
  const bonusMonths = p.christmasMonths + p.easterMonths + p.augustMonths;
  const bonusAnnual = round2(base * bonusMonths);
  const bonusMonthly = round2(bonusAnnual / 12);
  const employerOnBonusMonthly = round2(bonusMonthly * (p.bonusEmployerRatePct / 100));
  return {
    baseMonthly: base,
    baseAnnual: round2(base * 12),
    bonusMonths,
    bonusMonthly,
    bonusAnnual,
    employeesInclBonusMonthly: round2(base + bonusMonthly),
    employeesInclBonusAnnual: round2(base * 12 + bonusAnnual),
    edenTsafrirMonthly: p.edenTsafrirMonthly + p.edenTsafrirMonthlyBonusProvision,
    edenTsafrirAnnual: round2((p.edenTsafrirMonthly + p.edenTsafrirMonthlyBonusProvision) * 12),
    employerOnBonusMonthly,
    perEmployee: p.employees.map((e) => ({
      id: e.id,
      name: e.name,
      monthly: e.monthlySalary,
      annualBase: round2(e.monthlySalary * 12),
      christmas: round2(e.monthlySalary * p.christmasMonths),
      easter: round2(e.monthlySalary * p.easterMonths),
      august: round2(e.monthlySalary * p.augustMonths),
      annualInclBonus: round2(e.monthlySalary * (12 + bonusMonths)),
    })),
  };
}

// =====================================================================
// Recurring revenue assumptions
// =====================================================================

export function recurringRevenue(settings: FoSettings) {
  const managed = settings.yachts.filter((y) => y.service === "management" && (y.monthlyFee ?? 0) > 0);
  const guarded = settings.yachts.filter((y) => y.service === "guarding" && (y.monthlyFee ?? 0) > 0);
  const technical = settings.yachts.filter((y) => y.service === "technical");
  const managementMonthly = round2(managed.reduce((s, y) => s + (y.monthlyFee ?? 0), 0));
  const guardingMonthly = round2(guarded.reduce((s, y) => s + (y.monthlyFee ?? 0), 0));
  const storageMonthly = round2(settings.storage.reduce((s, x) => s + x.monthlyFee, 0));
  return {
    managedCount: managed.length,
    guardedCount: guarded.length,
    technicalCount: technical.length,
    managementMonthly,
    guardingMonthly,
    recurringMonthly: round2(managementMonthly + guardingMonthly),
    recurringAnnual: round2((managementMonthly + guardingMonthly) * 12),
    managementAnnual: round2(managementMonthly * 12),
    guardingAnnual: round2(guardingMonthly * 12),
    storageMonthly,
    storageAnnual: round2(storageMonthly * 12),
  };
}

// =====================================================================
// Normalised / forecast month
// =====================================================================

export type ScenarioPlan = {
  addedManagementClients: number;
  avgManagementFee: number;
  addedGuardingClients: number;
  avgGuardingFee: number;
  extraTechnicalGrossProfitMonthly: number;
  commissionChangePct: number;
  addedEmployees: number;
  addedEmployeeMonthlySalary: number;
  opexChangePct: number;
  managementRemunerationChangePct: number;
};

export const NO_SCENARIO: ScenarioPlan = {
  addedManagementClients: 0,
  avgManagementFee: 0,
  addedGuardingClients: 0,
  avgGuardingFee: 0,
  extraTechnicalGrossProfitMonthly: 0,
  commissionChangePct: 0,
  addedEmployees: 0,
  addedEmployeeMonthlySalary: 0,
  opexChangePct: 0,
  managementRemunerationChangePct: 0,
};

// Effective EFKA rate = average monthly EFKA actually paid / average monthly
// remuneration actually booked in the reference period (null when either is
// unknown). Used only to load EFKA onto *added* payroll in a scenario.
export function effectiveEfkaRate(ref: RefAverages): number | null {
  return ref.remunerationActual > 0 && ref.base.ox_efka > 0 ? ref.base.ox_efka / ref.remunerationActual : null;
}

export function normalisedMonth(
  model: Model,
  ref: RefAverages,
  plan: ScenarioPlan,
  month: string,
  // Actual (accrual) base for this month, used for variable lines when the
  // month is a real completed month; null forces the reference average.
  actual: Record<BaseLine, number> | null
): { lines: Lines; estimatedParts: string[] } {
  const s = model.settings;
  const rec = recurringRevenue(s);
  const pay = payrollNormalised(s);
  const base = emptyBase();
  const est: string[] = [];
  const recurringActive = month >= s.recurringFrom;
  const useActual = actual !== null;
  const pick = (k: BaseLine) => {
    if (useActual) return actual[k];
    est.push(k);
    return ref.base[k];
  };

  base.rev_management = recurringActive ? round2(rec.managementMonthly + plan.addedManagementClients * plan.avgManagementFee) : 0;
  base.rev_guarding = recurringActive ? round2(rec.guardingMonthly + plan.addedGuardingClients * plan.avgGuardingFee) : 0;
  base.rev_storage = recurringActive ? rec.storageMonthly : 0;
  base.rev_commissions = round2(pick("rev_commissions") * (1 + plan.commissionChangePct / 100));
  base.rev_technical = round2(pick("rev_technical") + plan.extraTechnicalGrossProfitMonthly);
  base.rev_project = pick("rev_project");
  base.rev_charter = pick("rev_charter");
  base.rev_other = pick("rev_other");
  base.dc_technical = pick("dc_technical");
  base.dc_project = pick("dc_project");
  base.dc_other = pick("dc_other");

  const addedSalary = plan.addedEmployees * plan.addedEmployeeMonthlySalary;
  const sal = pay.baseMonthly + addedSalary;
  const bonus = round2((sal * pay.bonusMonths) / 12);
  base.ox_salaries = round2(sal);
  base.ox_bonus = bonus;
  base.ox_et = round2(pay.edenTsafrirMonthly * (1 + plan.managementRemunerationChangePct / 100));
  const rate = effectiveEfkaRate(ref);
  const addedLoad = rate !== null ? (addedSalary + (addedSalary * pay.bonusMonths) / 12) * rate : 0;
  base.ox_efka = round2(ref.base.ox_efka + addedLoad + (bonus * s.payroll.bonusEmployerRatePct) / 100);

  const mult = 1 + plan.opexChangePct / 100;
  const grp = (line: BaseLine) => {
    if (useActual && !isForecastMonthBlend(actual, line)) return round2(actual[line] * mult);
    est.push(line);
    return round2(ref.base[line] * mult);
  };
  base.ox_office = grp("ox_office");
  base.ox_vehicle = grp("ox_vehicle");
  base.ox_professional = grp("ox_professional");
  base.ox_marketing_travel = grp("ox_marketing_travel");
  base.ox_other = grp("ox_other");
  return { lines: finalizeLines(base), estimatedParts: est };
}

// Operating lines always come straight from the actual month when one exists.
function isForecastMonthBlend(_actual: Record<BaseLine, number>, _line: BaseLine): boolean {
  return false;
}

// =====================================================================
// Reconciliation flags
// =====================================================================

function buildFlags(model: Model): Flag[] {
  const { data, settings } = model;
  const flags: Flag[] = [];

  flags.push(...model.commissions.flags);

  for (const p of model.parts) {
    if (p.cls === "unclassified") flags.push({ code: "income_unclassified", severity: "warning", message: `Income without client or recognisable category: ${p.description}`, ref: p.incomeId, amount: p.gross, date: p.cashDate });
    if (p.cls === "client_funds" && p.source === "client_unmatched") flags.push({ code: "income_unmatched_client", severity: "warning", message: `Client receipt not matched to a client charge or invoice - not counted as profit: ${p.clientName ?? ""} ${p.description}`, ref: p.incomeId, amount: p.gross, date: p.cashDate });
    if (p.serviceWithoutCost) flags.push({ code: "income_service_missing_cost", severity: "warning", message: `Service invoice line with no supplier cost recorded - excluded from gross profit until confirmed: ${p.description}`, ref: p.incomeId, amount: p.net, date: p.cashDate });
  }

  for (const pr of model.projects) flags.push(...pr.flags);

  for (const e of model.expenses) {
    if (e.needsReview) flags.push({ code: "expense_review", severity: "warning", message: `${e.reviewReason ?? "Needs review"}: ${e.row.description}`, ref: e.row.id, amount: e.row.amount, date: e.row.expense_date });
    if (!e.row.expense_date && e.kind !== "excluded") flags.push({ code: "expense_no_date", severity: "warning", message: `Expense without a date is left out of every month: ${e.row.description}`, ref: e.row.id, amount: e.row.amount });
  }

  // possible duplicates
  const seenExp = new Map<string, string>();
  for (const e of model.expenses) {
    if (e.kind === "excluded" || !e.row.expense_date) continue;
    const k = `${e.row.expense_date}|${round2(e.row.amount)}|${normName(e.row.description)}`;
    const first = seenExp.get(k);
    if (first) flags.push({ code: "expense_duplicate", severity: "warning", message: `Possible duplicate expense: ${e.row.description}`, ref: e.row.id, amount: e.row.amount, date: e.row.expense_date });
    else seenExp.set(k, e.row.id);
  }
  const seenInc = new Map<string, string>();
  for (const i of data.income) {
    const k = `${i.income_date}|${round2(i.amount)}|${normName(i.client_name)}|${normName(i.description)}`;
    const first = seenInc.get(k);
    if (first) flags.push({ code: "income_duplicate", severity: "warning", message: `Possible duplicate income: ${i.description}`, ref: i.id, amount: i.amount, date: i.income_date });
    else seenInc.set(k, i.id);
  }

  // advances
  for (const a of model.advances) {
    if (a.matchedGross === 0) flags.push({ code: "advance_not_found", severity: "warning", message: `${a.yacht}: advance payment of ${a.receivedAmount} was not found in MYS Income - allocated from the assumption only`, amount: a.receivedAmount });
    else if (Math.abs(a.matchedGross - a.receivedAmount) > 0.01) flags.push({ code: "advance_partial_match", severity: "warning", message: `${a.yacht}: MYS Income holds ${a.matchedGross} against an assumed advance of ${a.receivedAmount}`, amount: round2(a.receivedAmount - a.matchedGross) });
    if (Math.abs(a.shortfall) > 0.01) flags.push({ code: "advance_difference", severity: "warning", message: `${a.yacht}: agreed fee implies ${a.agreedTotal} but ${a.receivedAmount} was recorded - difference ${a.shortfall} to reconcile`, amount: a.shortfall });
  }

  // fee income missing in reference months
  const refMonths = referenceMonths(model);
  const advanceCovered = new Set(model.advances.flatMap((a) => a.schedule.map((s) => `${normName(a.yacht)}|${s.month}`)));
  for (const y of settings.yachts) {
    if (y.service === "technical" || !(y.monthlyFee && y.monthlyFee > 0)) continue;
    const key = normName(y.yacht);
    const cls = y.service;
    const missing = refMonths.filter((m) => m >= settings.recurringFrom).filter((m) => {
      if (advanceCovered.has(`${key}|${m}`)) return false;
      return !model.parts.some((p) => p.cls === cls && normName(p.yacht) === key && p.accrualMonth === m);
    });
    if (missing.length > 0 && missing.length < refMonths.length + 1) {
      flags.push({ code: "fee_not_recorded", severity: "info", message: `${y.yacht}: no ${cls} fee recorded in MYS Income for ${missing.join(", ")} (assumed fee EUR ${y.monthlyFee}/month)` });
    }
  }

  const noVat = data.income.filter((i) => !i.mys_invoice_id).length;
  if (noVat > 0) flags.push({ code: "income_vat_unknown", severity: "info", message: `${noVat} income rows carry no VAT information and are treated as net amounts` });
  const expNoVat = data.expenses.filter((e) => !e.is_payment_plan).length;
  if (expNoVat > 0) flags.push({ code: "expense_vat_unknown", severity: "info", message: `MYS Expenses store no VAT split - supplier costs and operating expenses are used as recorded (${expNoVat} rows)` });
  return flags;
}

export function yearsInData(model: Model): number[] {
  const ys = new Set<number>();
  if (model.firstDataMonth) {
    for (let y = Number(model.firstDataMonth.slice(0, 4)); y <= Number(model.currentMonth.slice(0, 4)); y++) ys.add(y);
  }
  return [...ys].sort();
}

export { yearMonths, buildNameIndex };
