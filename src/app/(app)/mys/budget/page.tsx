import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft, ChevronRight, ReceiptEuro, Target, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { BudgetColumnHeader, BudgetFigures, BUDGET_ROW_GRID } from "@/components/budget-figures";
import { MysBudgetCategoryCard } from "@/components/mys-budget-category-card";
import { MysBudgetCopyButton } from "@/components/mys-budget-copy-button";
import { MysBudgetIncomeCard } from "@/components/mys-budget-income-card";
import { MysBudgetReportExport } from "@/components/mys-budget-report-export";
import { MysBudgetTargets } from "@/components/mys-budget-targets";
import { getMysExpenseCategoryLabels, getMysSubcategoryLabels, MYS_EXPENSE_CATEGORIES, MYS_SUBCATEGORIES_BY_CATEGORY } from "@/lib/labels";
import { ALL_MONTHS, behalfPlan, commissionByMonth, incomeAnnual, incomeByMonth, plannedByMonth, sumAnnual, sumByMonth } from "@/lib/mys-budget";
import { formatCurrency, round2 } from "@/lib/money";
import { getTranslator } from "@/lib/i18n/locale";
import type { MysBudgetIncomeLine, MysBudgetLine, MysExpenseCategory } from "@/lib/types/database";

type PaidCommissionRow = { commission_amount: number; paid_date: string | null };
type RecordedIncomeRow = { amount: number };
type ActualRow = { category: MysExpenseCategory | null; amount: number; expense_date: string | null; client_price: number | null };

// MYS company budget for one year: planned lines by MYS expense category vs
// what mys_expenses actually recorded. Behalf payments (boat_payment) are
// pass-through costs billed to clients, so they sit in their own section and
// never count toward the operating total.
export default async function MysBudgetPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { year: yearParam } = await searchParams;
  const requested = Number(yearParam);
  // Default: 2027, the year being planned; ?year= switches.
  const year = Number.isInteger(requested) && requested >= 2000 && requested <= 2100 ? requested : 2027;
  const { t, locale } = await getTranslator();
  const categoryLabels = getMysExpenseCategoryLabels(locale);
  const subcatLabels = getMysSubcategoryLabels(locale);

  const supabase = await createClient();
  const [{ data: lineRows, error: linesError }, { data: incomeRows, error: incomeError }, { data: prevYearRows }, actuals, paidCommissions, recordedIncome] = await Promise.all([
    supabase.from("mys_budget_lines").select("*").eq("year", year).order("created_at"),
    supabase.from("mys_budget_income_lines").select("*").eq("year", year).order("created_at"),
    supabase.from("mys_budget_lines").select("id").eq("year", year - 1).limit(1),
    fetchAllRows<ActualRow>((from, to) =>
      supabase
        .from("mys_expenses")
        .select("category, amount, expense_date, client_price")
        .gte("expense_date", `${year}-01-01`)
        .lte("expense_date", `${year}-12-31`)
        .range(from, to)
    ),
    // Collected supplier commissions (excl. VAT): only rows marked paid with a paid date, so nothing is guessed into a month.
    fetchAllRows<PaidCommissionRow>((from, to) =>
      supabase
        .from("mys_supplier_commissions")
        .select("commission_amount, paid_date")
        .eq("status", "paid")
        .gte("paid_date", `${year}-01-01`)
        .lte("paid_date", `${year}-12-31`)
        .range(from, to)
    ),
    // Everything recorded as income in the year - the actual side of the all-income target.
    fetchAllRows<RecordedIncomeRow>((from, to) =>
      supabase.from("mys_income").select("amount").gte("income_date", `${year}-01-01`).lte("income_date", `${year}-12-31`).range(from, to)
    ),
  ]);
  if (linesError) {
    console.error("MYS budget: loading mys_budget_lines failed (is migration 0143 applied?)", linesError);
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title={t("mys_budget_title")} />
        <p role="alert" className="rounded-xl border border-fleet-coral/40 bg-white p-4 text-sm text-fleet-coral-text">{t("mys_budget_load_error")}</p>
      </div>
    );
  }
  const lines = (lineRows ?? []) as MysBudgetLine[];
  // Income lines live in their own table (migration 0144); if it is not applied yet the expense budget keeps working and income shows a notice.
  if (incomeError) console.error("MYS budget: loading mys_budget_income_lines failed (is migration 0144 applied?)", incomeError);
  const incomeLines = (incomeError ? [] : incomeRows ?? []) as MysBudgetIncomeLine[];

  const linesByCategory = new Map<MysExpenseCategory, MysBudgetLine[]>();
  for (const l of lines) linesByCategory.set(l.category, [...(linesByCategory.get(l.category) ?? []), l]);
  const operatingCategories = MYS_EXPENSE_CATEGORIES.filter((c) => c !== "boat_payment");
  const operatingLines = lines.filter((l) => l.category !== "boat_payment");
  const behalfLines = linesByCategory.get("boat_payment") ?? [];

  const spentBy = new Map<string, number>();
  let operatingSpent = 0;
  let behalfBilled = 0;
  // Actual commission: client price minus cost, only on rows that HAVE a client price (an unpriced row never counts as profit).
  let actualMargin = 0;
  const actualByMonth = ALL_MONTHS.map(() => 0);
  const actualMarginByMonth = ALL_MONTHS.map(() => 0);
  for (const e of actuals) {
    if (e.category) spentBy.set(e.category, (spentBy.get(e.category) ?? 0) + e.amount);
    if (e.category === "boat_payment") {
      behalfBilled += e.client_price ?? 0;
      if (e.client_price != null) {
        actualMargin += e.client_price - e.amount;
        if (e.expense_date) actualMarginByMonth[Number(e.expense_date.slice(5, 7)) - 1] += e.client_price - e.amount;
      }
      continue;
    }
    operatingSpent += e.amount;
    if (e.expense_date) actualByMonth[Number(e.expense_date.slice(5, 7)) - 1] += e.amount;
  }
  const plannedMonths = plannedByMonth(operatingLines);
  const incomeAnn = incomeAnnual(incomeLines);
  const commissionMonths = commissionByMonth(behalfLines);
  const plannedIncomeMonths = incomeByMonth(incomeLines).map((v, i) => round2(v + commissionMonths[i]));
  const operatingBudget = sumAnnual(operatingLines);
  const behalf = behalfPlan(behalfLines);
  // Income targets: only what can be measured deterministically - paid supplier commissions and behalf-payment profit.
  const commissionLines = incomeLines.filter((l) => l.kind === "commission");
  const commissionTarget = incomeAnnual(commissionLines);
  const commissionActualMonths = sumByMonth(paidCommissions.map((c) => ({ amount: c.commission_amount, date: c.paid_date })), year);
  const commissionActual = round2(commissionActualMonths.reduce((a, b) => a + b, 0));
  const targetMonths = incomeByMonth(commissionLines).map((v, i) => round2(v + commissionMonths[i]));
  const measuredMonths = commissionActualMonths.map((v, i) => round2(v + actualMarginByMonth[i]));
  const allIncomeTarget = round2(incomeAnn + behalf.margin);
  const allIncomeActual = round2(recordedIncome.reduce((sum, r) => sum + r.amount, 0));
  const feesPlanned = round2(incomeAnn - commissionTarget);
  const monthNames = ALL_MONTHS.map((m) => new Date(2027, m - 1, 1).toLocaleString(locale, { month: "short" }));

  const renderCard = (key: MysExpenseCategory) => (
    <MysBudgetCategoryCard
      key={key}
      year={year}
      category={key}
      label={categoryLabels[key]}
      lines={linesByCategory.get(key) ?? []}
      spent={round2(spentBy.get(key) ?? 0)}
      billed={key === "boat_payment" ? round2(behalfBilled) : undefined}
      subcategories={
        MYS_SUBCATEGORIES_BY_CATEGORY[key] ? Object.fromEntries(MYS_SUBCATEGORIES_BY_CATEGORY[key]!.map((s) => [s, subcatLabels[s] ?? s])) : null
      }
      locale={locale}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={<>{t("mys_budget_title")} {year}</>} />
      <nav aria-label={t("budget_year_label")} className="flex items-center gap-2">
        <Link href={`/mys/budget?year=${year - 1}`} aria-label={String(year - 1)} title={String(year - 1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-fleet-border bg-white text-fleet-ink hover:bg-fleet-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40">
          <ChevronLeft size={16} className="rtl:rotate-180" />
        </Link>
        <span aria-current="page" className="min-w-12 text-center text-sm font-semibold text-fleet-navy">{year}</span>
        <Link href={`/mys/budget?year=${year + 1}`} aria-label={String(year + 1)} title={String(year + 1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-fleet-border bg-white text-fleet-ink hover:bg-fleet-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40">
          <ChevronRight size={16} className="rtl:rotate-180" />
        </Link>
      </nav>
      <div className="self-start">
        <MysBudgetReportExport year={year} locale={locale} />
      </div>
      {lines.length === 0 && (prevYearRows ?? []).length > 0 && <MysBudgetCopyButton toYear={year} locale={locale} />}

      <div className="rounded-xl border border-transparent bg-fleet-navy p-3 text-white sm:p-4">
        <div className={BUDGET_ROW_GRID}>
          <div className="col-span-4 text-sm font-bold sm:col-span-1">{t("mys_budget_operating")} {year}</div>
          <BudgetFigures budgeted={operatingBudget} spent={round2(operatingSpent)} locale={locale} tone="dark" labels="always" />
        </div>
      </div>

      <section className="flex flex-col gap-2.5">
        <SectionTitle icon={<ReceiptEuro size={16} />} title={t("mys_budget_section_expenses")} />
        <BudgetColumnHeader locale={locale} />
        {operatingCategories.map(renderCard)}
      </section>

      <div className="mt-2 rounded-xl border border-transparent bg-fleet-navy p-3 text-white sm:p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-bold">{t("mys_budget_income_expected")} {year}</div>
          <div dir="ltr" className="text-base font-semibold tabular-nums">{formatCurrency(allIncomeTarget)}</div>
        </div>
      </div>

      <section className="flex flex-col gap-2.5">
        <SectionTitle icon={<TrendingUp size={16} />} title={t("mys_budget_section_income")} />
        {incomeError ? (
          <p role="alert" className="rounded-xl border border-fleet-coral/40 bg-white p-3 text-xs text-fleet-coral-text">{t("mys_budget_income_unavailable")}</p>
        ) : (
          <>
            <MysBudgetIncomeCard year={year} lines={incomeLines.filter((l) => l.kind === "management_fee" || l.kind === "storage")} kinds={["management_fee", "storage"]} title={t("mys_budget_income_card_management")} locale={locale} />
            <div className="flex flex-col gap-2">
              {renderCard("boat_payment")}
              {behalfLines.length > 0 && (
                <p className="text-2xs text-fleet-ink">
                  {t("mys_budget_behalf_summary", { cost: formatCurrency(behalf.cost), billing: formatCurrency(behalf.billing), margin: formatCurrency(behalf.margin) })}
                </p>
              )}
            </div>
            <MysBudgetIncomeCard year={year} lines={incomeLines.filter((l) => l.kind === "commission")} kinds={["commission"]} title={t("mys_budget_income_card_commission")} locale={locale} />
            <MysBudgetIncomeCard year={year} lines={incomeLines.filter((l) => l.kind === "casual_client")} kinds={["casual_client"]} title={t("mys_budget_income_card_casual")} locale={locale} />
            <MysBudgetIncomeCard year={year} lines={incomeLines.filter((l) => l.kind === "other")} kinds={["other"]} title={t("mys_budget_income_card_other")} locale={locale} />
          </>
        )}
      </section>

      {!incomeError && (
        <section className="mt-2 flex flex-col gap-2.5">
          <SectionTitle icon={<Target size={16} />} title={t("mys_budget_targets_title")} />
          <p className="text-xs text-fleet-ink">{t("mys_budget_targets_hint")}</p>
          <MysBudgetTargets
            locale={locale}
            rows={[
              { label: t("mys_budget_target_commissions"), target: commissionTarget, actual: commissionActual },
              { label: t("mys_budget_target_behalf"), target: behalf.margin, actual: round2(actualMargin) },
              { label: t("mys_budget_target_total"), target: round2(commissionTarget + behalf.margin), actual: round2(commissionActual + actualMargin), strong: true },
              { label: t("mys_budget_target_all_income"), target: allIncomeTarget, actual: allIncomeActual, strong: true },
            ]}
            plannedOnlyLabel={t("mys_budget_target_fees_planned")}
            plannedOnlyAmount={feesPlanned}
          />
        </section>
      )}

      <section className="mt-2 flex flex-col gap-2">
        <div className="text-sm font-bold text-fleet-ink">{t("mys_budget_result_title")}</div>
        <div className="overflow-hidden rounded-xl border border-fleet-border bg-white text-xs">
          <div className="grid grid-cols-[minmax(0,1fr)_7rem_7rem] gap-x-2 px-3 py-2 text-2xs font-semibold uppercase tracking-wide text-fleet-ink">
            <span />
            <span className="text-end">{t("mys_budget_planned")}</span>
            <span className="text-end">{t("mys_budget_actual")}</span>
          </div>
          {[
            { label: t("mys_budget_income_title"), planned: incomeAnn, actual: null as number | null, tone: "" },
            { label: t("mys_budget_commission"), planned: behalf.margin, actual: round2(actualMargin), tone: "" },
            { label: t("mys_budget_operating"), planned: -operatingBudget, actual: -round2(operatingSpent), tone: "" },
            { label: t("mys_budget_net"), planned: round2(incomeAnn + behalf.margin - operatingBudget), actual: null, tone: "font-bold" },
          ].map((row) => (
            <div key={row.label} className={`grid grid-cols-[minmax(0,1fr)_7rem_7rem] gap-x-2 border-t border-fleet-border px-3 py-2 ${row.tone}`}>
              <span className="text-fleet-ink">{row.label}</span>
              <span className={`text-end tabular-nums ${row.planned < 0 ? "text-fleet-coral-text" : "text-fleet-moss-text"}`} dir="ltr">{formatCurrency(row.planned)}</span>
              <span className={`text-end tabular-nums ${row.actual != null && row.actual < 0 ? "text-fleet-coral-text" : "text-fleet-moss-text"}`} dir="ltr">{row.actual == null ? "–" : formatCurrency(row.actual)}</span>
            </div>
          ))}
        </div>
        <p className="text-2xs text-fleet-ink">{t("mys_budget_net_actual_note")}</p>
      </section>

      <section className="mt-2 flex flex-col gap-2">
        <div className="text-sm font-bold text-fleet-ink">{t("mys_budget_monthly_title")}</div>
        <div className="overflow-x-auto rounded-xl border border-fleet-border bg-white">
          <table className="w-full min-w-[40rem] text-xs">
            <thead>
              <tr className="text-2xs uppercase tracking-wide text-fleet-ink">
                <th className="px-3 py-2 text-start font-semibold" />
                {monthNames.map((n) => (
                  <th key={n} className="px-2 py-2 text-end font-semibold">{n}</th>
                ))}
              </tr>
            </thead>
            <tbody className="tabular-nums" dir="ltr">
              {[
                { label: t("mys_budget_monthly_income"), values: plannedIncomeMonths, bold: false, signed: false },
                { label: t("mys_budget_monthly_expenses_planned"), values: plannedMonths, bold: false, signed: false },
                { label: t("mys_budget_monthly_net"), values: plannedIncomeMonths.map((v, i) => round2(v - plannedMonths[i])), bold: true, signed: true },
                { label: t("mys_budget_monthly_expenses_actual"), values: actualByMonth.map(round2), bold: false, signed: false },
                { label: t("mys_budget_monthly_target"), values: targetMonths, bold: false, signed: false },
                { label: t("mys_budget_monthly_actual_income"), values: measuredMonths, bold: false, signed: false },
              ].map((row) => (
                <tr key={row.label} className={`border-t border-fleet-border ${row.bold ? "font-bold" : ""}`}>
                  <th className="px-3 py-2 text-start font-semibold" dir="auto">{row.label}</th>
                  {row.values.map((v, i) => (
                    <td key={i} className={`px-2 py-2 text-end ${row.signed ? (v < 0 ? "text-fleet-coral-text" : "text-fleet-moss-text") : ""}`}>
                      {v === 0 && !row.signed ? "–" : Math.round(v).toLocaleString("en-US")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-2xs text-fleet-ink">{t("mys_budget_monthly_note")}</p>
      </section>
    </div>
  );
}

function SectionTitle({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-bold text-fleet-navy">
      {icon}
      {title}
    </h2>
  );
}
