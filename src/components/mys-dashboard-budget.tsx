import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getTranslator } from "@/lib/i18n/locale";
import { budgetColor, getMysExpenseCategoryLabels, MYS_EXPENSE_CATEGORIES } from "@/lib/labels";
import { ALL_MONTHS, attainment, commissionByMonth, goalMonth, incomeAnnual, incomeByMonth, plannedByMonth, sumAnnual, sumByMonth } from "@/lib/mys-budget";
import { formatCurrency, round2 } from "@/lib/money";
import { todayLocalISO } from "@/lib/date-format";
import type { MysBudgetIncomeLine, MysBudgetLine, MysExpenseCategory } from "@/lib/types/database";

type ExpenseRow = { category: MysExpenseCategory | null; amount: number; expense_date: string | null; client_price: number | null };
type IncomeRow = { amount: number; income_date: string };
type CommissionRow = { commission_amount: number; paid_date: string | null };

const INCOME_KINDS = ["management_fee", "storage", "commission", "other"] as const;

// Budget-vs-actual charts for the MYS dashboard, for one year. Everything is
// computed from what is recorded; with no budget for the year it shows the
// actuals only (never a made-up target) and says so. Same rules as
// /mys/budget: behalf payments are pass-through and stay out of operating
// expenses, and only deterministically measurable income (paid supplier
// commissions + priced behalf-payment profit) is compared to a target.
export async function MysDashboardBudget({ year }: { year: number }) {
  const { t, locale } = await getTranslator();
  const categoryLabels = getMysExpenseCategoryLabels(locale);
  const supabase = await createClient();

  const [{ data: lineRows, error: linesError }, { data: incomeLineRows, error: incomeLinesError }, expenses, income, paidCommissions] = await Promise.all([
    supabase.from("mys_budget_lines").select("*").eq("year", year),
    supabase.from("mys_budget_income_lines").select("*").eq("year", year),
    fetchAllRows<ExpenseRow>((from, to) =>
      supabase.from("mys_expenses").select("category, amount, expense_date, client_price").gte("expense_date", `${year}-01-01`).lte("expense_date", `${year}-12-31`).range(from, to)
    ),
    fetchAllRows<IncomeRow>((from, to) =>
      supabase.from("mys_income").select("amount, income_date").gte("income_date", `${year}-01-01`).lte("income_date", `${year}-12-31`).range(from, to)
    ),
    fetchAllRows<CommissionRow>((from, to) =>
      supabase.from("mys_supplier_commissions").select("commission_amount, paid_date").eq("status", "paid").gte("paid_date", `${year}-01-01`).lte("paid_date", `${year}-12-31`).range(from, to)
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
  const commissionActual = sumByMonth(paidCommissions.map((c) => ({ amount: c.commission_amount, date: c.paid_date })), year);
  const measuredActual = commissionActual.map((v, i) => round2(v + behalfMarginActual[i]));

  // Plan, by calendar month.
  const plannedExpenses = plannedByMonth(operatingLines);
  const behalfCommission = commissionByMonth(behalfLines);
  const commissionLines = incomeLines.filter((l) => l.kind === "commission");
  const measuredTarget = incomeByMonth(commissionLines).map((v, i) => round2(v + behalfCommission[i]));

  const now = todayLocalISO();
  const gm = goalMonth(year, Number(now.slice(0, 4)), Number(now.slice(5, 7))) - 1;
  const monthName = new Date(2027, gm, 1).toLocaleString(locale, { month: "long" });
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-fleet-navy">
          {t("mys_dash_charts_title")} {year}
        </h2>
        <div className="flex items-center gap-3 text-xs">
          <nav aria-label="year" className="flex items-center gap-1.5">
            <Link href={`/mys?year=${year - 1}`} className="rounded-full border border-fleet-border bg-white px-2 py-0.5 font-semibold text-fleet-ink hover:bg-fleet-paper">{year - 1}</Link>
            <Link href={`/mys?year=${year + 1}`} className="rounded-full border border-fleet-border bg-white px-2 py-0.5 font-semibold text-fleet-ink hover:bg-fleet-paper">{year + 1}</Link>
          </nav>
          <Link href={`/mys/budget?year=${year}`} className="font-semibold text-fleet-navy underline underline-offset-2">{t("mys_dash_to_budget")}</Link>
        </div>
      </div>

      {(!hasBudget || linesError || incomeLinesError) && (
        <p className="rounded-xl border border-dashed border-fleet-border bg-white px-3 py-2.5 text-xs text-fleet-ink">
          {linesError || incomeLinesError ? t("mys_dash_budget_error") : t("mys_dash_no_budget", { year })}
        </p>
      )}

      <Card title={t("mys_dash_monthly_chart")} note={t("mys_dash_monthly_note")}>
        <MonthlyChart
          months={monthShort}
          income={measuredActual}
          expenses={operatingActual.map(round2)}
          incomeTarget={hasBudget ? measuredTarget : null}
          expenseBudget={hasBudget ? plannedExpenses : null}
          legend={{ income: t("mys_dash_legend_income"), expenses: t("mys_dash_legend_expenses"), budget: t("mys_dash_legend_budget") }}
        />
        {hasBudget && (
          <div className="grid gap-3 border-t border-fleet-border pt-3 md:grid-cols-2">
            <GoalCard
              title={t("mys_dash_goals_month", { month: monthName })}
              rows={[
                { label: t("mys_dash_goal_expenses"), actual: round2(operatingActual[gm]), target: plannedExpenses[gm], kind: "expense", word: t("mys_dash_goal_used") },
                { label: t("mys_dash_goal_income"), actual: measuredActual[gm], target: measuredTarget[gm], kind: "income", word: t("mys_dash_goal_achieved") },
              ]}
            />
            <GoalCard
              title={t("mys_dash_goals_year")}
              rows={[
                { label: t("mys_dash_goal_expenses"), actual: sum(operatingActual), target: sum(plannedExpenses), kind: "expense", word: t("mys_dash_goal_used") },
                { label: t("mys_dash_goal_income"), actual: sum(measuredActual), target: sum(measuredTarget), kind: "income", word: t("mys_dash_goal_achieved") },
              ]}
            />
            <p className="text-2xs text-fleet-ink md:col-span-2">{t("mys_dash_goal_income_note")}</p>
          </div>
        )}
      </Card>

      <div className="grid gap-3 md:grid-cols-2">
        <Card title={t("mys_dash_expense_split")} note={t("mys_dash_expense_split_note")}>
          {expenseRows.length === 0 ? (
            <Empty text={t("mys_dash_no_data")} />
          ) : (
            <BarRows rows={expenseRows.map((r) => ({ label: r.label, value: r.actual, marker: hasBudget ? r.budget : null }))} share />
          )}
        </Card>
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

// Expense rows read "used"; going over budget is coral. Income rows read
// "achieved"; reaching the target is moss. No target -> no percentage.
function GoalCard({ title, rows }: { title: string; rows: { label: string; actual: number; target: number; kind: "expense" | "income"; word: string }[] }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="text-xs font-bold text-fleet-ink">{title}</div>
      {rows.map((r) => {
        const { pct } = attainment(r.target, r.actual);
        const bad = pct != null && (r.kind === "expense" ? pct > 100 : false);
        const good = pct != null && (r.kind === "expense" ? pct <= 100 : pct >= 100);
        return (
          <div key={r.label} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-semibold text-fleet-ink">{r.label}</span>
              <span dir="ltr" className="tabular-nums text-fleet-ink">
                {formatCurrency(r.actual)} / {formatCurrency(r.target)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-fleet-border">
                <div className={`h-full ${bad ? "bg-fleet-coral" : good ? "bg-fleet-moss" : "bg-fleet-brass"}`} style={{ width: `${Math.min(100, pct ?? 0)}%` }} role="presentation" />
              </div>
              <span dir="ltr" className={`min-w-[5.5rem] text-end text-xs font-bold tabular-nums ${bad ? "text-fleet-coral-text" : good ? "text-fleet-moss-text" : "text-fleet-navy"}`}>
                {pct == null ? "—" : `${pct}% ${r.word}`}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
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

const compactEuro = (v: number) => (v > 0 ? `€${new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(v)}` : "");

// Per month: a green bar (measured income) and a red bar (operating expenses),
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
