import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslator } from "@/lib/i18n/locale";
import { budgetColor, getMysExpenseCategoryLabels, MYS_EXPENSE_CATEGORIES } from "@/lib/labels";
import { ALL_MONTHS, commissionByMonth, incomeAnnual, incomeByMonth, plannedByMonth, sumAnnual, sumByMonth } from "@/lib/mys-budget";
import { formatCurrency, round2 } from "@/lib/money";
import { todayLocalISO } from "@/lib/date-format";
import type { MysBudgetIncomeLine, MysBudgetLine, MysExpenseCategory } from "@/lib/types/database";

type ExpenseRow = { category: MysExpenseCategory | null; amount: number; expense_date: string | null; client_price: number | null };
type IncomeRow = { amount: number; income_date: string };

// The oldest year the dashboard can step back to.
const MIN_YEAR = 2026;

const INCOME_KINDS = ["management_fee", "storage", "commission", "other"] as const;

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
  const spentBy = new Map<MysExpenseCategory, number>();
  for (const e of expenses) {
    const m = e.expense_date ? Number(e.expense_date.slice(5, 7)) - 1 : -1;
    if (m >= 0) recordedExpenses[m] += e.amount;
    if (e.category === "boat_payment") {
      // Profit only on rows that HAVE a client price; an unpriced row never counts as profit.
      if (m >= 0 && e.client_price != null) behalfMarginActual[m] += e.client_price - e.amount;
      continue;
    }
    if (e.category) spentBy.set(e.category, (spentBy.get(e.category) ?? 0) + e.amount);
    if (m >= 0) operatingActual[m] += e.amount;
  }

  // Plan, by calendar month.
  const plannedExpenses = plannedByMonth(operatingLines);
  const behalfCommission = commissionByMonth(behalfLines);
  const commissionLines = incomeLines.filter((l) => l.kind === "commission");
  const measuredTarget = incomeByMonth(commissionLines).map((v, i) => round2(v + behalfCommission[i]));

  const monthShort = ALL_MONTHS.map((m) => new Date(2027, m - 1, 1).toLocaleString(locale, { month: "short" }));
  const sum = (a: number[]) => round2(a.reduce((x, y) => x + y, 0));

  const expenseRows = MYS_EXPENSE_CATEGORIES.filter((c) => c !== "boat_payment")
    .map((c) => ({ label: categoryLabels[c], actual: round2(spentBy.get(c) ?? 0), budget: sumAnnual(operatingLines.filter((l) => l.category === c)) }))
    .filter((r) => r.actual > 0 || r.budget > 0);
  const behalfPlanMargin = sum(behalfCommission);
  const incomeRows = INCOME_KINDS.map((k) => {
    const own = incomeAnnual(incomeLines.filter((l) => l.kind === k));
    return { label: t(`mys_budget_income_kind_${k}`), value: k === "commission" ? round2(own + behalfPlanMargin) : own };
  }).filter((r) => r.value > 0);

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
          <Link href={`/mys/budget?year=${year}`} className="font-semibold text-fleet-navy underline underline-offset-2">{t("mys_dash_to_budget")}</Link>
        </div>
      </div>

      <Card title={t("mys_dash_monthly_chart")} note={t("mys_dash_monthly_note")}>
        <Totals
          rows={[
            ...(year === Number(todayLocalISO().slice(0, 4))
              ? [{ income: recordedIncome[Number(todayLocalISO().slice(5, 7)) - 1], expenses: round2(recordedExpenses[Number(todayLocalISO().slice(5, 7)) - 1]), labels: { income: t("mys_income_month"), expenses: t("mys_expenses_month"), profit: t("mys_profit_month"), loss: t("mys_loss_month") } }]
              : []),
            { income: sum(recordedIncome), expenses: sum(recordedExpenses), labels: { income: t("mys_income_year"), expenses: t("mys_expenses_year"), profit: t("mys_profit_year"), loss: t("mys_loss_year") } },
          ]}
          debts={{ label: t("mys_outstanding_debts"), value: debtsTotal }}
        />
        <MonthlyChart
          months={monthShort}
          income={recordedIncome}
          expenses={recordedExpenses.map(round2)}
          incomeTarget={hasBudget ? measuredTarget : null}
          expenseBudget={hasBudget ? plannedExpenses : null}
          legend={{ income: t("mys_dash_legend_income"), expenses: t("mys_dash_legend_expenses"), budget: t("mys_dash_legend_budget") }}
        />
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title={t("mys_dash_expense_split")} note={t("mys_dash_expense_split_note")}>
          {expenseRows.length === 0 ? (
            <Empty text={t("mys_dash_no_data")} />
          ) : (
            <BarRows rows={expenseRows.map((r) => ({ label: r.label, value: r.actual, marker: hasBudget ? r.budget : null }))} share />
          )}
        </Card>
        {upcomingBilling}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title={t("mys_dash_income_split")} note={t("mys_dash_income_split_note")}>
          {incomeRows.length === 0 ? <Empty text={t("mys_dash_no_data")} /> : <BarRows rows={incomeRows.map((r) => ({ label: r.label, value: r.value, marker: null }))} share />}
        </Card>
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

function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-xs text-fleet-ink">{text}</p>;
}

function BarRows({ rows, share }: { rows: { label: string; value: number; marker: number | null }[]; share?: boolean }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.value, r.marker ?? 0]));
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((r) => {
        // With a budget: the bar fills toward the budget and uses the same
        // colour scale as the budget pages; without one it stays a plain share bar.
        const budgeted = r.marker != null && r.marker > 0;
        const used = budgeted ? Math.round((r.value / (r.marker as number)) * 100) : 0;
        return (
        <div key={r.label} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <span className="min-w-0 truncate font-semibold text-fleet-ink">{r.label}</span>
            <span dir="ltr" className="shrink-0 tabular-nums text-fleet-ink">
              {formatCurrency(r.value)}
              {r.marker != null && r.marker > 0 ? ` / ${formatCurrency(r.marker)}` : ""}
              {budgeted ? ` · ${used}%` : share && total > 0 ? ` · ${Math.round((r.value / total) * 100)}%` : ""}
            </span>
          </div>
          <div dir="ltr" className="relative h-2 rounded-full bg-fleet-paper">
            {budgeted ? (
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, used)}%`, backgroundColor: budgetColor(used) }} />
            ) : (
              <div className="h-full rounded-full bg-fleet-navy" style={{ width: `${(r.value / max) * 100}%` }} />
            )}
          </div>
        </div>
        );
      })}
    </div>
  );
}

// The figures that used to sit in separate tiles above the chart: income,
// expenses and profit / loss for this month (current year only) and for the
// year, plus the open debts - the same recorded numbers the chart bars show.
function Totals({
  rows,
  debts,
}: {
  rows: { income: number; expenses: number; labels: { income: string; expenses: string; profit: string; loss: string } }[];
  debts: { label: string; value: number };
}) {
  const stat = (label: string, value: number, tone: "pos" | "neg") => (
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-2xs font-medium uppercase tracking-wide text-fleet-ink">{label}</span>
      <span dir="ltr" className={`whitespace-nowrap text-base font-semibold tabular-nums ${tone === "pos" ? "text-fleet-moss-text" : "text-fleet-coral-text"}`}>
        {formatCurrency(value)}
      </span>
    </div>
  );
  return (
    <div className="flex flex-col gap-3">
      {rows.map((r) => {
        const net = round2(r.income - r.expenses);
        return (
          <div key={r.labels.income} className="grid grid-cols-3 gap-3">
            {stat(r.labels.income, r.income, "pos")}
            {stat(r.labels.expenses, -r.expenses, "neg")}
            {stat(net >= 0 ? r.labels.profit : r.labels.loss, net, net >= 0 ? "pos" : "neg")}
          </div>
        );
      })}
      <div className="grid grid-cols-3 gap-3">
        <Link href="/mys/debts" className="min-w-0 hover:opacity-80">
          {stat(debts.label, debts.value, "neg")}
        </Link>
      </div>
    </div>
  );
}

const compactEuro = (v: number) => (v > 0 ? `€${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v)}` : "");

// Per month: a green bar (recorded income) and a red bar (recorded expenses),
// each with a dark line at its target / budget. A bar that rises above its line
// has passed the target (income) or gone over budget (expenses).
function MonthlyChart({ months, income, expenses, incomeTarget, expenseBudget, legend }: { months: string[]; income: number[]; expenses: number[]; incomeTarget: number[] | null; expenseBudget: number[] | null; legend: { income: string; expenses: string; budget: string } }) {
  const max = Math.max(1, ...income, ...expenses, ...(incomeTarget ?? []), ...(expenseBudget ?? []));
  const pct = (v: number) => `${(v / max) * 100}%`;
  return (
    <div className="flex flex-col gap-2">
      <div dir="ltr" className="grid grid-cols-12 gap-1">
        {months.map((m, i) => (
          <div key={m} className="flex flex-col items-center gap-1">
            <div className="flex h-36 w-full items-end justify-center gap-1 border-b border-fleet-border">
              <div className="relative flex h-full w-2/5 max-w-4 items-end">
                <div className="w-full rounded-t bg-fleet-moss" style={{ height: pct(income[i]) }} title={`${legend.income}: ${formatCurrency(income[i])}`} />
                {incomeTarget && incomeTarget[i] > 0 && <div className="absolute -inset-x-0.5 z-10 h-0.5 bg-fleet-navy" style={{ bottom: pct(incomeTarget[i]) }} title={`${legend.budget}: ${formatCurrency(incomeTarget[i])}`} />}
              </div>
              <div className="relative flex h-full w-2/5 max-w-4 items-end">
                <div className="w-full rounded-t bg-fleet-coral" style={{ height: pct(expenses[i]) }} title={`${legend.expenses}: ${formatCurrency(expenses[i])}`} />
                {expenseBudget && expenseBudget[i] > 0 && <div className="absolute -inset-x-0.5 z-10 h-0.5 bg-fleet-navy" style={{ bottom: pct(expenseBudget[i]) }} title={`${legend.budget}: ${formatCurrency(expenseBudget[i])}`} />}
              </div>
            </div>
            <span className="text-3xs text-fleet-ink">{m}</span>
            <span className="text-3xs font-semibold tabular-nums text-fleet-moss-text">{compactEuro(income[i]) || "\u00a0"}</span>
            <span className="text-3xs font-semibold tabular-nums text-fleet-coral-text">{compactEuro(expenses[i]) || "\u00a0"}</span>
            <span className={`text-3xs font-bold tabular-nums ${income[i] - expenses[i] >= 0 ? "text-fleet-moss-text" : "text-fleet-coral-text"}`}>{income[i] === 0 && expenses[i] === 0 ? "\u00a0" : `${income[i] - expenses[i] < 0 ? "-" : ""}${compactEuro(Math.abs(income[i] - expenses[i])) || "€0"}`}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-2xs text-fleet-ink">
        <Key color="bg-fleet-moss" text={legend.income} />
        <Key color="bg-fleet-coral" text={legend.expenses} />
        {(incomeTarget || expenseBudget) && <Key color="bg-fleet-navy" text={legend.budget} />}
      </div>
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
