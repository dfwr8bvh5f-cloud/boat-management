"use client";

import { useMemo, useState } from "react";
import { FileDown, FileSpreadsheet, Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import type { Locale } from "@/lib/i18n/dictionaries";
import { formatDateDisplay } from "@/lib/date-format";
import { buildModel, yearsInData } from "@/lib/mys-fo/engine";
import { downloadFinancialOverviewXlsx } from "@/lib/mys-fo/export";
import { buildReportData, type Controls } from "@/lib/mys-fo/report";
import { useFoSettings } from "@/lib/mys-fo/settings-store";
import type { FoData, ScenarioKey } from "@/lib/mys-fo/types";
import { OPEX_KEYS } from "@/lib/mys-fo/types";
import { INPUT_CLASS_INLINE } from "@/lib/ui-classes";
import { FoProvider, useFo, type ReportMode } from "./ctx";
import { MonthInput } from "./inputs";
import { ExecutiveSummary, FinancialPosition, ManagementGuarding, RevenueByYacht, SupplierCommissions } from "./sections-a";
import { OperatingExpenses, PayrollSection, TechnicalProfitability } from "./sections-b";
import { CashFlowSection, ClientRelationships, ForecastSection, GrowthScenarios, HistoricalData, ProfitAndLoss, Reconciliation } from "./sections-c";
import { Notice } from "./ui";
import type { LabelKey } from "@/lib/mys-fo/labels";

export function MysFinancialOverview({ data, locale }: { data: FoData; locale: Locale }) {
  const [mode, setMode] = useState<ReportMode>("internal");
  return (
    <FoProvider locale={locale} mode={mode}>
      <Inner data={data} mode={mode} setMode={setMode} />
    </FoProvider>
  );
}

const SEL = `${INPUT_CLASS_INLINE} print:hidden`;

function Inner({ data, mode, setMode }: { data: FoData; mode: ReportMode; setMode: (m: ReportMode) => void }) {
  const { t, locale } = useFo();
  const { settings, update, reset, hydrated } = useFoSettings();
  const currentYear = Number(data.today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [basis, setBasis] = useState<Controls["basis"]>("accrual");
  const [pnlView, setPnlView] = useState<Controls["pnlView"]>("actual");
  const [granularity, setGranularity] = useState<Controls["granularity"]>("monthly");
  const [yacht, setYacht] = useState("");
  const [revCat, setRevCat] = useState("");
  const [expCat, setExpCat] = useState("");
  const [scenario, setScenario] = useState<ScenarioKey>("base");
  const [exporting, setExporting] = useState(false);

  const model = useMemo(() => buildModel(data, settings), [data, settings]);
  const forecastYear = year > currentYear;
  const controls: Controls = {
    year,
    basis,
    pnlView: forecastYear ? "normalised" : pnlView,
    granularity,
    rangeFrom: range?.from ?? `${year}-01`,
    rangeTo: range?.to ?? `${year}-12`,
    yacht,
    revCat,
    expCat,
    scenario,
  };
  const d = useMemo(() => buildReportData(model, controls), [model, year, basis, pnlView, granularity, range, yacht, revCat, expCat, scenario]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hydrated) return <div className="skeleton-block h-96 w-full rounded-xl" />;

  const years = [...new Set([2025, 2026, 2027, ...yearsInData(model), currentYear])].sort();
  const warnings = model.flags.filter((f) => f.severity === "warning").length;
  const partner = mode === "partner";
  const fileBase = `MYS-Financial-Overview-${partner ? "Partner" : "Internal"}-${data.today}`;

  const runExport = async () => {
    setExporting(true);
    try {
      await downloadFinancialOverviewXlsx(d, model, t, mode, `${fileBase}.xlsx`);
    } catch (e) {
      console.error("Financial Overview: Excel export failed", e);
    } finally {
      setExporting(false);
    }
  };
  // The browser print engine renders Hebrew/Greek and RTL correctly (same
  // approach as downloadPdf) - "Save as PDF" in the print dialog produces the
  // PDF; the document title becomes the suggested file name.
  const printAs = (title: string) => {
    const prev = document.title;
    document.title = title;
    const restore = () => {
      document.title = prev;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    window.print();
  };

  return (
    <div className="flex flex-col gap-6" dir={locale === "he" ? "rtl" : "ltr"}>
      <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <PageHeader
        title={t("report_title")}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Button variant="secondary" size="compact" onClick={() => printAs(`${fileBase}.pdf`)}>
              <FileDown /> {t("export_pdf")}
            </Button>
            <Button variant="secondary" size="compact" onClick={runExport} loading={exporting}>
              <FileSpreadsheet /> {t("export_excel")}
            </Button>
            <Button variant="secondary" size="compact" onClick={() => window.print()}>
              <Printer /> {t("export_print")}
            </Button>
          </div>
        }
      />

      <div className="hidden flex-col gap-1 border-b border-fleet-border pb-3 text-xs text-fleet-ink print:flex">
        <div>{t("report_date")}: {formatDateDisplay(data.today)} - {partner ? t("mode_partner") : t("mode_internal")} - {t(basis === "accrual" ? "basis_accrual" : "basis_cash")}</div>
        <div>{t("print_disclaimer")}</div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-fleet-border bg-white p-3 shadow-sm print:hidden">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t("report_mode")}>
            <div className="inline-flex overflow-hidden rounded-lg border border-fleet-border">
              {(["internal", "partner"] as const).map((m) => (
                <button key={m} type="button" onClick={() => setMode(m)} className={`px-3 py-1.5 text-xs font-semibold ${mode === m ? "bg-fleet-navy text-white" : "text-fleet-ink hover:bg-fleet-paper"}`}>
                  {t(m === "internal" ? "mode_internal" : "mode_partner")}
                </button>
              ))}
            </div>
          </Field>
          <Field label={t("year_mode")}>
            <select className={SEL} value={year} onChange={(e) => { setYear(Number(e.target.value)); setRange(null); }}>
              {years.map((y) => <option key={y} value={y}>{y} - {y > currentYear ? t("forecast_word") : t("actual_word")}</option>)}
            </select>
          </Field>
          <Field label={t("view")}>
            <select className={SEL} value={granularity} onChange={(e) => setGranularity(e.target.value as Controls["granularity"])}>
              <option value="monthly">{t("view_monthly")}</option>
              <option value="annual">{t("view_annual")}</option>
            </select>
          </Field>
          <Field label={t("reporting_basis")}>
            <select className={SEL} value={basis} onChange={(e) => setBasis(e.target.value as Controls["basis"])}>
              <option value="accrual">{t("basis_accrual")}</option>
              <option value="cash">{t("basis_cash")}</option>
            </select>
          </Field>
          <Field label={t("pnl_view")}>
            <select className={SEL} value={forecastYear ? "normalised" : pnlView} disabled={forecastYear} onChange={(e) => setPnlView(e.target.value as Controls["pnlView"])}>
              <option value="actual">{t("pnl_actual")}</option>
              <option value="normalised">{t("pnl_normalised")}</option>
            </select>
          </Field>
          {forecastYear && (
            <Field label={t("scenario")}>
              <select className={SEL} value={scenario} onChange={(e) => setScenario(e.target.value as ScenarioKey)}>
                {(["conservative", "base", "growth"] as const).map((k) => <option key={k} value={k}>{t(`sc_${k}` as LabelKey)}</option>)}
              </select>
            </Field>
          )}
          <Field label={t("date_range")}>
            <div className="flex items-center gap-1">
              <MonthInput value={controls.rangeFrom} onChange={(v) => setRange({ from: v, to: controls.rangeTo })} />
              <span className="text-fleet-ink">-</span>
              <MonthInput value={controls.rangeTo} onChange={(v) => setRange({ from: controls.rangeFrom, to: v })} />
            </div>
          </Field>
        </div>
        <div className="flex flex-wrap items-end gap-3 border-t border-fleet-border pt-3">
          <Field label={t("filter_yacht")}>
            <select className={SEL} value={yacht} onChange={(e) => setYacht(e.target.value)}>
              <option value="">{t("all_word")}</option>
              {d.yachtOptions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </Field>
          <Field label={t("filter_revenue")}>
            <select className={SEL} value={revCat} onChange={(e) => setRevCat(e.target.value)}>
              <option value="">{t("all_word")}</option>
              {["rev_management", "rev_guarding", "rev_commissions", "rev_technical", "rev_project", "rev_charter", "rev_storage", "rev_other"].map((k) => <option key={k} value={k}>{t(`line_${k}` as LabelKey)}</option>)}
            </select>
          </Field>
          <Field label={t("filter_expense")}>
            <select className={SEL} value={expCat} onChange={(e) => setExpCat(e.target.value)}>
              <option value="">{t("all_word")}</option>
              {OPEX_KEYS.map((k) => <option key={k} value={k}>{t(`opex_${k}` as LabelKey)}</option>)}
            </select>
          </Field>
          {mode === "internal" && (
            <>
              <Field label={t("recurring_from")}>
                <MonthInput value={settings.recurringFrom} onChange={(v) => update((s) => ({ ...s, recurringFrom: v }))} />
              </Field>
              <Button variant="secondary" size="compact" onClick={() => { if (window.confirm(t("reset_confirm"))) reset(); }}>
                <RotateCcw /> {t("reset_assumptions")}
              </Button>
            </>
          )}
        </div>
        {mode === "internal" && <p className="text-xs text-fleet-ink">{t("assumptions_storage_note")}</p>}
      </div>

      {mode === "internal" && warnings > 0 && (
        <Notice tone="warning">
          {t("review_banner", { n: warnings })} <a href="#reconciliation" className="font-semibold underline">{t("sec_reconciliation")}</a>
        </Notice>
      )}
      {d.currentYear < year && <Notice>{t("hist_sections_note", { year: d.histYear })}</Notice>}

      <ExecutiveSummary d={d} model={model} />
      <FinancialPosition d={d} settings={settings} update={update} />
      <ManagementGuarding d={d} model={model} settings={settings} update={update} />
      <RevenueByYacht d={d} />
      <SupplierCommissions d={d} model={model} />
      <TechnicalProfitability d={d} />
      <PayrollSection d={d} model={model} settings={settings} update={update} />
      <OperatingExpenses d={d} model={model} settings={settings} update={update} />
      <ProfitAndLoss d={d} model={model} />
      <CashFlowSection d={d} />
      <ClientRelationships d={d} model={model} settings={settings} />
      <ForecastSection d={d} model={model} settings={settings} update={update} />
      <GrowthScenarios d={d} settings={settings} update={update} />
      <HistoricalData d={d} model={model} settings={settings} update={update} />
      <Reconciliation model={model} settings={settings} update={update} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-3xs font-medium tracking-wide text-fleet-ink uppercase">
      {label}
      {children}
    </label>
  );
}
