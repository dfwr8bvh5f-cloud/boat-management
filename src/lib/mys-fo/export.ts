"use client";

import type { LabelKey } from "./labels";
import type { Model } from "./engine";
import type { ReportData } from "./report";
import { OPEX_KEYS } from "./types";
import type { ReportMode } from "@/components/mys-fo/ctx";

type T = (k: LabelKey, v?: Record<string, string | number>) => string;
type Row = (string | number | null)[];

// Builds the Excel workbook from the same computed report the screen shows -
// no second calculation. The partner export omits transaction-level sheets.
export async function downloadFinancialOverviewXlsx(d: ReportData, model: Model, t: T, mode: ReportMode, filename: string) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Row[]) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [{ wch: 38 }, ...Array.from({ length: 16 }, () => ({ wch: 14 }))];
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  };
  const k = d.kpis;
  const c = d.controls;
  const basis = t(c.basis === "accrual" ? "basis_accrual" : "basis_cash");

  add(t("sec_summary"), [
    [t("report_title")],
    [t("report_date"), model.today],
    [t("report_mode"), mode === "internal" ? t("mode_internal") : t("mode_partner")],
    [t("reporting_basis"), basis],
    [],
    [t("item"), t("amount"), t("type")],
    [t("kpi_managed"), k.managed, t("tag_estimate")],
    [t("kpi_guarded"), k.guarded, t("tag_estimate")],
    [t("kpi_technical"), k.technicalClients, t("tag_actual")],
    [t("kpi_mrr"), k.mrr, t("tag_estimate")],
    [t("kpi_arr"), k.arr, t("tag_projection")],
    [t("kpi_avg_commissions"), k.avgCommissions, t("tag_actual")],
    [t("kpi_avg_tech_gp"), k.avgTechnicalGrossProfit, t("tag_actual")],
    [t("kpi_avg_additional"), k.avgAdditionalRevenue, t("tag_actual")],
    [t("kpi_payroll"), k.payrollMonthly, t("tag_estimate")],
    [t("kpi_avg_opex"), k.avgOpex, t("tag_actual")],
    [t("kpi_running_costs"), k.runningCosts, t("tag_estimate")],
    [t("kpi_monthly_profit"), k.monthlyProfit, t("tag_estimate")],
    [t("kpi_annual_profit"), k.annualProfit, t("tag_projection")],
    [t("kpi_margin"), k.marginPct, t("tag_estimate")],
    [t("kpi_break_even"), k.breakEven, t("tag_estimate")],
    [t("kpi_bank"), k.bank.amount ?? t("not_provided"), k.bank.asOf ?? ""],
    [t("kpi_cash"), k.cash.amount ?? t("not_provided"), k.cash.asOf ?? ""],
    [t("kpi_clients_outstanding"), k.clientsOutstanding, t("tag_actual")],
    [t("kpi_commissions_outstanding"), k.commissionsOutstanding, t("tag_actual")],
  ]);

  const pnlRows: Row[] = [[t("description"), ...d.rangeColumns.map((col) => col.month), t("total")]];
  const lineKeys = ["rev_management", "rev_guarding", "rev_commissions", "rev_technical", "rev_project", "rev_charter", "rev_storage", "rev_other", "rev_total", "dc_technical", "dc_project", "dc_other", "dc_total", "gp_technical", "gp_total", "ox_salaries", "ox_bonus", "ox_et", "ox_efka", "ox_office", "ox_vehicle", "ox_professional", "ox_marketing_travel", "ox_other", "ox_total", "operating_profit", "tax_corporate", "profit_after_tax"] as const;
  for (const key of lineKeys) {
    const label = key.startsWith("rev_total") ? t("pl_total_revenue") : key === "dc_total" ? t("pl_total_direct") : key === "gp_total" ? t("pl_gross_profit") : key === "gp_technical" ? t("pl_gp_technical") : key === "ox_total" ? t("pl_total_opex") : key === "operating_profit" ? t("pl_operating_profit") : key === "profit_after_tax" ? t("pl_profit_after_tax") : t(`line_${key}` as LabelKey);
    pnlRows.push([label, ...d.rangeColumns.map((col) => (col.status === "nodata" ? null : col.lines[key])), d.rangeTotal[key]]);
  }
  pnlRows.push([], [`${c.year} - ${basis} - ${c.pnlView}`]);
  add(t("sec_pnl"), pnlRows);

  add(t("sec_position"), [
    [t("item"), t("amount"), t("last_updated")],
    [t("kpi_bank"), d.position.bank.amount ?? t("not_provided"), d.position.bank.asOf ?? ""],
    [t("kpi_cash"), d.position.cash.amount ?? t("not_provided"), d.position.cash.asOf ?? ""],
    [t("kpi_clients_outstanding"), d.position.clientsOutstanding, model.today],
    [t("kpi_commissions_outstanding"), d.position.commissionsOutstanding, model.today],
    ...d.position.assets.map((a): Row => [a.label, a.amount, ""]),
    [t("reported_assets"), d.position.reportedFinancialAssets, ""],
    ...d.position.liabilities.map((a): Row => [`${t("liabilities")}: ${a.label}`, a.amount, ""]),
  ]);

  add(t("sec_recurring"), [
    [t("yacht"), t("service"), t("monthly_fee"), t("annual_revenue")],
    ...model.settings.yachts.map((y): Row => [y.yacht, y.service, y.monthlyFee, y.monthlyFee === null ? null : y.monthlyFee * 12]),
    [],
    [t("storage_revenue")],
    ...model.settings.storage.map((s): Row => [s.yacht, "storage", s.monthlyFee, s.monthlyFee * 12]),
    [],
    [t("advance_payments"), t("received"), t("service_from"), t("months"), t("agreed_total"), t("difference")],
    ...model.advances.map((a): Row => [a.yacht, a.receivedAmount, model.settings.advances.find((x) => x.id === a.id)?.startMonth ?? "", a.schedule.length, a.agreedTotal, a.shortfall]),
  ]);

  add(t("sec_by_yacht"), [
    [t("yacht"), t("fees"), t("line_rev_storage"), t("tech_gp"), t("other_word"), t("total"), t("share")],
    ...d.yachtRows.map((r): Row => [r.yacht, r.fees, r.storage, r.technicalGrossProfit, r.other, r.total, r.sharePct]),
  ]);

  const ct = model.commissions.totals;
  add(t("sec_commissions"), [
    [t("comm_by_supplier")],
    [t("supplier"), t("records"), t("invoice_amount"), t("comm_net"), t("vat"), t("comm_gross"), t("outstanding")],
    ...d.commSupplier.map((s): Row => [s.supplier, s.records, s.invoiceAmount, s.net, s.vat, s.gross, s.outstandingGross]),
    [],
    [t("comm_earned"), ct.earnedNet],
    [t("comm_collected"), ct.collectedNet],
    [t("comm_outstanding"), ct.outstandingNet],
    [t("comm_rate"), ct.collectionRatePct],
    [t("comm_avg_pct"), ct.weightedPercent],
    [],
    [t("month"), t("comm_earned_short"), t("comm_collected_short")],
    ...d.commMonthly.map((m): Row => [m.month, m.earned, m.collected]),
    ...(mode === "internal"
      ? ([
          [],
          [t("supplier"), t("invoice_date"), t("invoice_amount"), "%", t("comm_net"), t("vat"), t("comm_gross"), t("status"), t("collected_on"), t("notes")],
          ...model.commissions.lines.map((l): Row => [l.supplier, l.invoiceDate ?? "", l.invoiceAmount, l.percent, l.net, l.vat, l.gross, l.status, l.firstCollectionDate ?? "", l.notes ?? ""]),
        ] as Row[])
      : []),
  ]);

  add(t("sec_technical"), [
    [t("yacht"), t("projects_count"), t("client_price_ex_vat"), t("gross_profit"), t("gross_margin"), t("outstanding")],
    ...d.yachtProfit.map((y): Row => [y.yacht, y.projects, y.price, y.grossProfit, y.marginPct, y.outstanding]),
    ...(mode === "internal"
      ? ([
          [],
          [t("date"), t("yacht"), t("service_description"), t("supplier"), t("supplier_cost_ex_vat"), t("client_price_ex_vat"), t("amount_received"), t("outstanding"), t("gross_profit"), t("gross_margin"), t("markup"), t("payment_status")],
          ...d.histProjects.map((p): Row => [p.date ?? "", p.yacht, p.description, p.supplier ?? p.supplierRef ?? "", p.cost, p.price, p.received, p.outstanding, p.grossProfit, p.marginPct, p.markupPct, p.status]),
        ] as Row[])
      : []),
  ]);

  const pay = d.payroll;
  add(t("sec_payroll"), [
    [t("description"), t("monthly"), t("annual")],
    [t("employee_base"), pay.baseMonthly, pay.baseAnnual],
    [t("employee_bonus_provision"), pay.bonusMonthly, pay.bonusAnnual],
    [t("employees_incl_bonus"), pay.employeesInclBonusMonthly, pay.employeesInclBonusAnnual],
    [t("eden_tsafrir"), pay.edenTsafrirMonthly, pay.edenTsafrirAnnual],
    [t("efka"), d.kpis.efkaMonthly, Math.round(d.kpis.efkaMonthly * 12 * 100) / 100],
    ...(mode === "internal"
      ? ([
          [],
          [t("employee"), t("monthly_salary"), t("annual_base"), t("christmas"), t("easter"), t("august"), t("annual_incl_bonus")],
          ...pay.perEmployee.map((e): Row => [e.name, e.monthly, e.annualBase, e.christmas, e.easter, e.august, e.annualInclBonus]),
          [],
          [t("payroll_actual_by_payment")],
          [t("month"), t("employee_base"), t("employee_bonus_paid"), t("eden_tsafrir"), t("efka"), t("total")],
          ...d.payrollByPayment.map((m): Row => [m.month, m.employees, m.bonus, m.edenTsafrir, m.efka, m.total]),
        ] as Row[])
      : []),
  ]);

  add(t("sec_opex"), [
    [t("category"), t("nature"), ...monthsOf(d.histYear, d), t("average"), t("annual")],
    ...OPEX_KEYS.map((key): Row => {
      const r = d.opex.rows.find((x) => x.key === key)!;
      return [t(`opex_${key}` as LabelKey), t(`nature_${r.nature}` as LabelKey), ...monthsOf(d.histYear, d).map((m) => r.months[m] ?? 0), r.average, r.total];
    }),
    [t("total_opex"), "", ...monthsOf(d.histYear, d).map((m) => d.opex.rows.reduce((s, r) => s + (r.months[m] ?? 0), 0)), d.opex.average, d.opex.total],
  ]);

  if (mode === "internal") {
    add(t("sec_cashflow"), [
      [t("month"), t("cf_bank_receipts"), t("cf_cash_receipts"), t("cf_unspecified_receipts"), t("cf_bank_payments"), t("cf_cash_payments"), t("cf_unspecified_payments"), t("cf_client_funds"), t("cf_behalf"), t("cf_commission_collections"), t("cf_net"), t("cf_closing_bank"), t("cf_closing_cash")],
      ...d.cashflow.months.map((m): Row => [m.month, m.bankReceipts, m.cashReceipts, m.unspecifiedReceipts, m.bankPayments, m.cashPayments, m.unspecifiedPayments, m.clientFundsReceived, m.behalfPayments, m.commissionCollections, m.net, m.closingBank, m.closingCash]),
    ]);
  }

  const sc = (["conservative", "base", "growth"] as const).map((key) => [key, d.forecast[key]] as const);
  add(t("sec_forecast"), [
    [t("description"), ...sc.map(([key]) => t(`sc_${key}` as LabelKey))],
    [t("pl_total_revenue"), ...sc.map(([, p]) => p.total.rev_total)],
    [t("pl_gross_profit"), ...sc.map(([, p]) => p.total.gp_total)],
    [t("pl_total_opex"), ...sc.map(([, p]) => p.total.ox_total)],
    [t("pl_operating_profit"), ...sc.map(([, p]) => p.total.operating_profit)],
    [t("avg_monthly_profit"), ...sc.map(([, p]) => p.average.operating_profit)],
    [],
    [t("forecast_disclaimer")],
  ]);

  if (mode === "internal") {
    add(t("sec_reconciliation"), [
      [t("severity"), t("issue"), t("date"), t("amount")],
      ...model.flags.map((f): Row => [f.severity, f.message, f.date ?? "", f.amount ?? null]),
    ]);
  }

  XLSX.writeFile(wb, filename);
}

function monthsOf(year: number, _d: ReportData): string[] {
  return Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`);
}
