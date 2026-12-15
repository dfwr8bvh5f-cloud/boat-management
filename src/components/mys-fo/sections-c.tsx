"use client";

import { useState } from "react";
import { formatDateDisplay } from "@/lib/date-format";
import { formatCurrency, round2 } from "@/lib/money";
import { addLines, emptyBase, finalizeLines, marginPct, REV_LINES, OX_LINES, type Lines, type Model } from "@/lib/mys-fo/engine";
import type { ReportData } from "@/lib/mys-fo/report";
import type { Pnl } from "@/lib/mys-fo/views";
import { INCOME_CLASSES, type FoSettings, type IncomeOverrideKey, type ScenarioAssumptions, type ScenarioKey } from "@/lib/mys-fo/types";
import { normName, sum } from "@/lib/mys-fo/util";
import { INPUT_CLASS_INLINE } from "@/lib/ui-classes";
import { BarsChart } from "./charts";
import { useFo } from "./ctx";
import { MonthInput, NumInput } from "./inputs";
import { CARD, Details, EmptyRow, Kpi, MonthHead, Money, Notice, Pct, Section, TableWrap, TD, TD_NUM, TH, monthLabel } from "./ui";
import type { LabelKey } from "@/lib/mys-fo/labels";

type SettingsUpdate = (fn: (s: FoSettings) => FoSettings) => void;
void addLines;
void emptyBase;
void finalizeLines;

type RowDef = { key: keyof Lines | "gm" | "om"; label: LabelKey; kind?: "head" | "sub" | "total" | "margin"; rev?: string };

const ROWS: RowDef[] = [
  { key: "rev_total", label: "pl_revenue", kind: "head" },
  { key: "rev_management", label: "line_rev_management", rev: "rev_management" },
  { key: "rev_guarding", label: "line_rev_guarding", rev: "rev_guarding" },
  { key: "rev_commissions", label: "line_rev_commissions", rev: "rev_commissions" },
  { key: "rev_technical", label: "line_rev_technical", rev: "rev_technical" },
  { key: "rev_project", label: "line_rev_project", rev: "rev_project" },
  { key: "rev_charter", label: "line_rev_charter", rev: "rev_charter" },
  { key: "rev_storage", label: "line_rev_storage", rev: "rev_storage" },
  { key: "rev_other", label: "line_rev_other", rev: "rev_other" },
  { key: "rev_total", label: "pl_total_revenue", kind: "total" },
  { key: "dc_total", label: "pl_direct_costs", kind: "head" },
  { key: "dc_technical", label: "line_dc_technical" },
  { key: "dc_project", label: "line_dc_project" },
  { key: "dc_other", label: "line_dc_other" },
  { key: "dc_total", label: "pl_total_direct", kind: "total" },
  { key: "gp_technical", label: "pl_gp_technical", kind: "sub" },
  { key: "gp_total", label: "pl_gross_profit", kind: "total" },
  { key: "gm", label: "pl_gross_margin", kind: "margin" },
  { key: "ox_total", label: "pl_opex", kind: "head" },
  { key: "ox_salaries", label: "line_ox_salaries" },
  { key: "ox_bonus", label: "line_ox_bonus" },
  { key: "ox_et", label: "line_ox_et" },
  { key: "ox_efka", label: "line_ox_efka" },
  { key: "ox_office", label: "line_ox_office" },
  { key: "ox_vehicle", label: "line_ox_vehicle" },
  { key: "ox_professional", label: "line_ox_professional" },
  { key: "ox_marketing_travel", label: "line_ox_marketing_travel" },
  { key: "ox_other", label: "line_ox_other" },
  { key: "ox_total", label: "pl_total_opex", kind: "total" },
  { key: "operating_profit", label: "pl_operating_profit", kind: "total" },
  { key: "om", label: "pl_operating_margin", kind: "margin" },
  { key: "tax_corporate", label: "line_tax_corporate" },
  { key: "profit_after_tax", label: "pl_profit_after_tax", kind: "total" },
];

function cell(row: RowDef, l: Lines): React.ReactNode {
  if (row.kind === "head") return null;
  if (row.key === "gm") return <Pct v={marginPct(l.gp_total, l.rev_total)} />;
  if (row.key === "om") return <Pct v={marginPct(l.operating_profit, l.rev_total)} />;
  return <Money v={l[row.key as keyof Lines] as number} />;
}

// ---------------------------------------------------------------------
// 9. Monthly profit & loss
// ---------------------------------------------------------------------
export function ProfitAndLoss({ d, model }: { d: ReportData; model: Model }) {
  const { t, mode } = useFo();
  const c = d.controls;
  const pnl = d.pnl;
  const showRow = (r: RowDef) => !r.rev || !c.revCat || c.revCat === r.rev;
  const rows = ROWS.filter(showRow);
  const monthly = c.granularity === "monthly";
  const [detailLine, setDetailLine] = useState<string>("rev_management");
  const avg = d.countedMonths > 0 ? scaleLines(d.rangeTotal, d.countedMonths) : null;
  const detail = d.events.filter((e) => e.line === detailLine && e.month >= c.rangeFrom && e.month <= c.rangeTo && e.month.startsWith(`${c.year}-`));
  const viewLabel = pnl.forecast ? t("pnl_forecast") : pnl.view === "actual" ? t("pnl_actual") : t("pnl_normalised");
  return (
    <Section id="pnl" title={t("sec_pnl")} subtitle={`${c.year} - ${viewLabel} - ${t(c.basis === "accrual" ? "basis_accrual" : "basis_cash")}`}>
      <Notice>{t(pnl.forecast || pnl.view === "normalised" ? "pnl_note_normalised" : "pnl_note_actual")}</Notice>
      {pnl.partial && !pnl.forecast && pnl.view === "actual" && <Notice tone="warning">{t("partial_year_notice", { year: c.year, n: pnl.countedMonths })}</Notice>}
      {c.revCat && <Notice>{t("rev_filter_note")}</Notice>}
      <TableWrap>
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className={`${TH} sticky start-0 bg-white`}>{t("description")}</th>
              {monthly ? (
                <>
                  {d.rangeColumns.map((col) => <MonthHead key={col.month} month={col.month} status={col.status} estimate={col.estimate && col.status === "actual"} />)}
                  <th className={`${TH} text-end`}>{t("monthly_average")}</th>
                  <th className={`${TH} text-end`}>{t("total")}</th>
                </>
              ) : (
                d.pnlByYear.map((p) => (
                  <th key={p.year} className={`${TH} text-end`}>
                    <div>{p.year}</div>
                    <div className="text-3xs font-medium normal-case tracking-normal">{yearTag(p, t)}</div>
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.key}-${i}`} className={r.kind === "total" ? "bg-fleet-highlight font-semibold" : r.kind === "head" ? "bg-fleet-paper" : r.kind === "margin" ? "text-fleet-ink italic" : ""}>
                <td className={`${TD} sticky start-0 ${r.kind === "head" ? "bg-fleet-paper font-semibold text-fleet-navy" : r.kind === "total" ? "bg-fleet-highlight" : "bg-white"} ${!r.kind ? "ps-5" : ""}`}>{t(r.label)}</td>
                {monthly ? (
                  <>
                    {d.rangeColumns.map((col) => <td key={col.month} className={TD_NUM}>{col.status === "nodata" || (col.status === "future" && !pnl.forecast && pnl.view === "actual") ? <span className="text-fleet-ink">-</span> : cell(r, col.lines)}</td>)}
                    <td className={TD_NUM}>{avg ? cell(r, avg) : "-"}</td>
                    <td className={TD_NUM}>{cell(r, d.rangeTotal)}</td>
                  </>
                ) : (
                  d.pnlByYear.map((p) => <td key={p.year} className={TD_NUM}>{cell(r, p.total)}</td>)
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("pnl_tax_note")}</Notice>
      {mode === "internal" && (
        <Details summary={t("transaction_details")}>
          <div className="mb-2 flex items-center gap-2 print:hidden">
            <select value={detailLine} onChange={(e) => setDetailLine(e.target.value)} className={INPUT_CLASS_INLINE}>
              {[...REV_LINES, "dc_technical", "dc_project", "dc_other", ...OX_LINES, "tax_corporate"].map((k) => <option key={k} value={k}>{t(`line_${k}` as LabelKey)}</option>)}
            </select>
            <span className="text-xs text-fleet-ink">{detail.length} {t("transactions")} - <Money v={sum(detail.map((e) => e.amount))} /></span>
          </div>
          <table className="w-full">
            <thead><tr><th className={TH}>{t("month")}</th><th className={TH}>{t("date")}</th><th className={TH}>{t("description")}</th><th className={TH}>{t("yacht")}</th><th className={`${TH} text-end`}>{t("amount")}</th></tr></thead>
            <tbody>
              {detail.slice(0, 400).map((e, i) => (
                <tr key={`${e.ref}-${i}`}>
                  <td className={TD}>{e.month}</td>
                  <td className={TD}>{e.date ? formatDateDisplay(e.date) : "-"}</td>
                  <td className={`${TD} max-w-80 truncate`}>{e.label ?? e.sub ?? "-"}</td>
                  <td className={TD}>{e.yacht ?? "-"}</td>
                  <td className={TD_NUM}><Money v={e.amount} /></td>
                </tr>
              ))}
              {detail.length === 0 && <EmptyRow cols={5}>{t("no_data")}</EmptyRow>}
            </tbody>
          </table>
        </Details>
      )}
      {void model}
    </Section>
  );
}

function yearTag(p: Pnl, t: (k: LabelKey) => string) {
  if (p.forecast) return t("tag_projection");
  if (p.partial) return t("partial_year");
  return t("full_year");
}

function scaleLines(l: Lines, n: number): Lines {
  const base = emptyBase();
  for (const k of Object.keys(base) as (keyof typeof base)[]) base[k] = round2(l[k] / n);
  return finalizeLines(base);
}

// ---------------------------------------------------------------------
// 13. Historical data availability + manual summaries
// ---------------------------------------------------------------------
export function HistoricalData({ d, model, settings, update }: { d: ReportData; model: Model; settings: FoSettings; update: SettingsUpdate }) {
  const { t, mode } = useFo();
  const first = model.firstDataDate;
  const years = [2025, 2026];
  const set = (year: number, patch: Partial<FoSettings["historical"][string]>) =>
    update((s) => ({ ...s, historical: { ...s.historical, [year]: { ...({ revenue: null, directCosts: null, payroll: null, operatingExpenses: null, notes: "" } as FoSettings["historical"][string]), ...s.historical[year], ...patch } } }));
  return (
    <Section id="historical" title={t("sec_historical")} subtitle={t("historical_subtitle")}>
      <Notice tone={first && first > "2025-01-01" ? "warning" : "info"}>
        {first ? t("data_available_from", { date: formatDateDisplay(first) }) : t("no_records")}
      </Notice>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("year_word")}</th>
              <th className={TH}>{t("data_status")}</th>
              <th className={`${TH} text-end`}>{t("revenue")}</th>
              <th className={`${TH} text-end`}>{t("pl_total_direct")}</th>
              <th className={`${TH} text-end`}>{t("pl_opex")}</th>
              <th className={`${TH} text-end`}>{t("pl_operating_profit")}</th>
            </tr>
          </thead>
          <tbody>
            {d.pnlByYear.filter((p) => !p.forecast).map((p) => {
              const full = !p.partial && p.columns.every((c) => c.status === "actual");
              return (
                <tr key={p.year}>
                  <td className={`${TD} font-semibold`}>{p.year}</td>
                  <td className={TD}>{full ? t("full_year") : <span className="text-fleet-amber-text">{t("partial_year")} ({p.columns.filter((c) => c.status === "actual").length}/12 {t("complete_months")})</span>}</td>
                  <td className={TD_NUM}>{full || p.countedMonths ? <Money v={p.total.rev_total} /> : "-"}</td>
                  <td className={TD_NUM}>{full || p.countedMonths ? <Money v={p.total.dc_total} /> : "-"}</td>
                  <td className={TD_NUM}>{full || p.countedMonths ? <Money v={p.total.ox_total} /> : "-"}</td>
                  <td className={TD_NUM}>{full || p.countedMonths ? <Money v={p.total.operating_profit} /> : "-"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("historical_not_full")}</Notice>
      {years.map((y) => {
        const h = settings.historical[y];
        if (mode === "partner" && !h) return null;
        return (
          <div key={y} className={`${CARD} flex flex-col gap-2 p-3`}>
            <h3 className="text-sm font-semibold text-fleet-navy">{t("manual_summary", { year: y })} <span className="font-normal text-fleet-ink">({t("manually_entered")})</span></h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["revenue", "revenue"], ["directCosts", "pl_total_direct"], ["payroll", "kpi_payroll"], ["operatingExpenses", "pl_opex"]] as const).map(([k, label]) => (
                <label key={k} className="flex flex-col gap-1 text-xs text-fleet-ink">
                  {t(label)}
                  <NumInput allowNull step={0.01} width="w-full" value={h?.[k] ?? null} onChange={(v) => set(y, { [k]: v })} />
                </label>
              ))}
            </div>
            {mode === "internal" && (
              <textarea value={h?.notes ?? ""} onChange={(e) => set(y, { notes: e.target.value })} placeholder={t("notes")} className={`${INPUT_CLASS_INLINE} w-full print:hidden`} rows={2} />
            )}
            {h?.notes && <p className="hidden text-xs text-fleet-ink print:block">{h.notes}</p>}
          </div>
        );
      })}
    </Section>
  );
}

// ---------------------------------------------------------------------
// 10. Monthly cash flow
// ---------------------------------------------------------------------
export function CashFlowSection({ d }: { d: ReportData }) {
  const { t } = useFo();
  const cf = d.cashflow;
  const ms = cf.months;
  const rows: { label: LabelKey; key: keyof (typeof ms)[number]; total?: boolean; balance?: boolean; strong?: boolean }[] = [
    { label: "cf_opening_bank", key: "openingBank", balance: true },
    { label: "cf_opening_cash", key: "openingCash", balance: true },
    { label: "cf_bank_receipts", key: "bankReceipts", total: true },
    { label: "cf_cash_receipts", key: "cashReceipts", total: true },
    { label: "cf_unspecified_receipts", key: "unspecifiedReceipts", total: true },
    { label: "cf_bank_payments", key: "bankPayments", total: true },
    { label: "cf_cash_payments", key: "cashPayments", total: true },
    { label: "cf_unspecified_payments", key: "unspecifiedPayments", total: true },
    { label: "cf_client_funds", key: "clientFundsReceived", total: true },
    { label: "cf_behalf", key: "behalfPayments", total: true },
    { label: "cf_commission_collections", key: "commissionCollections", total: true },
    { label: "cf_net", key: "net", total: true, strong: true },
    { label: "cf_closing_bank", key: "closingBank", balance: true },
    { label: "cf_closing_cash", key: "closingCash", balance: true },
  ];
  return (
    <Section id="cashflow" title={t("sec_cashflow")} subtitle={`${t("year_word")} ${d.histYear} - ${t("cash_basis_only")}`} internalOnly>
      <Notice tone="warning">{t("cf_not_profit")}</Notice>
      {cf.unspecifiedCount > 0 && <Notice>{t("cf_unspecified_note", { n: cf.unspecifiedCount })}</Notice>}
      <TableWrap>
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className={`${TH} sticky start-0 bg-white`}>{t("description")}</th>
              {ms.map((m) => <MonthHead key={m.month} month={m.month} status={m.status} />)}
              <th className={`${TH} text-end`}>{t("total")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={r.strong ? "bg-fleet-highlight font-semibold" : ""}>
                <td className={`${TD} sticky start-0 ${r.strong ? "bg-fleet-highlight" : "bg-white"}`}>{t(r.label)}</td>
                {ms.map((m) => {
                  const v = m[r.key] as number | null;
                  const hide = m.status === "future" || m.status === "nodata";
                  return <td key={m.month} className={TD_NUM}>{hide && !r.balance ? <span className="text-fleet-ink">-</span> : v === null ? <span className="text-fleet-ink" title={t("balance_unknown")}>n/a</span> : <Money v={v} />}</td>;
                })}
                <td className={TD_NUM}>{r.total ? <Money v={sum(ms.map((m) => m[r.key] as number))} /> : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("cf_balance_note")}</Notice>
    </Section>
  );
}

// ---------------------------------------------------------------------
// 11. Existing client relationships
// ---------------------------------------------------------------------
export function ClientRelationships({ d, model, settings }: { d: ReportData; model: Model; settings: FoSettings }) {
  const { t } = useFo();
  const rec = d.recurring;
  const advFor = (y: string) => model.advances.find((a) => normName(a.yacht) === normName(y));
  const arrangement = (s: string) => (s === "management" ? t("arr_management") : s === "guarding" ? t("arr_guarding") : t("arr_technical"));
  return (
    <Section id="clients" title={t("sec_clients")} subtitle={t("clients_subtitle")}>
      <div className="grid gap-2 sm:grid-cols-3">
        <Kpi label={t("existing_recurring")} value={formatCurrency(rec.recurringAnnual)} tag="estimate" sub={t("existing_recurring_note")} />
        <Kpi label={t("contract_secured")} value={t("none_signed")} sub={t("no_signed_contracts")} />
        <Kpi label={t("projected_future")} value={formatCurrency(d.forecast.base.total.rev_total)} tag="projection" sub={t("forecast_2027_base")} />
      </div>
      <Notice tone="warning">{t("not_guaranteed_full")}</Notice>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("yacht")}</th>
              <th className={TH}>{t("service_arrangement")}</th>
              <th className={`${TH} text-end`}>{t("monthly_fee")}</th>
              <th className={`${TH} text-end`}>{t("annualised")}</th>
              <th className={`${TH} text-end`}>{t("advance_received")}</th>
              <th className={TH}>{t("advance_period")}</th>
              <th className={TH}>{t("revenue_status")}</th>
            </tr>
          </thead>
          <tbody>
            {settings.yachts.map((y) => {
              const a = advFor(y.yacht);
              return (
                <tr key={y.id}>
                  <td className={`${TD} font-semibold text-fleet-navy`}>{y.yacht}</td>
                  <td className={TD}>{arrangement(y.service)}</td>
                  <td className={TD_NUM}>{y.monthlyFee ? <Money v={y.monthlyFee} /> : <span className="text-fleet-ink">{t("no_fixed_fee")}</span>}</td>
                  <td className={TD_NUM}>{y.monthlyFee ? <Money v={y.monthlyFee * 12} /> : <span className="text-fleet-ink">{t("variable")}</span>}</td>
                  <td className={TD_NUM}>{a ? <Money v={a.receivedAmount} /> : "-"}</td>
                  <td className={TD}>{a ? `${a.schedule[0].month} - ${a.schedule[a.schedule.length - 1].month}` : "-"}</td>
                  <td className={TD}>{y.service === "technical" ? t("rs_project_based") : t("rs_existing")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
    </Section>
  );
}

// ---------------------------------------------------------------------
// 12. Forecast 2027
// ---------------------------------------------------------------------
export function ForecastSection({ d, model, settings, update }: { d: ReportData; model: Model; settings: FoSettings; update: SettingsUpdate }) {
  const { t, mode, intl } = useFo();
  const f = d.forecast.base;
  const k = d.kpis;
  const noRef = k.referenceMonths.length === 0;
  const chart = f.columns.map((c) => ({ name: monthLabel(c.month, intl), revenue: c.lines.rev_total, costs: round2(c.lines.dc_total + c.lines.ox_total), profit: c.lines.operating_profit }));
  const lines: { label: LabelKey; key: keyof Lines; strong?: boolean }[] = [
    { label: "line_rev_management", key: "rev_management" },
    { label: "line_rev_guarding", key: "rev_guarding" },
    { label: "line_rev_storage", key: "rev_storage" },
    { label: "line_rev_commissions", key: "rev_commissions" },
    { label: "line_rev_technical", key: "rev_technical" },
    { label: "line_rev_project", key: "rev_project" },
    { label: "line_rev_charter", key: "rev_charter" },
    { label: "line_rev_other", key: "rev_other" },
    { label: "pl_total_revenue", key: "rev_total", strong: true },
    { label: "pl_total_direct", key: "dc_total" },
    { label: "pl_gross_profit", key: "gp_total", strong: true },
    { label: "line_ox_salaries", key: "ox_salaries" },
    { label: "line_ox_bonus", key: "ox_bonus" },
    { label: "line_ox_et", key: "ox_et" },
    { label: "line_ox_efka", key: "ox_efka" },
    { label: "pl_opex_other", key: "ox_other" },
    { label: "pl_total_opex", key: "ox_total", strong: true },
    { label: "pl_operating_profit", key: "operating_profit", strong: true },
  ];
  const opexOtherAll = (l: Lines) => round2(l.ox_office + l.ox_vehicle + l.ox_professional + l.ox_marketing_travel + l.ox_other);
  return (
    <Section id="forecast" title={t("sec_forecast")} subtitle={t("forecast_subtitle")}>
      <Notice tone="warning">{t("forecast_disclaimer")}</Notice>
      {noRef && <Notice tone="warning">{t("no_reference_warning")}</Notice>}
      <div className={`${CARD} flex flex-wrap items-end gap-3 p-3 print:hidden`}>
        <div className="flex flex-col gap-1 text-xs text-fleet-ink">
          {t("reference_period")}
          <div className="flex items-center gap-2">
            <MonthInput value={settings.referenceFrom} onChange={(v) => update((s) => ({ ...s, referenceFrom: v }))} />
            <span>-</span>
            <MonthInput value={settings.referenceTo} onChange={(v) => update((s) => ({ ...s, referenceTo: v }))} />
          </div>
        </div>
        <p className="max-w-md text-xs text-fleet-ink">{t("reference_note", { n: k.referenceMonths.length })}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label={t("fc_total_revenue")} value={formatCurrency(f.total.rev_total)} tag="projection" />
        <Kpi label={t("pl_gross_profit")} value={formatCurrency(f.total.gp_total)} tag="projection" />
        <Kpi label={t("fc_opex")} value={formatCurrency(f.total.ox_total)} tag="projection" />
        <Kpi label={t("pl_operating_profit")} value={formatCurrency(f.total.operating_profit)} tag="projection" tone={f.total.operating_profit >= 0 ? "positive" : "negative"} />
        <Kpi label={t("pl_operating_margin")} value={marginPct(f.total.operating_profit, f.total.rev_total) === null ? "-" : `${marginPct(f.total.operating_profit, f.total.rev_total)}%`} tag="projection" />
        <Kpi label={t("avg_monthly_profit")} value={formatCurrency(f.average.operating_profit)} tag="projection" />
        <Kpi label={t("kpi_break_even")} value={formatCurrency(f.average.ox_total)} tag="projection" sub={t("kpi_break_even_note")} />
        <Kpi label={t("fc_recurring_total")} value={formatCurrency(f.total.rev_management + f.total.rev_guarding)} tag="projection" sub={`${formatCurrency(f.total.rev_management)} + ${formatCurrency(f.total.rev_guarding)}`} />
      </div>
      <TableWrap>
        <table className="w-full min-w-[900px]">
          <thead>
            <tr>
              <th className={`${TH} sticky start-0 bg-white`}>{t("description")}</th>
              {f.columns.map((c) => <MonthHead key={c.month} month={c.month} estimate />)}
              <th className={`${TH} text-end`}>{t("total")}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.label} className={l.strong ? "bg-fleet-highlight font-semibold" : ""}>
                <td className={`${TD} sticky start-0 ${l.strong ? "bg-fleet-highlight" : "bg-white"}`}>{t(l.label)}</td>
                {f.columns.map((c) => <td key={c.month} className={TD_NUM}><Money v={l.key === "ox_other" ? opexOtherAll(c.lines) : (c.lines[l.key] as number)} /></td>)}
                <td className={TD_NUM}><Money v={l.key === "ox_other" ? opexOtherAll(f.total) : (f.total[l.key] as number)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <div className={`${CARD} flex flex-col gap-2 p-3`}>
        <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_projection")}</h3>
        <BarsChart
          data={chart}
          xKey="name"
          series={[
            { key: "revenue", label: t("revenue"), color: "var(--color-fleet-navy)" },
            { key: "costs", label: t("costs"), color: "var(--color-fleet-coral)" },
            { key: "profit", label: t("operating_profit"), color: "var(--color-fleet-moss)", line: true },
          ]}
        />
      </div>
      <Notice>{t("forecast_exclusions")}</Notice>
      {mode === "internal" && void model}
    </Section>
  );
}

// ---------------------------------------------------------------------
// 13. Growth scenarios
// ---------------------------------------------------------------------
const SCENARIO_FIELDS: { key: keyof ScenarioAssumptions; label: LabelKey; step: number; suffix?: string }[] = [
  { key: "addedManagementClients", label: "sc_added_mgmt", step: 1 },
  { key: "avgManagementFee", label: "sc_avg_mgmt_fee", step: 50 },
  { key: "addedGuardingClients", label: "sc_added_guarding", step: 1 },
  { key: "avgGuardingFee", label: "sc_avg_guarding_fee", step: 25 },
  { key: "extraTechnicalGrossProfitMonthly", label: "sc_extra_tech", step: 100 },
  { key: "commissionChangePct", label: "sc_commission_change", step: 5, suffix: "%" },
  { key: "addedEmployees", label: "sc_added_employees", step: 1 },
  { key: "addedEmployeeMonthlySalary", label: "sc_employee_salary", step: 50 },
  { key: "opexChangePct", label: "sc_opex_change", step: 5, suffix: "%" },
  { key: "managementRemunerationChangePct", label: "sc_mgmt_remuneration", step: 5, suffix: "%" },
];

export function GrowthScenarios({ d, settings, update }: { d: ReportData; settings: FoSettings; update: SettingsUpdate }) {
  const { t } = useFo();
  const keys: ScenarioKey[] = ["conservative", "base", "growth"];
  const setSc = (k: ScenarioKey, patch: Partial<ScenarioAssumptions>) => update((s) => ({ ...s, scenarios: { ...s.scenarios, [k]: { ...s.scenarios[k], ...patch } } }));
  const outcome: { label: LabelKey; get: (p: Pnl) => number | null }[] = [
    { label: "pl_total_revenue", get: (p) => p.total.rev_total },
    { label: "pl_gross_profit", get: (p) => p.total.gp_total },
    { label: "pl_total_opex", get: (p) => p.total.ox_total },
    { label: "pl_operating_profit", get: (p) => p.total.operating_profit },
    { label: "pl_operating_margin", get: (p) => marginPct(p.total.operating_profit, p.total.rev_total) },
    { label: "avg_monthly_profit", get: (p) => p.average.operating_profit },
    { label: "kpi_break_even", get: (p) => p.average.ox_total },
  ];
  const chart = keys.map((k) => ({ name: t(`sc_${k}` as LabelKey), revenue: d.forecast[k].total.rev_total, profit: d.forecast[k].total.operating_profit }));
  return (
    <Section id="scenarios" title={t("sec_scenarios")} subtitle={t("scenarios_subtitle")}>
      <Notice tone="warning">{t("scenarios_disclaimer")}</Notice>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("assumption")}</th>
              {keys.map((k) => <th key={k} className={`${TH} text-end`}>{t(`sc_${k}` as LabelKey)}</th>)}
            </tr>
          </thead>
          <tbody>
            {SCENARIO_FIELDS.map((f) => (
              <tr key={f.key}>
                <td className={TD}>{t(f.label)}</td>
                {keys.map((k) => (
                  <td key={k} className={TD_NUM}>
                    <NumInput value={settings.scenarios[k][f.key]} step={f.step} suffix={f.suffix} onChange={(v) => setSc(k, { [f.key]: v ?? 0 })} />
                  </td>
                ))}
              </tr>
            ))}
            <tr><td className={`${TD} bg-fleet-paper font-semibold text-fleet-navy`} colSpan={4}>{t("sc_outcome")} (2027)</td></tr>
            {outcome.map((o) => (
              <tr key={o.label}>
                <td className={TD}>{t(o.label)}</td>
                {keys.map((k) => {
                  const v = o.get(d.forecast[k]);
                  return <td key={k} className={TD_NUM}>{o.label === "pl_operating_margin" ? <Pct v={v} /> : <Money v={v} />}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <div className={`${CARD} flex flex-col gap-2 p-3`}>
        <BarsChart data={chart} xKey="name" series={[{ key: "revenue", label: t("revenue"), color: "var(--color-fleet-navy)" }, { key: "profit", label: t("operating_profit"), color: "var(--color-fleet-moss)" }]} />
      </div>
      <Notice>{t("forecast_exclusions")}</Notice>
    </Section>
  );
}

// ---------------------------------------------------------------------
// Data reconciliation (internal)
// ---------------------------------------------------------------------
export function Reconciliation({ model, settings, update }: { model: Model; settings: FoSettings; update: SettingsUpdate }) {
  const { t } = useFo();
  const { data } = model;
  const [onlyOpen, setOnlyOpen] = useState(true);
  const incomeDb = sum(data.income.map((i) => i.amount));
  const incomeParts = sum(model.parts.map((p) => p.gross));
  const incomeExcluded = sum(data.income.filter((i) => settings.incomeOverrides[i.id] === "excluded").map((i) => i.amount));
  const expenseDb = sum(data.expenses.filter((e) => !e.is_payment_plan).map((e) => e.amount));
  const bucket = (pred: (k: Model["expenses"][number]) => boolean) => sum(model.expenses.filter((e) => !e.row.is_payment_plan && pred(e)).map((e) => e.row.amount));
  const expenseBuckets: [LabelKey, number][] = [
    ["rc_opex", bucket((e) => e.kind === "opex")],
    ["ex_payroll", bucket((e) => e.kind === "payroll")],
    ["efka", bucket((e) => e.kind === "efka")],
    ["ex_corporate_tax", bucket((e) => e.kind === "corporate_tax")],
    ["ex_vat", bucket((e) => e.kind === "vat")],
    ["rc_client_costs", bucket((e) => e.kind === "client_cost")],
    ["ov_direct_cost", bucket((e) => e.kind === "direct_cost")],
    ["ov_excluded", bucket((e) => e.kind === "excluded")],
  ];
  const expenseSum = sum(expenseBuckets.map(([, v]) => v));
  const checks: { label: LabelKey; db: number; report: number }[] = [
    { label: "rc_income", db: incomeDb, report: round2(incomeParts + incomeExcluded) },
    { label: "rc_expenses", db: expenseDb, report: expenseSum },
    { label: "rc_commissions", db: sum(data.commissions.map((c) => c.total_amount)), report: sum(model.commissions.lines.filter((l) => !l.incomeOnly).map((l) => (l.status === "draft" ? data.commissions.find((c) => c.id === l.id)?.total_amount ?? 0 : l.gross))) },
  ];
  const flags = model.flags.filter((f) => f.severity !== "info" || !onlyOpen);
  const byCode = new Map<string, number>();
  for (const f of flags) byCode.set(f.code, (byCode.get(f.code) ?? 0) + 1);
  const reviewParts = model.parts.filter((p) => !onlyOpen || p.cls === "unclassified" || (p.cls === "client_funds" && p.source === "client_unmatched") || p.serviceWithoutCost || p.incomeOnlyCommission || settings.incomeOverrides[p.incomeId]);
  return (
    <Section id="reconciliation" title={t("sec_reconciliation")} subtitle={t("reconciliation_subtitle")} internalOnly>
      <TableWrap>
        <table className="w-full">
          <thead><tr><th className={TH}>{t("rc_check")}</th><th className={`${TH} text-end`}>{t("rc_database")}</th><th className={`${TH} text-end`}>{t("rc_report")}</th><th className={`${TH} text-end`}>{t("difference")}</th></tr></thead>
          <tbody>
            {checks.map((c) => {
              const diff = round2(c.db - c.report);
              return (
                <tr key={c.label} className={Math.abs(diff) > 0.01 ? "bg-fleet-amber/10" : ""}>
                  <td className={TD}>{t(c.label)}</td>
                  <td className={TD_NUM}><Money v={c.db} /></td>
                  <td className={TD_NUM}><Money v={c.report} /></td>
                  <td className={TD_NUM}><Money v={diff} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("rc_note")}</Notice>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> {t("rc_only_open")}</label>
      <div className="flex flex-wrap gap-2">
        {[...byCode.entries()].map(([code, n]) => (
          <span key={code} className="rounded-full border border-fleet-border bg-white px-2 py-0.5 text-xs text-fleet-navy">{t(`flag_${code}` as LabelKey)} <b>{n}</b></span>
        ))}
        {byCode.size === 0 && <span className="text-sm text-fleet-moss-text">{t("rc_all_clear")}</span>}
      </div>
      <TableWrap>
        <table className="w-full">
          <thead><tr><th className={TH}>{t("severity")}</th><th className={TH}>{t("issue")}</th><th className={TH}>{t("date")}</th><th className={`${TH} text-end`}>{t("amount")}</th></tr></thead>
          <tbody>
            {flags.slice(0, 500).map((f, i) => (
              <tr key={`${f.code}-${f.ref}-${i}`} className={f.severity === "warning" ? "bg-fleet-amber/10" : ""}>
                <td className={TD}>{t(f.severity === "warning" ? "sev_warning" : f.severity === "error" ? "sev_error" : "sev_info")}</td>
                <td className={`${TD} max-w-xl`}>{f.message}</td>
                <td className={TD}>{f.date ? formatDateDisplay(f.date) : "-"}</td>
                <td className={TD_NUM}>{f.amount !== undefined ? <Money v={f.amount} /> : "-"}</td>
              </tr>
            ))}
            {flags.length === 0 && <EmptyRow cols={4}>{t("rc_all_clear")}</EmptyRow>}
          </tbody>
        </table>
      </TableWrap>
      <Details summary={t("income_classification", { n: reviewParts.length })}>
        <p className="mb-2 text-xs text-fleet-ink">{t("income_override_note")}</p>
        <table className="w-full">
          <thead><tr><th className={TH}>{t("date")}</th><th className={TH}>{t("client")}</th><th className={TH}>{t("description")}</th><th className={`${TH} text-end`}>{t("amount")}</th><th className={TH}>{t("report_class")}</th></tr></thead>
          <tbody>
            {reviewParts.slice(0, 300).map((p) => (
              <tr key={p.id}>
                <td className={TD}>{formatDateDisplay(p.cashDate)}</td>
                <td className={TD}>{p.clientName ?? "-"}</td>
                <td className={`${TD} max-w-72 truncate`}>{p.description}</td>
                <td className={TD_NUM}><Money v={p.gross} /></td>
                <td className={TD}>
                  <select
                    value={settings.incomeOverrides[p.incomeId] ?? ""}
                    onChange={(e) => {
                      const v = e.target.value as IncomeOverrideKey | "";
                      update((s) => {
                        const next = { ...s.incomeOverrides };
                        if (v) next[p.incomeId] = v;
                        else delete next[p.incomeId];
                        return { ...s, incomeOverrides: next };
                      });
                    }}
                    className={INPUT_CLASS_INLINE}
                  >
                    <option value="">{t("auto")}: {t(`ic_${p.cls}` as LabelKey)}</option>
                    {INCOME_CLASSES.map((c) => <option key={c} value={c}>{t(`ic_${c}` as LabelKey)}</option>)}
                    <option value="excluded">{t("ov_excluded")}</option>
                  </select>
                </td>
              </tr>
            ))}
            {reviewParts.length === 0 && <EmptyRow cols={5}>{t("nothing_to_review")}</EmptyRow>}
          </tbody>
        </table>
      </Details>
    </Section>
  );
}

export { normName };
