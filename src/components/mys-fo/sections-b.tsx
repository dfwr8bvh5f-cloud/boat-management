"use client";

import { useState } from "react";
import { formatDateDisplay } from "@/lib/date-format";
import { formatCurrency, round2 } from "@/lib/money";
import type { Model } from "@/lib/mys-fo/engine";
import { payrollNormalised } from "@/lib/mys-fo/engine";
import type { ReportData } from "@/lib/mys-fo/report";
import type { ExpenseOverrideKey, FoSettings, OpexKey } from "@/lib/mys-fo/types";
import { OPEX_KEYS } from "@/lib/mys-fo/types";
import { normName, sum, yearMonths } from "@/lib/mys-fo/util";
import { BarsChart, DonutChart, HBarChart, topSlices } from "./charts";
import { useFo } from "./ctx";
import { NumInput, TextInput } from "./inputs";
import { CARD, Details, EmptyRow, Kpi, MonthHead, Money, Notice, Pct, Section, TableWrap, TD, TD_NUM, TH, monthLabel } from "./ui";
import { INPUT_CLASS_INLINE } from "@/lib/ui-classes";

type SettingsUpdate = (fn: (s: FoSettings) => FoSettings) => void;

// ---------------------------------------------------------------------
// 6. Technical services & project profitability
// ---------------------------------------------------------------------
export function TechnicalProfitability({ d }: { d: ReportData }) {
  const { t, mode, intl } = useFo();
  const yachtOk = (y: string | null) => !d.controls.yacht || normName(y) === normName(d.controls.yacht);
  const projects = d.histProjects;
  const counted = projects.filter((p) => p.countsInProfit);
  const price = sum(counted.map((p) => p.price));
  const cost = sum(counted.map((p) => p.cost));
  const gp = round2(price - cost);
  const reimb = sum(projects.filter((p) => !p.countsInProfit).map((p) => p.cost));
  const received = sum(projects.map((p) => p.received));
  const outstanding = sum(projects.map((p) => p.outstanding));
  const months = yearMonths(d.histYear).map((m) => {
    const ev = d.events.filter((e) => e.month === m && yachtOk(e.yacht));
    const rev = sum(ev.filter((e) => e.line === "rev_technical" || e.line === "rev_project").map((e) => e.amount));
    const dc = sum(ev.filter((e) => e.line === "dc_technical" || e.line === "dc_project").map((e) => e.amount));
    return { month: m, rev, dc, gp: round2(rev - dc), margin: rev > 0 ? round2(((rev - dc) / rev) * 100) : null };
  });
  const statusLabel = (s: string) => t(`pay_${s}` as "pay_paid");
  return (
    <Section id="technical" title={t("sec_technical")} subtitle={t("technical_subtitle")}>
      <Notice>{t("technical_rules")}</Notice>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi label={t("client_price_ex_vat")} value={formatCurrency(price)} tag="actual" sub={`${counted.length} ${t("marked_up_items")}`} />
        <Kpi label={t("supplier_cost_ex_vat")} value={formatCurrency(cost)} tag="actual" />
        <Kpi label={t("gross_profit")} value={formatCurrency(gp)} tag="actual" tone={gp >= 0 ? "positive" : "negative"} sub={price > 0 ? `${t("gross_margin")}: ${((gp / price) * 100).toFixed(1)}%` : undefined} />
        <Kpi label={t("reimbursements_at_cost")} value={formatCurrency(reimb)} tag="actual" sub={t("no_profit_recognised")} />
        <Kpi label={t("amount_received")} value={formatCurrency(received)} tag="actual" />
        <Kpi label={t("outstanding_client")} value={formatCurrency(outstanding)} tag="actual" />
      </div>
      {d.controls.yacht && <Notice>{t("filtered_yacht", { yacht: d.controls.yacht })}</Notice>}

      <h3 className="text-sm font-semibold text-fleet-navy">{t("monthly_profitability")} ({d.histYear})</h3>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("month")}</th>
              <th className={`${TH} text-end`}>{t("client_price_ex_vat")}</th>
              <th className={`${TH} text-end`}>{t("supplier_cost_ex_vat")}</th>
              <th className={`${TH} text-end`}>{t("gross_profit")}</th>
              <th className={`${TH} text-end`}>{t("gross_margin")}</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td className={TD}>{monthLabel(m.month, intl, true)}</td>
                <td className={TD_NUM}><Money v={m.rev} /></td>
                <td className={TD_NUM}><Money v={m.dc} /></td>
                <td className={`${TD_NUM} font-semibold`}><Money v={m.gp} /></td>
                <td className={TD_NUM}><Pct v={m.margin} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-fleet-navy">{t("profitability_by_yacht")}</h3>
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>{t("yacht")}</th>
                  <th className={`${TH} text-end`}>{t("client_price_ex_vat")}</th>
                  <th className={`${TH} text-end`}>{t("gross_profit")}</th>
                  <th className={`${TH} text-end`}>{t("gross_margin")}</th>
                  <th className={`${TH} text-end`}>{t("outstanding")}</th>
                </tr>
              </thead>
              <tbody>
                {d.yachtProfit.map((y) => (
                  <tr key={y.yacht}>
                    <td className={`${TD} font-semibold text-fleet-navy`}>{y.yacht}</td>
                    <td className={TD_NUM}><Money v={y.price} /></td>
                    <td className={TD_NUM}><Money v={y.grossProfit} /></td>
                    <td className={TD_NUM}><Pct v={y.marginPct} /></td>
                    <td className={TD_NUM}><Money v={y.outstanding} /></td>
                  </tr>
                ))}
                {d.yachtProfit.length === 0 && <EmptyRow cols={5}>{t("no_data")}</EmptyRow>}
              </tbody>
            </table>
          </TableWrap>
        </div>
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_tech_by_yacht")}</h3>
          <HBarChart data={d.yachtProfit.filter((y) => y.grossProfit !== 0).map((y) => ({ name: y.yacht, value: y.grossProfit }))} />
        </div>
      </div>

      {mode === "internal" && (
        <Details summary={t("project_detail", { n: projects.length })} defaultOpen>
          <table className="w-full min-w-[1100px]">
            <thead>
              <tr>
                <th className={TH}>{t("date")}</th>
                <th className={TH}>{t("yacht")}</th>
                <th className={TH}>{t("service_description")}</th>
                <th className={TH}>{t("supplier")}</th>
                <th className={`${TH} text-end`}>{t("supplier_cost_ex_vat")}</th>
                <th className={`${TH} text-end`}>{t("client_price_ex_vat")}</th>
                <th className={`${TH} text-end`}>{t("amount_received")}</th>
                <th className={`${TH} text-end`}>{t("outstanding")}</th>
                <th className={`${TH} text-end`}>{t("gross_profit")}</th>
                <th className={`${TH} text-end`}>{t("gross_margin")}</th>
                <th className={`${TH} text-end`}>{t("markup")}</th>
                <th className={TH}>{t("payment_status")}</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} className={p.flags.some((f) => f.severity === "warning") ? "bg-fleet-amber/10" : ""}>
                  <td className={TD}>{p.date ? formatDateDisplay(p.date) : <span className="text-fleet-amber-text">{t("missing")}</span>}</td>
                  <td className={`${TD} font-semibold`}>{p.yacht}</td>
                  <td className={`${TD} max-w-64`}>
                    {p.description}
                    {p.clientInvoice && <div className="text-3xs text-fleet-ink">{t("client_invoice")}: {p.clientInvoice}</div>}
                    {p.isReimbursement && <div className="text-3xs text-fleet-ink">{t("reimbursement_note")}</div>}
                  </td>
                  <td className={TD}>{p.supplier ?? p.supplierRef ?? "-"}</td>
                  <td className={TD_NUM}><Money v={p.cost} /></td>
                  <td className={TD_NUM}><Money v={p.price} /></td>
                  <td className={TD_NUM}><Money v={p.received} /></td>
                  <td className={TD_NUM}><Money v={p.outstanding} /></td>
                  <td className={TD_NUM}><Money v={p.grossProfit} /></td>
                  <td className={TD_NUM}><Pct v={p.marginPct} /></td>
                  <td className={TD_NUM}><Pct v={p.markupPct} /></td>
                  <td className={TD}>{statusLabel(p.status)}</td>
                </tr>
              ))}
              {projects.length === 0 && <EmptyRow cols={12}>{t("no_data")}</EmptyRow>}
            </tbody>
          </table>
        </Details>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------
// 7. Payroll & employee costs
// ---------------------------------------------------------------------
export function PayrollSection({ d, model, settings, update }: { d: ReportData; model: Model; settings: FoSettings; update: SettingsUpdate }) {
  const { t, mode, intl } = useFo();
  const p = d.payroll;
  const efkaMonthly = d.kpis.efkaMonthly;
  const setPayroll = (patch: Partial<FoSettings["payroll"]>) => update((s) => ({ ...s, payroll: { ...s.payroll, ...patch } }));
  const total = round2(p.employeesInclBonusMonthly + p.edenTsafrirMonthly);
  const slices = [
    { name: t("employee_base"), value: p.baseMonthly },
    { name: t("employee_bonus_provision"), value: p.bonusMonthly },
    { name: t("eden_tsafrir"), value: p.edenTsafrirMonthly },
    { name: t("efka"), value: efkaMonthly },
  ];
  const provisionYtd = round2((p.bonusMonthly * d.payrollByEmployment.filter((m) => m.status === "actual").length));
  const bonusPaid = round2(d.payrollByPayment.reduce((s, m) => s + m.bonus, 0));
  return (
    <Section id="payroll" title={t("sec_payroll")} subtitle={t("payroll_subtitle")}>
      <h3 className="text-sm font-semibold text-fleet-navy">{t("payroll_normalised")} <span className="font-normal text-fleet-ink">({t("tag_estimate")})</span></h3>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("description")}</th>
              <th className={`${TH} text-end`}>{t("monthly")}</th>
              <th className={`${TH} text-end`}>{t("annual")}</th>
            </tr>
          </thead>
          <tbody>
            <tr><td className={TD}>{t("employee_base")}</td><td className={TD_NUM}><Money v={p.baseMonthly} /></td><td className={TD_NUM}><Money v={p.baseAnnual} /></td></tr>
            <tr><td className={TD}>{t("employee_bonus_provision")}</td><td className={TD_NUM}><Money v={p.bonusMonthly} /></td><td className={TD_NUM}><Money v={p.bonusAnnual} /></td></tr>
            <tr className="font-semibold"><td className={TD}>{t("employees_incl_bonus")}</td><td className={TD_NUM}><Money v={p.employeesInclBonusMonthly} /></td><td className={TD_NUM}><Money v={p.employeesInclBonusAnnual} /></td></tr>
            <tr><td className={TD}>{t("eden_tsafrir")}</td><td className={TD_NUM}><Money v={p.edenTsafrirMonthly} /></td><td className={TD_NUM}><Money v={p.edenTsafrirAnnual} /></td></tr>
            <tr className="bg-fleet-highlight font-semibold"><td className={TD}>{t("total_remuneration")}</td><td className={TD_NUM}><Money v={total} /></td><td className={TD_NUM}><Money v={round2(p.employeesInclBonusAnnual + p.edenTsafrirAnnual)} /></td></tr>
            <tr><td className={TD}>{t("efka")} <span className="text-3xs text-fleet-ink">({t("from_expenses_avg")})</span></td><td className={TD_NUM}><Money v={efkaMonthly} /></td><td className={TD_NUM}><Money v={round2(efkaMonthly * 12)} /></td></tr>
            <tr className="bg-fleet-highlight font-semibold"><td className={TD}>{t("total_payroll_cost")}</td><td className={TD_NUM}><Money v={round2(total + efkaMonthly)} /></td><td className={TD_NUM}><Money v={round2((total + efkaMonthly) * 12)} /></td></tr>
          </tbody>
        </table>
      </TableWrap>
      <Notice>{t("payroll_no_double_count")}</Notice>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_payroll")}</h3>
          <DonutChart data={slices} />
        </div>
        {mode === "internal" && (
          <div className={`${CARD} flex flex-col gap-2 p-3 print:hidden`}>
            <h3 className="text-sm font-semibold text-fleet-navy">{t("payroll_assumptions")}</h3>
            <label className="flex items-center justify-between gap-2 text-sm">{t("christmas_months")}<NumInput value={settings.payroll.christmasMonths} step={0.5} onChange={(v) => setPayroll({ christmasMonths: v ?? 0 })} width="w-20" /></label>
            <label className="flex items-center justify-between gap-2 text-sm">{t("easter_months")}<NumInput value={settings.payroll.easterMonths} step={0.5} onChange={(v) => setPayroll({ easterMonths: v ?? 0 })} width="w-20" /></label>
            <label className="flex items-center justify-between gap-2 text-sm">{t("august_months")}<NumInput value={settings.payroll.augustMonths} step={0.5} onChange={(v) => setPayroll({ augustMonths: v ?? 0 })} width="w-20" /></label>
            <label className="flex items-center justify-between gap-2 text-sm">{t("eden_tsafrir_monthly")}<NumInput value={settings.payroll.edenTsafrirMonthly} step={100} onChange={(v) => setPayroll({ edenTsafrirMonthly: v ?? 0 })} /></label>
            <label className="flex items-center justify-between gap-2 text-sm">{t("eden_tsafrir_bonus")}<NumInput value={settings.payroll.edenTsafrirMonthlyBonusProvision} step={50} onChange={(v) => setPayroll({ edenTsafrirMonthlyBonusProvision: v ?? 0 })} /></label>
            <label className="flex items-center justify-between gap-2 text-sm">{t("bonus_employer_rate")}<NumInput value={settings.payroll.bonusEmployerRatePct} step={0.5} onChange={(v) => setPayroll({ bonusEmployerRatePct: v ?? 0 })} width="w-20" suffix="%" /></label>
            <label className="flex items-center justify-between gap-2 text-sm">{t("eden_tsafrir_aliases")}
              <input value={settings.payroll.edenTsafrirAliases.join(", ")} onChange={(e) => setPayroll({ edenTsafrirAliases: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} className={`${INPUT_CLASS_INLINE} w-48`} />
            </label>
          </div>
        )}
      </div>

      {mode === "internal" && (
        <>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("employee_salaries")}</h3>
          <TableWrap>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={TH}>{t("employee")}</th>
                  <th className={`${TH} text-end`}>{t("monthly_salary")}</th>
                  <th className={`${TH} text-end`}>{t("annual_base")}</th>
                  <th className={`${TH} text-end`}>{t("christmas")}</th>
                  <th className={`${TH} text-end`}>{t("easter")}</th>
                  <th className={`${TH} text-end`}>{t("august")}</th>
                  <th className={`${TH} text-end`}>{t("annual_incl_bonus")}</th>
                </tr>
              </thead>
              <tbody>
                {p.perEmployee.map((e) => (
                  <tr key={e.id}>
                    <td className={`${TD} font-semibold`}>
                      <TextInput value={e.name} onChange={(v) => update((s) => ({ ...s, payroll: { ...s.payroll, employees: s.payroll.employees.map((x) => (x.id === e.id ? { ...x, name: v } : x)) } }))} />
                    </td>
                    <td className={TD_NUM}><NumInput value={e.monthly} step={50} onChange={(v) => update((s) => ({ ...s, payroll: { ...s.payroll, employees: s.payroll.employees.map((x) => (x.id === e.id ? { ...x, monthlySalary: v ?? 0 } : x)) } }))} /></td>
                    <td className={TD_NUM}><Money v={e.annualBase} /></td>
                    <td className={TD_NUM}><Money v={e.christmas} /></td>
                    <td className={TD_NUM}><Money v={e.easter} /></td>
                    <td className={TD_NUM}><Money v={e.august} /></td>
                    <td className={`${TD_NUM} font-semibold`}><Money v={e.annualInclBonus} /></td>
                  </tr>
                ))}
                <tr className="bg-fleet-highlight font-semibold">
                  <td className={TD}>{t("total")}</td>
                  <td className={TD_NUM}><Money v={p.baseMonthly} /></td>
                  <td className={TD_NUM}><Money v={p.baseAnnual} /></td>
                  <td className={TD_NUM}><Money v={sum(p.perEmployee.map((e) => e.christmas))} /></td>
                  <td className={TD_NUM}><Money v={sum(p.perEmployee.map((e) => e.easter))} /></td>
                  <td className={TD_NUM}><Money v={sum(p.perEmployee.map((e) => e.august))} /></td>
                  <td className={TD_NUM}><Money v={p.employeesInclBonusAnnual} /></td>
                </tr>
              </tbody>
            </table>
          </TableWrap>
          <button type="button" className="self-start text-xs font-semibold text-fleet-navy underline print:hidden" onClick={() => update((s) => ({ ...s, payroll: { ...s.payroll, employees: [...s.payroll.employees, { id: `e-${Date.now()}`, name: "", monthlySalary: 0 }] } }))}>
            + {t("add_employee")}
          </button>

          <PayrollActualTable title={t("payroll_actual_by_payment")} rows={d.payrollByPayment} />
          <PayrollActualTable title={t("payroll_actual_by_employment")} rows={d.payrollByEmployment} />
          <Notice>{t("bonus_reconcile", { paid: formatCurrency(bonusPaid), provision: formatCurrency(provisionYtd), year: d.histYear })}</Notice>
          {d.payrollByPerson.length > 0 && (
            <Details summary={t("payroll_by_person", { year: d.histYear })}>
              <table className="w-full">
                <tbody>
                  {d.payrollByPerson.map((x) => (
                    <tr key={x.name}><td className={TD}>{x.name}</td><td className={TD_NUM}><Money v={x.amount} /></td></tr>
                  ))}
                </tbody>
              </table>
            </Details>
          )}
        </>
      )}
      {void intl}
      {void payrollNormalised}
      {void model}
    </Section>
  );
}

function PayrollActualTable({ title, rows }: { title: string; rows: ReportData["payrollByPayment"] }) {
  const { t } = useFo();
  const tot = (k: "employees" | "bonus" | "edenTsafrir" | "efka" | "total") => sum(rows.map((r) => r[k]));
  return (
    <>
      <h3 className="text-sm font-semibold text-fleet-navy">{title} <span className="font-normal text-fleet-ink">({t("tag_actual")})</span></h3>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("description")}</th>
              {rows.map((r) => <MonthHead key={r.month} month={r.month} status={r.status} />)}
              <th className={`${TH} text-end`}>{t("total")}</th>
            </tr>
          </thead>
          <tbody>
            {([["employees", "employee_base"], ["bonus", "employee_bonus_paid"], ["edenTsafrir", "eden_tsafrir"], ["efka", "efka"], ["total", "total"]] as const).map(([k, label]) => (
              <tr key={k} className={k === "total" ? "bg-fleet-highlight font-semibold" : ""}>
                <td className={TD}>{t(label)}</td>
                {rows.map((r) => <td key={r.month} className={TD_NUM}>{r[k] ? <Money v={r[k]} /> : <span className="text-fleet-ink">-</span>}</td>)}
                <td className={TD_NUM}><Money v={tot(k)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
    </>
  );
}

// ---------------------------------------------------------------------
// 8. Operating expenses
// ---------------------------------------------------------------------
export function OperatingExpenses({ d, model, settings, update }: { d: ReportData; model: Model; settings: FoSettings; update: SettingsUpdate }) {
  const { t, mode, intl } = useFo();
  const ox = d.opex;
  const months = yearMonths(d.histYear);
  const rows = ox.rows.filter((r) => (!d.controls.expCat || d.controls.expCat === r.key) && (r.total !== 0 || !d.controls.expCat));
  const visible = rows.filter((r) => r.total !== 0);
  const monthTotals = months.map((m) => sum(visible.map((r) => r.months[m] ?? 0)));
  const donut = topSlices(visible.map((r) => ({ name: t(`opex_${r.key}` as "opex_office_rent"), value: r.total })), 9, t("other_word"));
  const stacked = months.map((m) => {
    const o: Record<string, string | number> = { name: monthLabel(m, intl) };
    for (const g of ["office", "vehicle", "professional", "marketing_travel", "other"] as const) {
      o[g] = sum(visible.filter((r) => groupOf(r.key) === g).map((r) => r.months[m] ?? 0));
    }
    return o;
  });
  const [onlyReview, setOnlyReview] = useState(true);
  const reviewRows = model.expenses.filter((e) => e.row.expense_date?.startsWith(`${d.histYear}-`) && e.kind !== "excluded" || e.overridden).filter((e) => (onlyReview ? e.needsReview || e.overridden : true));
  return (
    <Section id="opex" title={t("sec_opex")} subtitle={`${t("year_word")} ${d.histYear} - ${ox.monthsCounted} ${t("complete_months")}`}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Kpi label={t("annual_expenses")} value={formatCurrency(ox.total)} tag="actual" sub={ox.monthsCounted < 12 ? t("year_to_date") : undefined} />
        <Kpi label={t("avg_monthly_expenses")} value={formatCurrency(ox.average)} tag="actual" />
        <Kpi label={t("nature_fixed")} value={formatCurrency(ox.fixed)} tag="actual" />
        <Kpi label={t("nature_variable")} value={formatCurrency(ox.variable)} tag="actual" />
        <Kpi label={t("nature_one_off")} value={formatCurrency(ox.oneOff)} tag="actual" />
      </div>
      <TableWrap>
        <table className="w-full">
          <thead>
            <tr>
              <th className={TH}>{t("category")}</th>
              <th className={TH}>{t("nature")}</th>
              {months.map((m) => <MonthHead key={m} month={m} />)}
              <th className={`${TH} text-end`}>{t("average")}</th>
              <th className={`${TH} text-end`}>{t("annual")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.key}>
                <td className={`${TD} font-semibold text-fleet-navy`}>{t(`opex_${r.key}` as "opex_office_rent")}{r.needsReview > 0 && <span className="ms-1 text-3xs text-fleet-amber-text">({r.needsReview} {t("needs_review")})</span>}</td>
                <td className={TD}>{t(`nature_${r.nature}` as "nature_fixed")}</td>
                {months.map((m) => <td key={m} className={TD_NUM}>{r.months[m] ? <Money v={r.months[m]} /> : <span className="text-fleet-ink">-</span>}</td>)}
                <td className={TD_NUM}><Money v={r.average} /></td>
                <td className={`${TD_NUM} font-semibold`}><Money v={r.total} /></td>
              </tr>
            ))}
            {visible.length === 0 && <EmptyRow cols={months.length + 4}>{t("no_data")}</EmptyRow>}
          </tbody>
          <tfoot>
            <tr className="bg-fleet-highlight font-semibold">
              <td className={TD} colSpan={2}>{t("total_opex")}</td>
              {monthTotals.map((v, i) => <td key={months[i]} className={TD_NUM}><Money v={v} /></td>)}
              <td className={TD_NUM}><Money v={ox.average} /></td>
              <td className={TD_NUM}><Money v={ox.total} /></td>
            </tr>
          </tfoot>
        </table>
      </TableWrap>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_opex_category")}</h3>
          <DonutChart data={donut} />
        </div>
        <div className={`${CARD} flex flex-col gap-2 p-3`}>
          <h3 className="text-sm font-semibold text-fleet-navy">{t("chart_opex_month")}</h3>
          <BarsChart
            data={stacked}
            xKey="name"
            stacked
            series={(["office", "vehicle", "professional", "marketing_travel", "other"] as const).map((g, i) => ({ key: g, label: t(`group_${g}` as "group_office"), color: ["var(--color-fleet-navy)", "var(--color-fleet-brass)", "var(--color-fleet-moss)", "var(--color-fleet-coral)", "var(--color-fleet-amber)"][i] }))}
          />
        </div>
      </div>
      <h3 className="text-sm font-semibold text-fleet-navy">{t("excluded_from_opex")}</h3>
      <TableWrap>
        <table className="w-full">
          <tbody>
            {([["behalfPayments", "ex_behalf"], ["clientCosts", "ex_client_costs"], ["payroll", "ex_payroll"], ["efka", "efka"], ["corporateTax", "ex_corporate_tax"], ["vat", "ex_vat"], ["other", "ex_other"]] as const).map(([k, label]) => (
              <tr key={k}><td className={TD}>{t(label)}</td><td className={TD_NUM}><Money v={ox.excluded[k]} /></td></tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      {mode === "internal" && (
        <Details summary={t("classification_review")}>
          <label className="mb-2 flex items-center gap-2 text-xs">
            <input type="checkbox" checked={onlyReview} onChange={(e) => setOnlyReview(e.target.checked)} /> {t("only_needing_review")}
          </label>
          <p className="mb-2 text-xs text-fleet-ink">{t("override_note")}</p>
          <table className="w-full">
            <thead>
              <tr><th className={TH}>{t("date")}</th><th className={TH}>{t("description")}</th><th className={`${TH} text-end`}>{t("amount")}</th><th className={TH}>{t("recorded_as")}</th><th className={TH}>{t("report_class")}</th></tr>
            </thead>
            <tbody>
              {reviewRows.slice(0, 300).map((e) => (
                <tr key={e.row.id} className={e.needsReview ? "bg-fleet-amber/10" : ""}>
                  <td className={TD}>{e.row.expense_date ? formatDateDisplay(e.row.expense_date) : "-"}</td>
                  <td className={`${TD} max-w-72 truncate`}>{e.row.description}{e.reviewReason && <div className="text-3xs text-fleet-amber-text">{e.reviewReason}</div>}</td>
                  <td className={TD_NUM}><Money v={e.row.amount} /></td>
                  <td className={TD}>{e.row.category ?? "-"}{e.row.subcategory ? ` / ${e.row.subcategory}` : ""}</td>
                  <td className={TD}>
                    <select
                      value={settings.expenseOverrides[e.row.id] ?? ""}
                      onChange={(ev) => {
                        const v = ev.target.value as ExpenseOverrideKey | "";
                        update((s) => {
                          const next = { ...s.expenseOverrides };
                          if (v) next[e.row.id] = v;
                          else delete next[e.row.id];
                          return { ...s, expenseOverrides: next };
                        });
                      }}
                      className={INPUT_CLASS_INLINE}
                    >
                      <option value="">{t("auto")}: {e.kind === "opex" ? t(`opex_${e.opexKey}` as "opex_office_rent") : e.kind}</option>
                      {OPEX_KEYS.map((k) => <option key={k} value={k}>{t(`opex_${k}` as "opex_office_rent")}</option>)}
                      <option value="client_project">{t("ov_client_project")}</option>
                      <option value="direct_cost">{t("ov_direct_cost")}</option>
                      <option value="excluded">{t("ov_excluded")}</option>
                    </select>
                  </td>
                </tr>
              ))}
              {reviewRows.length === 0 && <EmptyRow cols={5}>{t("nothing_to_review")}</EmptyRow>}
            </tbody>
          </table>
        </Details>
      )}
    </Section>
  );
}

import { OPEX_GROUP } from "@/lib/mys-fo/types";
const groupOf = (k: OpexKey) => OPEX_GROUP[k];
