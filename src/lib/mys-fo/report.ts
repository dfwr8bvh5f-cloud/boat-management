import { addLines, buildEvents, emptyBase, finalizeLines, type Basis, type FoEvent, type Model, type RevLine } from "./engine";
import {
  buildCashFlow,
  buildKpis,
  buildOpexView,
  buildPayrollActual,
  buildPnl,
  buildPosition,
  commissionsByMonth,
  commissionsBySupplier,
  payrollActualByPerson,
  profitabilityByYacht,
  revenueByYacht,
  type Pnl,
  type PnlView,
} from "./views";
import { payrollNormalised, recurringRevenue } from "./engine";
import type { Lines } from "./engine";
import type { ScenarioKey } from "./types";
import { normName } from "./util";

export type Controls = {
  year: number;
  basis: Basis;
  pnlView: PnlView;
  granularity: "monthly" | "annual";
  rangeFrom: string;
  rangeTo: string;
  yacht: string; // "" = all
  revCat: string; // "" = all, else a RevLine
  expCat: string; // "" = all, else an OpexKey
  scenario: ScenarioKey;
};

export type ReportData = ReturnType<typeof buildReportData>;

export function buildReportData(model: Model, c: Controls) {
  const currentYear = Number(model.currentMonth.slice(0, 4));
  const histYear = Math.min(c.year, currentYear);
  const events = buildEvents(model, c.basis);
  const pnl = buildPnl(model, c.year, c.basis, c.pnlView, c.scenario);
  const inRange = (m: string) => m >= c.rangeFrom && m <= c.rangeTo;
  const rangeColumns = pnl.columns.filter((col) => inRange(col.month));
  const counted = rangeColumns.filter((col) => (pnl.forecast || pnl.view === "normalised" ? col.status !== "nodata" : col.status === "actual" || col.status === "incomplete"));
  const rangeTotal: Lines = counted.reduce((acc, col) => addLines(acc, col.lines), finalizeLines(emptyBase()));

  const yearsShown = [...new Set([2025, 2026, 2027, Number(model.firstDataMonth?.slice(0, 4) ?? 2026), currentYear])].sort();
  const pnlByYear = yearsShown.map((y) => buildPnl(model, y, c.basis, c.pnlView, c.scenario));

  const forecast: Record<ScenarioKey, Pnl> = {
    conservative: buildPnl(model, 2027, "accrual", "normalised", "conservative"),
    base: buildPnl(model, 2027, "accrual", "normalised", "base"),
    growth: buildPnl(model, 2027, "accrual", "normalised", "growth"),
  };

  const allYachtRows = revenueByYacht(model, events, histYear);
  const yachtMatch = (name: string | null) => !c.yacht || normName(name) === normName(c.yacht);
  const projects = model.projects.filter((p) => yachtMatch(p.yacht));
  const histProjects = projects.filter((p) => !p.date || p.date.startsWith(`${histYear}-`));

  return {
    controls: c,
    today: model.today,
    histYear,
    currentYear,
    events,
    pnl,
    rangeColumns,
    rangeTotal,
    countedMonths: counted.length,
    pnlByYear,
    forecast,
    kpis: buildKpis(model),
    position: buildPosition(model),
    recurring: recurringRevenue(model.settings),
    payroll: payrollNormalised(model.settings),
    payrollByPayment: buildPayrollActual(model, histYear, "cash"),
    payrollByEmployment: buildPayrollActual(model, histYear, "accrual"),
    payrollByPerson: payrollActualByPerson(model, histYear),
    opex: buildOpexView(model, histYear),
    cashflow: buildCashFlow(model, histYear),
    yachtRows: allYachtRows.filter((r) => yachtMatch(r.yacht)),
    projects,
    histProjects,
    yachtProfit: profitabilityByYacht(histProjects),
    commMonthly: commissionsByMonth(model, histYear),
    commSupplier: commissionsBySupplier(model),
    yachtOptions: [...new Set([...model.settings.yachts.map((y) => y.yacht), ...model.projects.map((p) => p.yacht)])].sort((a, b) => a.localeCompare(b)),
  };
}

export type { FoEvent, RevLine };
