"use client";

import { formatDateDisplay } from "@/lib/date-format";
import { formatCurrency } from "@/lib/money";
import type { Model } from "@/lib/mys-fo/engine";
import type { ReportData } from "@/lib/mys-fo/report";
import type { FoSettings, YachtAssumption } from "@/lib/mys-fo/types";
import { normName } from "@/lib/mys-fo/util";
import { BarsChart, DonutChart, HBarChart, topSlices } from "./charts";
import { useFo } from "./ctx";
import { MonthInput, NumInput, TextInput } from "./inputs";
import { CARD, Details, EmptyRow, Kpi, Money, Notice, Pct, Section, TableWrap, TD, TD_NUM, TH, monthLabel } from "./ui";

type SettingsUpdate = (fn: (s: FoSettings) => FoSettings) => void;

// ---------------------------------------------------------------------
// 1. Executive summary
// ---------------------------------------------------------------------
export function ExecutiveSummary({ d, model }: { d: ReportData; model: Model }) {
  const { t, intl } = useFo();
  const k = d.kpis;
  const refLabel = k.referenceMonths.length ? `${k.referenceMonths[0]} - ${k.referenceMonths[k.referenceMonths.length - 1]} (${k.referenceMonths.length})` : t("no_reference_period");
  const cols = d.pnl.columns.map((c) => ({
    name: monthLabel(c.month, intl),
    revenue: c.status === "future" && !d.pnl.forecast ? 0 : c.lines.rev_total,
    costs: c.status === "future" && !d.pnl.forecast ? 0 : round(c.lines.dc_total + c.lines.ox_total),
    profit: c.lines.operating_profit,
  }));
  const bal = (b: { amount: number | null; asOf: string | null }) => (b.amount === null ? t("not_provided") : formatCurrency(b.amount));
  const balSub = (b: { amount: number | null; asOf: string | null }) => (b.amount === null ? t("enter_in_assumptions") : `${t("as_of")} ${formatDateDisplay(b.asOf)}`);
  return (
    <Section id="summary" title={t("sec_summary")} subtitle={`${t("kpi_reference_period")}: ${refLabel}`}>
      <Notice>{t("summary_legend")}</Notice>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        <Kpi label={t("kpi_managed")} value={k.managed} tag="estimate" />
        <Kpi label={t("kpi_guarded")} value={k.guarded} tag="estimate" />
        <Kpi label={t("kpi_technical")} value={k.technicalClients} tag="actual" sub={`${t("kpi_technical_only")}: ${k.technicalClientsOnly}`} />
        <Kpi label={t("kpi_mrr")} value={formatCurrency(k.mrr)} tag="estimate" sub={t("not_contracted")} />
        <Kpi label={t("kpi_arr")} value={formatCurrency(k.arr)} tag="projection" sub={t("not_guaranteed")} />
        <Kpi label={t("kpi_avg_commissions")} value={formatCurrency(k.avgCommissions)} tag="actual" />
        <Kpi label={t("kpi_avg_tech_gp")} value={formatCurrency(k.avgTechnicalGrossProfit)} tag="actual" />
        <Kpi label={t("kpi_avg_additional")} value={formatCurrency(k.avgAdditionalRevenue)} tag="actual" sub={`${t("kpi_storage")}: ${formatCurrency(k.storageMonthly)}`} />
        <Kpi label={t("kpi_payroll")} value={formatCurrency(k.payrollMonthly)} tag="estimate" sub={`${t("kpi_plus_efka")}: ${formatCurrency(k.efkaMonthly)}`} />
        <Kpi label={t("kpi_avg_opex")} value={formatCurrency(k.avgOpex)} tag="actual" />
        <Kpi label={t("kpi_running_costs")} value={formatCurrency(k.runningCosts)} tag="estimate" />
        <Kpi label={t("kpi_monthly_profit")} value={formatCurrency(k.monthlyProfit)} tag="estimate" tone={k.monthlyProfit >= 0 ? "positive" : "negative"} />
        <Kpi label={t("kpi_annual_profit")} value={formatCurrency(k.annualProfit)} tag="projection" tone={k.annualProfit >= 0 ? "positive" : "negative"} />
        <Kpi label={t("kpi_margin")} value={k.marginPct === null ? "-" : `${k.marginPct.toFixed(1)}%`} tag="estimate" />
        <Kpi label={t("kpi_break_even")} value={formatCurrency(k.breakEven)} tag="estimate" sub={t("kpi_break_even_note")} />
        <Kpi label={t("kpi_bank")} value={bal(k.bank)} tag={k.bank.amount === null ? undefined : "actual"} sub={balSub(k.bank)} />
        <Kpi label={t("kpi_cash")} value={bal(k.cash)} tag={k.cash.amount === null ? undefined : "actual"} sub={balSub(k.cash)} />
        <Kpi label={t("kpi_clients_outstanding")} value={formatCurrency(k.clientsOutstanding)} tag="actual" />
        <Kpi label={t("kpi_commissions_outstanding")} value={formatCurrency(k.commissionsOutstanding)} tag="actual" />
      </div>
      {!k.hasReference && <Notice tone="warning">{t("no_reference_warning")}</Notice>}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_rev_vs_exp")} {d.pnl.forecast ? <span className="text-fleet-ink">({t("tag_projection")})</span> : null}</h3>
          <BarsChart
            data={cols}
            xKey="name"
            series={[
              { key: "revenue", label: t("revenue"), color: "var(--color-fleet-navy)" },
              { key: "costs", label: t("costs"), color: "var(--color-fleet-coral)" },
            ]}
          />
        </div>
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_profit")}</h3>
          <BarsChart data={cols} xKey="name" series={[{ key: "profit", label: t("operating_profit"), color: "var(--color-fleet-moss)" }]} sign />
        </div>
      </div>
      {model.flags.some((f) => f.severity !== "info") && (
        <Notice tone="warning">{t("summary_warnings", { n: model.flags.filter((f) => f.severity !== "info").length })}</Notice>
      )}
    </Section>
  );
}

const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------------
// 2. Company financial position
// ---------------------------------------------------------------------
export function FinancialPosition({ d, settings, update }: { d: ReportData; settings: FoSettings; update: SettingsUpdate }) {
  const { t, mode } = useFo();
  const p = d.position;
  const setBal = (key: "bank" | "cash", patch: Partial<{ amount: number | null; asOf: string | null }>) =>
    update((s) => ({ ...s, position: { ...s.position, [key]: { ...s.position[key], ...patch } } }));
  const balRow = (key: "bank" | "cash", label: string) => {
    const b = settings.position[key];
    return (
      <tr>
        <td className={TD}>{label}</td>
        <td className={TD_NUM}>
          {mode === "internal" ? <NumInput value={b.amount} allowNull step={0.01} onChange={(v) => setBal(key, { amount: v, asOf: v === null ? null : (b.asOf ?? d.today) })} /> : b.amount === null ? <span className="text-fleet-ink">{t("not_provided")}</span> : <Money v={b.amount} />}
          {mode === "internal" && b.amount === null && <span className="ms-2 text-xs text-fleet-ink print:hidden">{t("not_provided")}</span>}
        </td>
        <td className={TD}>
          {mode === "internal" ? (
            <input type="date" dir="ltr" value={b.asOf ?? ""} onChange={(e) => setBal(key, { asOf: e.target.value || null })} className="rounded-lg border border-fleet-border px-2 py-1 text-sm print:hidden" />
          ) : null}
          <span className={mode === "internal" ? "hidden print:inline" : ""}>{b.asOf ? formatDateDisplay(b.asOf) : t("not_provided")}</span>
        </td>
      </tr>
    );
  };
  return (
    <Section id="position" title={t("sec_position")} subtitle={t("position_subtitle")}>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("item")}</th>
              <th className={`${TH} text-end`}>{t("amount")}</th>
              <th className={TH}>{t("last_updated")}</th>
            </tr>
          </thead>
          <tbody>
            {balRow("bank", t("kpi_bank"))}
            {balRow("cash", t("kpi_cash"))}
            <tr>
              <td className={TD}>{t("kpi_clients_outstanding")}</td>
              <td className={TD_NUM}><Money v={p.clientsOutstanding} /></td>
              <td className={TD}>{formatDateDisplay(d.today)}</td>
            </tr>
            <tr>
              <td className={TD}>{t("kpi_commissions_outstanding")}</td>
              <td className={TD_NUM}><Money v={p.commissionsOutstanding} /></td>
              <td className={TD}>{formatDateDisplay(d.today)}</td>
            </tr>
            {p.assets.map((a) => (
              <tr key={a.id}>
                <td className={TD}>{a.label}</td>
                <td className={TD_NUM}><Money v={a.amount} /></td>
                <td className={TD} />
              </tr>
            ))}
            <tr className="bg-fleet-highlight font-semibold">
              <td className={TD}>{t("reported_assets")}</td>
              <td className={TD_NUM}><Money v={p.reportedFinancialAssets} /></td>
              <td className={TD} />
            </tr>
            {p.liabilities.length === 0 ? (
              <tr>
                <td className={TD}>{t("liabilities")}</td>
                <td className={`${TD} text-end`} colSpan={2}>{t("none_reported")}</td>
              </tr>
            ) : (
              p.liabilities.map((a) => (
                <tr key={a.id}>
                  <td className={TD}>{t("liabilities")}: {a.label}</td>
                  <td className={TD_NUM}><Money v={a.amount} /></td>
                  <td className={TD} />
                </tr>
              ))
            )}
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("assets_none_reported")}</Notice>
      {p.incomplete && <Notice tone="warning">{t("balances_incomplete")}</Notice>}
      {mode === "internal" && <ManualLines settings={settings} update={update} />}
    </Section>
  );
}

function ManualLines({ settings, update }: { settings: FoSettings; update: SettingsUpdate }) {
  const { t } = useFo();
  const add = (kind: "assets" | "liabilities") => update((s) => ({ ...s, position: { ...s.position, [kind]: [...s.position[kind], { id: `m-${Date.now()}`, label: "", amount: 0 }] } }));
  const edit = (kind: "assets" | "liabilities", id: string, patch: Partial<{ label: string; amount: number }>) =>
    update((s) => ({ ...s, position: { ...s.position, [kind]: s.position[kind].map((l) => (l.id === id ? { ...l, ...patch } : l)) } }));
  const remove = (kind: "assets" | "liabilities", id: string) => update((s) => ({ ...s, position: { ...s.position, [kind]: s.position[kind].filter((l) => l.id !== id) } }));
  return (
    <div className="grid gap-3 sm:grid-cols-2 print:hidden">
      {(["assets", "liabilities"] as const).map((kind) => (
        <div key={kind} className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t(kind === "assets" ? "manual_assets" : "manual_liabilities")}</h3>
          {settings.position[kind].map((l) => (
            <div key={l.id} className="flex items-center gap-2">
              <TextInput value={l.label} onChange={(v) => edit(kind, l.id, { label: v })} width="w-full" />
              <NumInput value={l.amount} step={0.01} onChange={(v) => edit(kind, l.id, { amount: v ?? 0 })} />
              <button type="button" onClick={() => remove(kind, l.id)} className="text-xs text-fleet-coral-text">×</button>
            </div>
          ))}
          <button type="button" onClick={() => add(kind)} className="self-start text-xs font-semibold text-fleet-navy underline">+ {t("add_line")}</button>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------
// 3. Management & guarding revenue
// ---------------------------------------------------------------------
export function ManagementGuarding({ d, model, settings, update }: { d: ReportData; model: Model; settings: FoSettings; update: SettingsUpdate }) {
  const { t, mode } = useFo();
  const rec = d.recurring;
  const setYacht = (id: string, patch: Partial<YachtAssumption>) => update((s) => ({ ...s, yachts: s.yachts.map((y) => (y.id === id ? { ...y, ...patch } : y)) }));
  const actualYtd = (name: string) =>
    d.events
      .filter((e) => (e.line === "rev_management" || e.line === "rev_guarding") && e.month.startsWith(`${d.histYear}-`) && normName(e.yacht) === normName(name))
      .reduce((s, e) => s + e.amount, 0);
  const serviceLabel = (s: YachtAssumption["service"]) => t(s === "management" ? "svc_management" : s === "guarding" ? "svc_guarding" : "svc_technical");
  return (
    <Section id="recurring" title={t("sec_recurring")} subtitle={t("recurring_subtitle")}>
      <Notice>{t("recurring_not_contract")}</Notice>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("yacht")}</th>
              <th className={TH}>{t("service")}</th>
              <th className={`${TH} text-end`}>{t("monthly_fee")}</th>
              <th className={`${TH} text-end`}>{t("annual_revenue")}</th>
              <th className={`${TH} text-end`}>{t("recorded_in_year", { year: d.histYear })}</th>
            </tr>
          </thead>
          <tbody>
            {settings.yachts.map((y) => (
              <tr key={y.id}>
                <td className={`${TD} font-semibold text-fleet-navy`}>
                  {mode === "internal" ? <TextInput value={y.yacht} onChange={(v) => setYacht(y.id, { yacht: v })} /> : y.yacht}
                </td>
                <td className={TD}>{serviceLabel(y.service)}</td>
                <td className={TD_NUM}>
                  {y.service === "technical" ? <span className="text-fleet-ink">{t("no_fixed_fee")}</span> : <NumInput value={y.monthlyFee} step={10} allowNull onChange={(v) => setYacht(y.id, { monthlyFee: v })} />}
                </td>
                <td className={TD_NUM}>{y.service === "technical" ? <span className="text-fleet-ink">{t("variable")}</span> : <Money v={(y.monthlyFee ?? 0) * 12} />}</td>
                <td className={TD_NUM}><Money v={actualYtd(y.yacht)} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {[
              [t("svc_management"), `${rec.managedCount}`, rec.managementMonthly, rec.managementAnnual],
              [t("svc_guarding"), `${rec.guardedCount}`, rec.guardingMonthly, rec.guardingAnnual],
              [t("total_recurring"), `${rec.managedCount + rec.guardedCount}`, rec.recurringMonthly, rec.recurringAnnual],
            ].map(([label, n, m, a], i) => (
              <tr key={String(label)} className={i === 2 ? "bg-fleet-highlight font-semibold" : ""}>
                <td className={TD}>{label}</td>
                <td className={TD}>{n}</td>
                <td className={TD_NUM}><Money v={m as number} /></td>
                <td className={TD_NUM}><Money v={a as number} /></td>
                <td className={TD} />
              </tr>
            ))}
          </tfoot>
        </table>
      </TableWrap>

      <h3 className="text-sm font-semibold text-fleet-navy">{t("storage_revenue")}</h3>
      <TableWrap>
        <table className="w-full">
          <thead><tr><th className={TH}>{t("yacht")}</th><th className={`${TH} text-end`}>{t("monthly_fee")}</th><th className={`${TH} text-end`}>{t("annual_revenue")}</th></tr></thead>
          <tbody>
            {settings.storage.map((s) => (
              <tr key={s.id}>
                <td className={TD}>{mode === "internal" ? <TextInput value={s.yacht} onChange={(v) => update((x) => ({ ...x, storage: x.storage.map((r) => (r.id === s.id ? { ...r, yacht: v } : r)) }))} /> : s.yacht}</td>
                <td className={TD_NUM}><NumInput value={s.monthlyFee} onChange={(v) => update((x) => ({ ...x, storage: x.storage.map((r) => (r.id === s.id ? { ...r, monthlyFee: v ?? 0 } : r)) }))} /></td>
                <td className={TD_NUM}><Money v={s.monthlyFee * 12} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <h3 className="text-sm font-semibold text-fleet-navy">{t("advance_payments")}</h3>
      <Notice>{t("advance_note")}</Notice>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("yacht")}</th>
              <th className={`${TH} text-end`}>{t("received")}</th>
              <th className={TH}>{t("service_from")}</th>
              <th className={`${TH} text-end`}>{t("months")}</th>
              <th className={`${TH} text-end`}>{t("per_month")}</th>
              <th className={`${TH} text-end`}>{t("agreed_total")}</th>
              <th className={`${TH} text-end`}>{t("difference")}</th>
            </tr>
          </thead>
          <tbody>
            {settings.advances.map((a) => {
              const r = model.advances.find((x) => x.id === a.id);
              return (
                <tr key={a.id}>
                  <td className={`${TD} font-semibold text-fleet-navy`}>{a.yacht}</td>
                  <td className={TD_NUM}><NumInput value={a.receivedAmount} step={0.01} onChange={(v) => update((s) => ({ ...s, advances: s.advances.map((x) => (x.id === a.id ? { ...x, receivedAmount: v ?? 0 } : x)) }))} /></td>
                  <td className={TD}>{mode === "internal" ? <MonthInput value={a.startMonth} onChange={(v) => update((s) => ({ ...s, advances: s.advances.map((x) => (x.id === a.id ? { ...x, startMonth: v } : x)) }))} /> : null}<span className={mode === "internal" ? "hidden print:inline" : ""}>{a.startMonth}</span></td>
                  <td className={TD_NUM}><NumInput value={a.months} width="w-16" onChange={(v) => update((s) => ({ ...s, advances: s.advances.map((x) => (x.id === a.id ? { ...x, months: Math.max(1, Math.round(v ?? 1)) } : x)) }))} /></td>
                  <td className={TD_NUM}><Money v={r ? r.receivedAmount / Math.max(1, a.months) : null} /></td>
                  <td className={TD_NUM}><Money v={r?.agreedTotal} /></td>
                  <td className={`${TD_NUM} ${r && Math.abs(r.shortfall) > 0.01 ? "font-semibold text-fleet-amber-text" : ""}`}>
                    <Money v={r?.shortfall} />
                    {r && Math.abs(r.shortfall) > 0.01 && <div className="text-3xs font-medium normal-case">{t("to_reconcile")}</div>}
                  </td>
                </tr>
              );
            })}
            {settings.advances.length === 0 && <EmptyRow cols={7}>{t("none")}</EmptyRow>}
          </tbody>
        </table>
      </TableWrap>
    </Section>
  );
}

// ---------------------------------------------------------------------
// 4. Revenue by yacht
// ---------------------------------------------------------------------
export function RevenueByYacht({ d }: { d: ReportData }) {
  const { t, intl } = useFo();
  const rows = d.yachtRows;
  const revCats = (
    [
      ["rev_management", "line_rev_management"],
      ["rev_guarding", "line_rev_guarding"],
      ["rev_commissions", "line_rev_commissions"],
      ["rev_technical", "line_rev_technical"],
      ["rev_project", "line_rev_project"],
      ["rev_charter", "line_rev_charter"],
      ["rev_storage", "line_rev_storage"],
      ["rev_other", "line_rev_other"],
    ] as const
  )
    .filter(([k]) => !d.controls.revCat || d.controls.revCat === k)
    .map(([k, label]) => ({ name: t(label), value: d.rangeTotal[k] }));
  const donutRows = topSlices(rows.map((r) => ({ name: r.yacht, value: r.total })), 8, t("other_word"));
  void intl;
  return (
    <Section id="by-yacht" title={t("sec_by_yacht")} subtitle={`${t("year_word")} ${d.histYear} - ${t(d.controls.basis === "accrual" ? "basis_accrual" : "basis_cash")}`}>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("yacht")}</th>
              <th className={`${TH} text-end`}>{t("fees")}</th>
              <th className={`${TH} text-end`}>{t("line_rev_storage")}</th>
              <th className={`${TH} text-end`}>{t("tech_gp")}</th>
              <th className={`${TH} text-end`}>{t("other_word")}</th>
              <th className={`${TH} text-end`}>{t("total")}</th>
              <th className={`${TH} text-end`}>{t("share")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.yacht}>
                <td className={`${TD} font-semibold text-fleet-navy`}>{r.yacht}</td>
                <td className={TD_NUM}><Money v={r.fees} /></td>
                <td className={TD_NUM}><Money v={r.storage} /></td>
                <td className={TD_NUM}><Money v={r.technicalGrossProfit} /></td>
                <td className={TD_NUM}><Money v={r.other} /></td>
                <td className={`${TD_NUM} font-semibold`}><Money v={r.total} /></td>
                <td className={TD_NUM}><Pct v={r.sharePct} /></td>
              </tr>
            ))}
            {rows.length === 0 && <EmptyRow cols={7}>{t("no_data")}</EmptyRow>}
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("by_yacht_note")}</Notice>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_rev_by_yacht")}</h3>
          <DonutChart data={donutRows} />
        </div>
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_rev_by_category")}</h3>
          <DonutChart data={topSlices(revCats, 8, t("other_word"))} />
        </div>
      </div>
      {rows.length > 0 && (
        <div className={`${CARD} flex flex-col gap-2 p-3 print:hidden`}>
          <HBarChart data={rows.filter((r) => r.total !== 0).map((r) => ({ name: r.yacht, value: r.total }))} />
        </div>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------
// 5. Supplier commissions
// ---------------------------------------------------------------------
export function SupplierCommissions({ d, model }: { d: ReportData; model: Model }) {
  const { t, mode, intl } = useFo();
  const tot = model.commissions.totals;
  const lines = model.commissions.lines.slice().sort((a, b) => (b.invoiceDate ?? "").localeCompare(a.invoiceDate ?? ""));
  const monthly = d.commMonthly.map((m) => ({ name: monthLabel(m.month, intl), earned: m.earned, collected: m.collected }));
  const yearEarned = d.commMonthly.reduce((s, m) => s + m.earned, 0);
  const completeMonths = d.rangeColumns.filter((c) => c.status === "actual").length;
  const incomeOnly = lines.filter((l) => l.incomeOnly);
  return (
    <Section id="commissions" title={t("sec_commissions")} subtitle={t("commissions_subtitle")}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label={t("comm_earned")} value={formatCurrency(tot.earnedNet)} tag="actual" sub={t("excl_vat")} />
        <Kpi label={t("comm_collected")} value={formatCurrency(tot.collectedNet)} tag="actual" sub={t("excl_vat")} />
        <Kpi label={t("comm_outstanding")} value={formatCurrency(tot.outstandingNet)} tag="actual" sub={`${t("incl_vat")}: ${formatCurrency(tot.outstandingGross)}`} />
        <Kpi label={t("comm_vat")} value={formatCurrency(tot.earnedVat)} tag="actual" sub={`${t("comm_gross")}: ${formatCurrency(tot.earnedGross)}`} />
        <Kpi label={t("comm_rate")} value={tot.collectionRatePct === null ? "-" : `${tot.collectionRatePct.toFixed(1)}%`} tag="actual" sub={`${tot.collectedRecords}/${tot.records} ${t("records")}`} />
        <Kpi label={t("comm_avg_pct")} value={tot.weightedPercent === null ? "-" : `${tot.weightedPercent.toFixed(2)}%`} tag="actual" sub={tot.simpleAveragePercent === null ? undefined : `${t("simple_average")}: ${tot.simpleAveragePercent.toFixed(2)}%`} />
        <Kpi label={t("comm_avg_month")} value={formatCurrency(d.kpis.avgCommissions)} tag="actual" sub={t("reference_period_avg")} />
        <Kpi label={t("comm_annual", { year: d.histYear })} value={formatCurrency(yearEarned)} tag="actual" sub={`${completeMonths} ${t("complete_months")}`} />
      </div>
      <Notice>{t("commissions_rules")}</Notice>
      {incomeOnly.length > 0 && (
        <Notice tone="warning">
          {t("comm_income_only", { n: incomeOnly.length })}: {incomeOnly.map((l) => `${l.supplier} ${formatCurrency(l.gross)}`).join("; ")}
        </Notice>
      )}
      <div className={`${CARD} flex flex-col gap-2 p-3`}>
        <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_commissions_month")}</h3>
        <BarsChart
          data={monthly}
          xKey="name"
          series={[
            { key: "earned", label: t("comm_earned_short"), color: "var(--color-fleet-navy)" },
            { key: "collected", label: t("comm_collected_short"), color: "var(--color-fleet-moss)" },
          ]}
        />
      </div>
      <h3 className="text-sm font-semibold text-fleet-navy">{t("comm_by_supplier")}</h3>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("supplier")}</th>
              <th className={`${TH} text-end`}>{t("records")}</th>
              <th className={`${TH} text-end`}>{t("invoice_amount")}</th>
              <th className={`${TH} text-end`}>{t("comm_net")}</th>
              <th className={`${TH} text-end`}>{t("vat")}</th>
              <th className={`${TH} text-end`}>{t("comm_gross")}</th>
              <th className={`${TH} text-end`}>{t("outstanding")}</th>
            </tr>
          </thead>
          <tbody>
            {d.commSupplier.map((s) => (
              <tr key={s.supplier}>
                <td className={`${TD} font-semibold text-fleet-navy`}>{s.supplier}</td>
                <td className={TD_NUM}>{s.records}</td>
                <td className={TD_NUM}><Money v={s.invoiceAmount} /></td>
                <td className={TD_NUM}><Money v={s.net} /></td>
                <td className={TD_NUM}><Money v={s.vat} /></td>
                <td className={TD_NUM}><Money v={s.gross} /></td>
                <td className={`${TD_NUM} ${s.outstandingGross > 0 ? "font-semibold text-fleet-amber-text" : ""}`}><Money v={s.outstandingGross} /></td>
              </tr>
            ))}
            {d.commSupplier.length === 0 && <EmptyRow cols={7}>{t("no_data")}</EmptyRow>}
          </tbody>
        </table>
      </TableWrap>
      {mode === "internal" && (
        <Details summary={t("comm_detail_table", { n: lines.length })}>
          <table className="w-full">
            <thead>
              <tr>
                <th className={TH}>{t("supplier")}</th>
                <th className={TH}>{t("invoice_date")}</th>
                <th className={`${TH} text-end`}>{t("invoice_amount")}</th>
                <th className={`${TH} text-end`}>%</th>
                <th className={`${TH} text-end`}>{t("comm_net")}</th>
                <th className={`${TH} text-end`}>{t("vat")}</th>
                <th className={`${TH} text-end`}>{t("comm_gross")}</th>
                <th className={TH}>{t("status")}</th>
                <th className={TH}>{t("collected_on")}</th>
                <th className={TH}>{t("notes")}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className={l.flags.some((f) => f.severity === "warning") ? "bg-fleet-amber/10" : ""}>
                  <td className={TD}>{l.supplier}{l.incomeOnly && <span className="ms-1 text-3xs text-fleet-amber-text">({t("income_only")})</span>}</td>
                  <td className={TD}>{l.invoiceDate ? formatDateDisplay(l.invoiceDate) : <span className="text-fleet-amber-text">{t("missing")}</span>}</td>
                  <td className={TD_NUM}><Money v={l.invoiceAmount} /></td>
                  <td className={TD_NUM}>{l.percent ? `${l.percent}%` : "-"}</td>
                  <td className={TD_NUM}><Money v={l.net} /></td>
                  <td className={TD_NUM}><Money v={l.vat} /></td>
                  <td className={TD_NUM}><Money v={l.gross} /></td>
                  <td className={TD}>{l.status === "paid" || l.outstandingGross <= 0.015 ? t("st_collected") : l.status === "draft" ? t("st_draft") : t("st_awaiting")}</td>
                  <td className={TD}>{l.firstCollectionDate ? formatDateDisplay(l.firstCollectionDate) : "-"}</td>
                  <td className={`${TD} max-w-56 truncate`}>{l.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Details>
      )}
    </Section>
  );
}
