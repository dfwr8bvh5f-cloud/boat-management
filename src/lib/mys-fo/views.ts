import { round2 } from "@/lib/money";
import {
  addLines,
  buildEvents,
  emptyBase,
  finalizeLines,
  marginPct,
  monthlyBase,
  monthStatus,
  normalisedMonth,
  NO_SCENARIO,
  payrollNormalised,
  recurringRevenue,
  referenceAverages,
  effectiveEfkaRate,
  type Basis,
  type FoEvent,
  type Lines,
  type Model,
  type MonthStatus,
  type RefAverages,
  type ScenarioPlan,
} from "./engine";
import { profitabilityByYacht } from "./projects";
import type { ScenarioKey, OpexKey } from "./types";
import { OPEX_KEYS, OPEX_NATURE } from "./types";
import { addMonths, endOfMonth, normName, sum, ym, yearMonths } from "./util";

// =====================================================================
// Profit & loss
// =====================================================================

export type PnlView = "actual" | "normalised";

export type PnlColumn = {
  month: string;
  status: MonthStatus;
  // true when every figure in the column is a model estimate
  estimate: boolean;
  lines: Lines;
};

export type Pnl = {
  year: number;
  basis: Basis;
  view: PnlView;
  forecast: boolean;
  columns: PnlColumn[];
  total: Lines;
  average: Lines;
  // months counted in total/average
  countedMonths: number;
  partial: boolean;
  notes: string[];
};

function sumColumns(cols: PnlColumn[]): Lines {
  return cols.reduce((acc, c) => addLines(acc, c.lines), finalizeLines(emptyBase()));
}

function scaled(l: Lines, n: number): Lines {
  const base = emptyBase();
  for (const k of Object.keys(base) as (keyof typeof base)[]) base[k] = n > 0 ? round2(l[k] / n) : 0;
  return finalizeLines(base);
}

export function scenarioPlan(model: Model, key: ScenarioKey): ScenarioPlan {
  return { ...NO_SCENARIO, ...model.settings.scenarios[key] };
}

export function buildPnl(
  model: Model,
  year: number,
  basis: Basis,
  view: PnlView,
  scenario: ScenarioKey = "base"
): Pnl {
  const months = yearMonths(year);
  const currentYear = Number(model.currentMonth.slice(0, 4));
  const forecast = year > currentYear;
  const events = buildEvents(model, basis);
  const accrualEvents = basis === "accrual" ? events : buildEvents(model, "accrual");
  const actualByMonth = monthlyBase(events, months);
  const ref = referenceAverages(model, accrualEvents);
  const notes: string[] = [];

  const columns: PnlColumn[] = months.map((month) => {
    const status = forecast ? "future" : monthStatus(model, month);
    const actualBase = actualByMonth.get(month) ?? emptyBase();
    if (view === "actual" && !forecast) {
      return { month, status, estimate: false, lines: status === "nodata" || status === "future" ? finalizeLines(emptyBase()) : finalizeLines(actualBase) };
    }
    // normalised / forecast
    if (!forecast && status === "nodata") return { month, status, estimate: false, lines: finalizeLines(emptyBase()) };
    const plan = forecast ? scenarioPlan(model, scenario) : NO_SCENARIO;
    const useActual = !forecast && status === "actual";
    const { lines } = normalisedMonth(model, ref, plan, month, useActual ? actualBase : null);
    return { month, status, estimate: !useActual, lines };
  });

  const counted = columns.filter((c) => (forecast || view === "normalised" ? c.status !== "nodata" : c.status === "actual" || c.status === "incomplete"));
  const countedForAverage = view === "actual" && !forecast ? columns.filter((c) => c.status === "actual") : counted;
  const total = sumColumns(counted);
  const average = scaled(sumColumns(countedForAverage), countedForAverage.length);
  const partial = !forecast && columns.some((c) => c.status === "nodata" || c.status === "incomplete" || c.status === "future");
  if (partial && view === "actual") notes.push("partial_year");
  if (view === "normalised" || forecast) {
    if (ref.count === 0) notes.push("no_reference");
    notes.push("normalised_basis");
  }
  return { year, basis, view, forecast, columns, total, average, countedMonths: counted.length, partial, notes };
}

// =====================================================================
// Executive KPIs
// =====================================================================

export type KpiTag = "actual" | "estimate" | "projection";

export type Kpis = {
  managed: number;
  guarded: number;
  technicalClients: number;
  technicalClientsOnly: number;
  mrr: number;
  arr: number;
  storageMonthly: number;
  avgCommissions: number;
  avgTechnicalGrossProfit: number;
  avgAdditionalRevenue: number;
  payrollMonthly: number;
  payrollMonthlyWithBonus: number;
  efkaMonthly: number;
  avgOpex: number;
  runningCosts: number;
  monthlyProfit: number;
  annualProfit: number;
  marginPct: number | null;
  breakEven: number;
  bank: { amount: number | null; asOf: string | null };
  cash: { amount: number | null; asOf: string | null };
  clientsOutstanding: number;
  commissionsOutstanding: number;
  referenceMonths: string[];
  hasReference: boolean;
};

export function buildKpis(model: Model): Kpis {
  const accrual = buildEvents(model, "accrual");
  const ref = referenceAverages(model, accrual);
  const rec = recurringRevenue(model.settings);
  const pay = payrollNormalised(model.settings);
  // A steady-state month far enough ahead that recurring revenue is active.
  const steady = normalisedMonth(model, ref, NO_SCENARIO, "9999-12", null).lines;
  const techKeys = new Set(model.projects.filter((p) => p.countsInProfit).map((p) => normName(p.yacht)));
  for (const y of model.settings.yachts) if (y.service === "technical") techKeys.add(normName(y.yacht));
  const d = model.data.openDebts;
  const runningCosts = round2(steady.ox_total);
  return {
    managed: rec.managedCount,
    guarded: rec.guardedCount,
    technicalClients: techKeys.size,
    technicalClientsOnly: rec.technicalCount,
    mrr: rec.recurringMonthly,
    arr: rec.recurringAnnual,
    storageMonthly: rec.storageMonthly,
    avgCommissions: ref.base.rev_commissions,
    avgTechnicalGrossProfit: round2(ref.base.rev_technical + ref.base.rev_project - ref.base.dc_technical - ref.base.dc_project),
    avgAdditionalRevenue: round2(ref.base.rev_charter + ref.base.rev_other),
    payrollMonthly: round2(pay.employeesInclBonusMonthly + pay.edenTsafrirMonthly),
    payrollMonthlyWithBonus: round2(pay.employeesInclBonusMonthly + pay.edenTsafrirMonthly),
    efkaMonthly: steady.ox_efka,
    avgOpex: round2(steady.ox_office + steady.ox_vehicle + steady.ox_professional + steady.ox_marketing_travel + steady.ox_other),
    runningCosts,
    monthlyProfit: steady.operating_profit,
    annualProfit: round2(steady.operating_profit * 12),
    marginPct: marginPct(steady.operating_profit, steady.rev_total),
    breakEven: runningCosts,
    bank: model.settings.position.bank,
    cash: model.settings.position.cash,
    clientsOutstanding: round2(d.total - d.commissions),
    commissionsOutstanding: model.commissions.totals.outstandingGross,
    referenceMonths: ref.months,
    hasReference: ref.count > 0,
  };
}

// =====================================================================
// Revenue by yacht
// =====================================================================

export type YachtRevenueRow = {
  yacht: string;
  fees: number;
  storage: number;
  technicalGrossProfit: number;
  other: number;
  total: number;
  sharePct: number | null;
  assumedMonthlyFee: number | null;
  service: string | null;
};

export function revenueByYacht(model: Model, events: FoEvent[], year: number): YachtRevenueRow[] {
  const by = new Map<string, YachtRevenueRow>();
  const get = (name: string) => {
    const key = normName(name);
    const hit = [...by.values()].find((r) => normName(r.yacht) === key);
    if (hit) return hit;
    const assumption = model.settings.yachts.find((y) => normName(y.yacht) === key);
    const row: YachtRevenueRow = { yacht: assumption?.yacht ?? name, fees: 0, storage: 0, technicalGrossProfit: 0, other: 0, total: 0, sharePct: null, assumedMonthlyFee: assumption?.monthlyFee ?? null, service: assumption?.service ?? null };
    by.set(row.yacht, row);
    return row;
  };
  for (const y of model.settings.yachts) get(y.yacht);
  for (const e of events) {
    if (!e.month.startsWith(`${year}-`) || !e.yacht) continue;
    const t = (v: number) => round2(v);
    if (e.line === "rev_management" || e.line === "rev_guarding") get(e.yacht).fees = t(get(e.yacht).fees + e.amount);
    else if (e.line === "rev_storage") get(e.yacht).storage = t(get(e.yacht).storage + e.amount);
    else if (e.line === "rev_technical" || e.line === "rev_project") get(e.yacht).technicalGrossProfit = t(get(e.yacht).technicalGrossProfit + e.amount);
    else if (e.line === "dc_technical" || e.line === "dc_project") get(e.yacht).technicalGrossProfit = t(get(e.yacht).technicalGrossProfit - e.amount);
    else if (e.line === "rev_charter" || e.line === "rev_other") get(e.yacht).other = t(get(e.yacht).other + e.amount);
  }
  const rows = [...by.values()].map((r) => ({ ...r, total: round2(r.fees + r.storage + r.technicalGrossProfit + r.other) }));
  const grand = rows.reduce((s, r) => s + Math.max(0, r.total), 0);
  return rows.map((r) => ({ ...r, sharePct: grand > 0 && r.total > 0 ? round2((r.total / grand) * 100) : null })).sort((a, b) => b.total - a.total);
}

// =====================================================================
// Operating expenses
// =====================================================================

export type OpexRow = {
  key: OpexKey;
  nature: "fixed" | "variable" | "one_off";
  months: Record<string, number>;
  total: number;
  average: number;
  needsReview: number;
};

export type OpexView = {
  rows: OpexRow[];
  total: number;
  average: number;
  fixed: number;
  variable: number;
  oneOff: number;
  // Amounts deliberately kept out of operating expenses.
  excluded: { behalfPayments: number; clientCosts: number; payroll: number; efka: number; corporateTax: number; vat: number; other: number };
  monthsCounted: number;
};

export function buildOpexView(model: Model, year: number): OpexView {
  const months = yearMonths(year);
  const counted = months.filter((m) => monthStatus(model, m) === "actual");
  const rows = new Map<OpexKey, OpexRow>();
  for (const k of OPEX_KEYS) rows.set(k, { key: k, nature: OPEX_NATURE[k], months: {}, total: 0, average: 0, needsReview: 0 });
  const excluded = { behalfPayments: 0, clientCosts: 0, payroll: 0, efka: 0, corporateTax: 0, vat: 0, other: 0 };
  for (const e of model.expenses) {
    const date = e.row.expense_date;
    if (!date || !date.startsWith(`${year}-`)) continue;
    const a = e.row.amount;
    switch (e.kind) {
      case "opex": {
        const row = rows.get(e.opexKey ?? "other_opex")!;
        const m = ym(date);
        row.months[m] = round2((row.months[m] ?? 0) + a);
        row.total = round2(row.total + a);
        if (e.needsReview) row.needsReview += 1;
        break;
      }
      case "client_cost":
        if (e.row.category === "boat_payment") excluded.behalfPayments = round2(excluded.behalfPayments + a);
        else excluded.clientCosts = round2(excluded.clientCosts + a);
        break;
      case "payroll":
        excluded.payroll = round2(excluded.payroll + a);
        break;
      case "efka":
        excluded.efka = round2(excluded.efka + a);
        break;
      case "corporate_tax":
        excluded.corporateTax = round2(excluded.corporateTax + a);
        break;
      case "vat":
        excluded.vat = round2(excluded.vat + a);
        break;
      default:
        excluded.other = round2(excluded.other + a);
    }
  }
  const list = [...rows.values()].map((r) => ({ ...r, average: counted.length ? round2(counted.reduce((s, m) => s + (r.months[m] ?? 0), 0) / counted.length) : 0 }));
  const total = sum(list.map((r) => r.total));
  const byNature = (n: OpexRow["nature"]) => sum(list.filter((r) => r.nature === n).map((r) => r.total));
  return {
    rows: list,
    total,
    average: counted.length ? round2(counted.reduce((s, m) => s + list.reduce((x, r) => x + (r.months[m] ?? 0), 0), 0) / counted.length) : 0,
    fixed: byNature("fixed"),
    variable: byNature("variable"),
    oneOff: byNature("one_off"),
    excluded,
    monthsCounted: counted.length,
  };
}

// =====================================================================
// Payroll views
// =====================================================================

export type PayrollMonth = {
  month: string;
  status: MonthStatus;
  employees: number;
  bonus: number;
  edenTsafrir: number;
  efka: number;
  total: number;
};

export function buildPayrollActual(model: Model, year: number, basis: Basis): PayrollMonth[] {
  const events = buildEvents(model, basis);
  const byMonth = monthlyBase(events, yearMonths(year));
  return yearMonths(year).map((month) => {
    const b = byMonth.get(month)!;
    return {
      month,
      status: monthStatus(model, month),
      employees: b.ox_salaries,
      bonus: b.ox_bonus,
      edenTsafrir: b.ox_et,
      efka: b.ox_efka,
      total: round2(b.ox_salaries + b.ox_bonus + b.ox_et + b.ox_efka),
    };
  });
}

export function payrollActualByPerson(model: Model, year: number) {
  const out = new Map<string, number>();
  for (const e of model.expenses) {
    if (e.kind !== "payroll" || !e.row.expense_date?.startsWith(`${year}-`)) continue;
    const name = e.person === "eden_tsafrir" ? "Eden & Tsafrir" : (e.personName ?? "-");
    out.set(name, round2((out.get(name) ?? 0) + e.row.amount));
  }
  return [...out.entries()].map(([name, amount]) => ({ name, amount }));
}

// =====================================================================
// Cash flow
// =====================================================================

export type CashFlowMonth = {
  month: string;
  status: MonthStatus;
  bankReceipts: number;
  cashReceipts: number;
  unspecifiedReceipts: number;
  bankPayments: number;
  cashPayments: number;
  unspecifiedPayments: number;
  clientFundsReceived: number;
  behalfPayments: number;
  commissionCollections: number;
  operatingReceipts: number;
  net: number;
  openingBank: number | null;
  closingBank: number | null;
  openingCash: number | null;
  closingCash: number | null;
};

type Tx = { date: string; amount: number; method: "bank" | "cash" | "unspecified" };
const methodOf = (pm: string | null): Tx["method"] => (pm === "cash" ? "cash" : pm === "bank_transfer" || pm === "card" ? "bank" : "unspecified");

export function buildCashFlow(model: Model, year: number): { months: CashFlowMonth[]; unspecifiedCount: number } {
  const { data, settings } = model;
  const inc: Tx[] = data.income.map((i) => ({ date: i.income_date, amount: i.amount, method: methodOf(i.payment_method) }));
  const exp: Tx[] = model.expenses.filter((e) => e.kind !== "excluded" || !e.row.is_payment_plan).filter((e) => !e.row.is_payment_plan && e.row.expense_date).map((e) => ({ date: e.row.expense_date as string, amount: e.row.amount, method: methodOf(e.row.payment_method) }));
  // Manager-excluded rows are still real money - only payment-plan headers drop out.
  const signed = [...inc, ...exp.map((x) => ({ ...x, amount: -x.amount }))];

  const balanceAt = (anchor: { amount: number | null; asOf: string | null }, method: "bank" | "cash", date: string): number | null => {
    if (anchor.amount === null || !anchor.asOf) return null;
    let b = anchor.amount;
    for (const t of signed) {
      if (t.method !== method) continue;
      if (t.date > anchor.asOf && t.date <= date) b += t.amount;
      else if (t.date <= anchor.asOf && t.date > date) b -= t.amount;
    }
    return round2(b);
  };

  const months = yearMonths(year).map((month) => {
    const from = `${month}-01`;
    const to = endOfMonth(month);
    const inM = (d: string) => d >= from && d <= to;
    const rec = inc.filter((t) => inM(t.date));
    const pay = exp.filter((t) => inM(t.date));
    const sumBy = (xs: Tx[], m: Tx["method"]) => sum(xs.filter((t) => t.method === m).map((t) => t.amount));
    const parts = model.parts.filter((p) => inM(p.cashDate));
    const clientFundsReceived = sum(parts.filter((p) => p.cls === "client_funds").map((p) => p.gross));
    const commissionCollections = sum(parts.filter((p) => p.cls === "supplier_commission").map((p) => p.gross));
    const behalfPayments = sum(model.expenses.filter((e) => e.kind === "client_cost" && e.row.expense_date && inM(e.row.expense_date)).map((e) => e.row.amount));
    const totalRec = sum(rec.map((t) => t.amount));
    const totalPay = sum(pay.map((t) => t.amount));
    const prev = `${addMonths(month, -1)}-${String(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 0).getDate()).padStart(2, "0")}`;
    return {
      month,
      status: monthStatus(model, month),
      bankReceipts: sumBy(rec, "bank"),
      cashReceipts: sumBy(rec, "cash"),
      unspecifiedReceipts: sumBy(rec, "unspecified"),
      bankPayments: sumBy(pay, "bank"),
      cashPayments: sumBy(pay, "cash"),
      unspecifiedPayments: sumBy(pay, "unspecified"),
      clientFundsReceived,
      behalfPayments,
      commissionCollections,
      operatingReceipts: round2(totalRec - clientFundsReceived - commissionCollections),
      net: round2(totalRec - totalPay),
      openingBank: balanceAt(settings.position.bank, "bank", prev),
      closingBank: balanceAt(settings.position.bank, "bank", to),
      openingCash: balanceAt(settings.position.cash, "cash", prev),
      closingCash: balanceAt(settings.position.cash, "cash", to),
    };
  });
  const unspecifiedCount = [...inc, ...exp].filter((t) => t.method === "unspecified" && t.date.startsWith(`${year}-`)).length;
  return { months, unspecifiedCount };
}

// =====================================================================
// Financial position
// =====================================================================

export function buildPosition(model: Model) {
  const p = model.settings.position;
  const k = buildKpis(model);
  const manualAssets = round2(p.assets.reduce((s, a) => s + a.amount, 0));
  const manualLiabilities = round2(p.liabilities.reduce((s, a) => s + a.amount, 0));
  const known = round2((p.bank.amount ?? 0) + (p.cash.amount ?? 0) + k.clientsOutstanding + k.commissionsOutstanding + manualAssets);
  return {
    bank: p.bank,
    cash: p.cash,
    clientsOutstanding: k.clientsOutstanding,
    commissionsOutstanding: k.commissionsOutstanding,
    manualAssets,
    manualLiabilities,
    reportedFinancialAssets: known,
    incomplete: p.bank.amount === null || p.cash.amount === null,
    net: round2(known - manualLiabilities),
    assets: p.assets,
    liabilities: p.liabilities,
  };
}

// =====================================================================
// Commissions by month / supplier
// =====================================================================

export function commissionsByMonth(model: Model, year: number) {
  const accrual = buildEvents(model, "accrual").filter((e) => e.line === "rev_commissions" && e.month.startsWith(`${year}-`));
  const cash = buildEvents(model, "cash").filter((e) => e.line === "rev_commissions" && e.month.startsWith(`${year}-`));
  return yearMonths(year).map((month) => ({
    month,
    earned: sum(accrual.filter((e) => e.month === month).map((e) => e.amount)),
    collected: sum(cash.filter((e) => e.month === month).map((e) => e.amount)),
  }));
}

export function commissionsBySupplier(model: Model) {
  const by = new Map<string, { supplier: string; records: number; invoiceAmount: number; net: number; vat: number; gross: number; collectedGross: number; outstandingGross: number }>();
  for (const l of model.commissions.lines) {
    if (l.status === "draft") continue;
    const r = by.get(l.supplier) ?? { supplier: l.supplier, records: 0, invoiceAmount: 0, net: 0, vat: 0, gross: 0, collectedGross: 0, outstandingGross: 0 };
    r.records += 1;
    r.invoiceAmount = round2(r.invoiceAmount + l.invoiceAmount);
    r.net = round2(r.net + l.net);
    r.vat = round2(r.vat + l.vat);
    r.gross = round2(r.gross + l.gross);
    r.collectedGross = round2(r.collectedGross + l.collectedGross);
    r.outstandingGross = round2(r.outstandingGross + l.outstandingGross);
    by.set(l.supplier, r);
  }
  return [...by.values()].sort((a, b) => b.net - a.net);
}

export { profitabilityByYacht, effectiveEfkaRate };
export type { RefAverages };
