import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslator } from "@/lib/i18n/locale";
import { getMysExpenseCategoryLabels, MYS_EXPENSE_CATEGORIES } from "@/lib/labels";
import { ALL_MONTHS, commissionByMonth, incomeByMonth, plannedByMonth, sumAnnual, sumByMonth } from "@/lib/mys-budget";
import { formatCurrency, round2 } from "@/lib/money";
import { MysCategorySplit } from "@/components/mys-category-split";
import { todayLocalISO } from "@/lib/date-format";
import type { MysBudgetIncomeLine, MysBudgetLine, MysExpenseCategory } from "@/lib/types/database";

type ExpenseRow = { category: MysExpenseCategory | null; amount: number; expense_date: string | null; client_price: number | null };
type IncomeRow = { amount: number; income_date: string };

// The oldest year the dashboard can step back to.
const MIN_YEAR = 2026;

// Budget-vs-actual charts for the MYS dashboard, for one year. Everything is
// computed from what is recorded; with no budget for the year it shows the
// actuals only (never a made-up target) and says so. Same rules as
// /mys/budget: behalf payments are pass-through and stay out of operating
// expenses, and only deterministically measurable income (paid supplier
// commissions + priced behalf-payment profit) is compared to a target.
export async function MysDashboardBudget({ year, debtsTotal, upcomingBilling }: { year: number; debtsTotal: number; upcomingBilling?: React.ReactNode }) {
  const { t, locale } = await getTranslator();
  const categoryLabels = getMysExpenseCategoryLabels(locale);
  const supabase = await createClient();

  const [{ data: lineRows, error: linesError }, { data: incomeLineRows, error: incomeLinesError }, expenses, income] = await Promise.all([
    supabase.from("mys_budget_lines").select("*").eq("year", year),
    supabase.from("mys_budget_income_lines").select("*").eq("year", year),
    fetchAllRows<ExpenseRow>((from, to) =>
      supabase.from("mys_expenses").select("category, amount, expense_date, client_price").gte("expense_date", `${year}-01-01`).lte("expense_date", `${year}-12-31`).range(from, to)
    ),
    fetchAllRows<IncomeRow>((from, to) =>
      supabase.from("mys_income").select("amount, income_date").gte("income_date", `${year}-01-01`).lte("income_date", `${year}-12-31`).range(from, to)
    ),
  ]);
  if (linesError) console.error("MYS dashboard: loading mys_budget_lines failed", linesError);
  if (incomeLinesError) console.error("MYS dashboard: loading mys_budget_income_lines failed", incomeLinesError);

  const lines = (linesError ? [] : lineRows ?? []) as MysBudgetLine[];
  const incomeLines = (incomeLinesError ? [] : incomeLineRows ?? []) as MysBudgetIncomeLine[];
  const hasBudget = lines.length > 0 || incomeLines.length > 0;
  const operatingLines = lines.filter((l) => l.category !== "boat_payment");
  const behalfLines = lines.filter((l) => l.category === "boat_payment");

  // Actuals, by calendar month (index 0 = January).
  const recordedIncome = sumByMonth(income.map((r) => ({ amount: r.amount, date: r.income_date })), year);
  const operatingActual = ALL_MONTHS.map(() => 0);
  const behalfMarginActual = ALL_MONTHS.map(() => 0);
  const recordedExpenses = ALL_MONTHS.map(() => 0);
  const spentBy = new Map<MysExpenseCategory, number[]>();
  for (const e of expenses) {
    const m = e.expense_date ? Number(e.expense_date.slice(5, 7)) - 1 : -1;
    if (m >= 0) recordedExpenses[m] += e.amount;
    if (e.category === "boat_payment") {
      // Profit only on rows that HAVE a client price; an unpriced row never counts as profit.
      if (m >= 0 && e.client_price != null) behalfMarginActual[m] += e.client_price - e.amount;
      continue;
    }
    if (e.category && m >= 0) {
      const months = spentBy.get(e.category) ?? ALL_MONTHS.map(() => 0);
      months[m] += e.amount;
      spentBy.set(e.category, months);
    }
    if (m >= 0) operatingActual[m] += e.amount;
  }

  // Plan, by calendar month.
  const plannedExpenses = plannedByMonth(operatingLines);
  const behalfCommission = commissionByMonth(behalfLines);
  // Income target = the whole income budget (management fee, storage, commission,
  // other) plus the planned profit on behalf payments - the same scope as the
  // recorded-income bars it is compared with.
  const incomeTarget = incomeByMonth(incomeLines).map((v, i) => round2(v + behalfCommission[i]));

  const monthShort = ALL_MONTHS.map((m) => new Date(2027, m - 1, 1).toLocaleString(locale, { month: "short" }));
  const sum = (a: number[]) => round2(a.reduce((x, y) => x + y, 0));

  const expenseRows = MYS_EXPENSE_CATEGORIES.filter((c) => c !== "boat_payment").map((c) => {
    const catLines = operatingLines.filter((l) => l.category === c);
    const monthActual = (spentBy.get(c) ?? ALL_MONTHS.map(() => 0)).map(round2);
    return { label: categoryLabels[c], yearActual: sum(monthActual), yearBudget: hasBudget ? sumAnnual(catLines) : 0, monthActual, monthBudget: hasBudget ? plannedByMonth(catLines) : ALL_MONTHS.map(() => 0) };
  });
  const today = todayLocalISO();
  const defaultMonth = year === Number(today.slice(0, 4)) ? Number(today.slice(5, 7)) - 1 : 11;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <div className="flex items-center gap-3 text-xs">
          <nav aria-label={t("budget_year_label")} className="flex items-center gap-2">
            {year - 1 >= MIN_YEAR ? (
              <Link href={`/mys?year=${year - 1}`} aria-label={String(year - 1)} title={String(year - 1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-fleet-border bg-white text-fleet-ink hover:bg-fleet-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40">
                <ChevronLeft size={16} className="rtl:rotate-180" />
              </Link>
            ) : (
              <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full border border-fleet-border bg-white text-fleet-ink hover:bg-fleet-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40 opacity-30">
                <ChevronLeft size={16} className="rtl:rotate-180" />
              </span>
            )}
            <span aria-current="page" className="min-w-12 text-center text-sm font-semibold text-fleet-navy">{year}</span>
            <Link href={`/mys?year=${year + 1}`} aria-label={String(year + 1)} title={String(year + 1)} className="flex h-8 w-8 items-center justify-center rounded-full border border-fleet-border bg-white text-fleet-ink hover:bg-fleet-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40">
              <ChevronRight size={16} className="rtl:rotate-180" />
            </Link>
          </nav>
          <Link href="/mys/debts" className="flex items-baseline gap-2 hover:opacity-80">
            <span className="text-2xs font-medium uppercase tracking-wide text-fleet-ink">{t("mys_outstanding_debts")}</span>
            <span dir="ltr" className="whitespace-nowrap text-base font-semibold tabular-nums text-fleet-coral-text">{formatCurrency(debtsTotal)}</span>
          </Link>
        </div>
      </div>

      <Card title={t("mys_dash_monthly_chart")}>
        <MonthlyChart
          months={monthShort}
          income={recordedIncome}
          expenses={recordedExpenses.map(round2)}
          incomeTarget={hasBudget ? incomeTarget : null}
          expenseBudget={hasBudget ? plannedExpenses : null}
          legend={{ income: t("mys_dash_legend_income"), expenses: t("mys_dash_legend_expenses"), budget: t("mys_dash_legend_budget") }}
        />
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title={t("mys_dash_expense_split")} note={t("mys_dash_expense_split_note")}>
          <MysCategorySplit rows={expenseRows} months={monthShort} defaultMonth={defaultMonth} locale={locale} labels={{ year: t("mys_dash_view_year"), month: t("mys_dash_view_month") }} emptyText={t("mys_dash_no_data")} />
        </Card>
        {upcomingBilling}
      </div>

    </section>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-fleet-border bg-white p-3 shadow-sm sm:p-4">
      <div className="text-sm font-bold text-fleet-ink">{title}</div>
      {children}
      {note && <p className="text-2xs text-fleet-ink">{note}</p>}
    </div>
  );
}

// Per month: a green bar (recorded income) and a red bar (recorded expenses),
// each with a dark line at its target / budget. A bar that rises above its line
// has passed the target (income) or gone over budget (expenses).
function MonthlyChart({ months, income, expenses, incomeTarget, expenseBudget, legend }: { months: string[]; income: number[]; expenses: number[]; incomeTarget: number[] | null; expenseBudget: number[] | null; legend: { income: string; expenses: string; budget: string } }) {
  const max = Math.max(1, ...income, ...expenses, ...(incomeTarget ?? []), ...(expenseBudget ?? []));
  const pct = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto pt-8"><div dir="ltr" className="grid min-w-[56rem] grid-cols-12 gap-1">
        {months.map((m, i) => (
          <div key={m} className="flex flex-col items-center gap-1">
            <div className="flex h-36 w-full items-end justify-center gap-1 border-b border-fleet-border">
              <div className="relative flex h-full w-2/5 max-w-4 items-end">
                <div className="w-full rounded-t bg-fleet-moss" style={{ height: pct(income[i]) }} title={`${legend.income}: ${formatCurrency(income[i])}`} />
                {incomeTarget && incomeTarget[i] > 0 && <TargetLine value={incomeTarget[i]} label={legend.budget} bottom={pct(incomeTarget[i])} />}
              </div>
              <div className="relative flex h-full w-2/5 max-w-4 items-end">
                <div className="w-full rounded-t bg-fleet-coral" style={{ height: pct(expenses[i]) }} title={`${legend.expenses}: ${formatCurrency(expenses[i])}`} />
                {expenseBudget && expenseBudget[i] > 0 && <TargetLine value={expenseBudget[i]} label={legend.budget} bottom={pct(expenseBudget[i])} />}
              </div>
            </div>
            <span className="text-3xs text-fleet-ink">{m}</span>
            <span className="whitespace-nowrap text-3xs font-semibold tabular-nums text-fleet-moss-text">{income[i] > 0 ? formatCurrency(income[i]) : "\u00a0"}</span>
            <span className="whitespace-nowrap text-3xs font-semibold tabular-nums text-fleet-coral-text">{expenses[i] > 0 ? formatCurrency(expenses[i]) : "\u00a0"}</span>
          </div>
        ))}
      </div></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fleet-ink">
        <Key color="bg-fleet-moss" text={legend.income} />
        <Key color="bg-fleet-coral" text={legend.expenses} />
        {(incomeTarget || expenseBudget) && <Key color="bg-fleet-ink" text={legend.budget} />}
      </div>
    </div>
  );
}

// The dark target / budget line. Its hit area is taller than the 2px line so it
// is easy to point at; hovering shows the amount right away (no native-title delay).
function TargetLine({ value, label, bottom }: { value: number; label: string; bottom: string }) {
  return (
    <div className="group/line absolute -inset-x-2 z-20 flex h-5 translate-y-1/2 items-center" style={{ bottom }}>
      <div className="h-0.5 w-full bg-fleet-ink" />
      <span dir="ltr" className="pointer-events-none absolute bottom-full start-1/2 mb-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-fleet-navy px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-white shadow opacity-0 transition-opacity group-hover/line:opacity-100">
        {label}: {formatCurrency(value)}
      </span>
    </div>
  );
}

function Key({ color, text }: { color: string; text: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-sm ${color}`} />
      {text}
    </span>
  );
}
