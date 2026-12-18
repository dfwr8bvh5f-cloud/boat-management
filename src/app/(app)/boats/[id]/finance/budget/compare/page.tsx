import { getBoatContext } from "@/lib/boat-access";
import { PageHeader } from "@/components/page-header";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { getCategoryLabels, getExpenseCategories, isSeparateBudgetCategory } from "@/lib/labels";
import { formatCurrency } from "@/lib/money";
import { getTranslator } from "@/lib/i18n/locale";
import type { ExpenseCategory } from "@/lib/types/database";

// Read-only view of a previous year's budget, meant to be opened in a small
// pop-up window next to the budget being prepared (see BudgetCompareButton).
export default async function BudgetComparePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const { id } = await params;
  const { year: yearParam } = await searchParams;
  const { boat } = await getBoatContext(id);
  const year = Number(yearParam);
  const validYear = Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : new Date().getFullYear() - 1;
  const { t, locale } = await getTranslator();
  const labels = getCategoryLabels(locale);
  const categories = getExpenseCategories(boat.boat_type, boat.name, locale).filter((c) => !isSeparateBudgetCategory(c));

  const supabase = await createClient();
  const [{ data: flatBudgets }, { data: subcategories }, expenses] = await Promise.all([
    supabase.from("budget_categories").select("*").eq("boat_id", boat.id).eq("year", validYear),
    supabase.from("budget_subcategories").select("*").eq("boat_id", boat.id).eq("year", validYear).order("created_at"),
    fetchAllRows<{ category: ExpenseCategory | null; amount: number }>((from, to) =>
      supabase
        .from("expenses")
        .select("category, amount")
        .eq("boat_id", boat.id)
        .eq("status", "approved")
        .gte("expense_date", `${validYear}-01-01`)
        .lte("expense_date", `${validYear}-12-31`)
        .is("parent_expense_id", null)
        .is("archived_at", null)
        .range(from, to)
    ),
  ]);

  const flat = new Map((flatBudgets ?? []).map((b) => [b.category, b.amount]));
  const subs = new Map<string, NonNullable<typeof subcategories>>();
  for (const sc of subcategories ?? []) subs.set(sc.category, [...(subs.get(sc.category) ?? []), sc]);
  const spent = new Map<string, number>();
  for (const e of expenses) {
    if (e.category && !isSeparateBudgetCategory(e.category)) spent.set(e.category, (spent.get(e.category) ?? 0) + e.amount);
  }
  const budgetOf = (key: ExpenseCategory) => {
    const lines = subs.get(key);
    return lines && lines.length > 0 ? lines.reduce((s, sc) => s + sc.amount, 0) : flat.get(key) ?? 0;
  };
  const rows = categories.filter((k) => budgetOf(k) > 0 || (spent.get(k) ?? 0) > 0);
  const totalBudget = rows.reduce((s, k) => s + budgetOf(k), 0);
  const totalSpent = rows.reduce((s, k) => s + (spent.get(k) ?? 0), 0);

  const money = (n: number) => (
    <span dir="ltr" className="tabular-nums">
      {formatCurrency(n)}
    </span>
  );

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title={<>{t("sub_budget")} {validYear}</>} />
      <div className="flex items-center justify-between rounded-xl bg-fleet-navy p-3 text-sm font-bold text-white">
        <span>{t("budget_word_annual")} {validYear}</span>
        <span className="flex gap-4">
          <span>{money(totalBudget)}</span>
          <span className="font-normal text-white/70">{money(totalSpent)}</span>
        </span>
      </div>
      <div className="flex justify-end gap-4 px-3 text-2xs font-semibold text-fleet-ink">
        <span>{t("budget_col_budgeted")}</span>
        <span>{t("budget_col_actual")}</span>
      </div>
      {rows.length === 0 && <p className="text-sm text-fleet-ink">{t("budget_compare_empty")}</p>}
      {rows.map((key) => (
        <div key={key} className="rounded-xl border border-fleet-border bg-white p-3">
          <div className="flex items-center justify-between gap-3 text-sm font-bold text-fleet-navy">
            <span className="min-w-0 break-words">{labels[key]}</span>
            <span className="flex shrink-0 gap-4">
              <span>{money(budgetOf(key))}</span>
              <span className="font-normal text-fleet-ink">{money(spent.get(key) ?? 0)}</span>
            </span>
          </div>
          {(subs.get(key) ?? []).length > 0 && (
            <ul className="mt-2 flex flex-col gap-1 border-t border-dashed border-fleet-border pt-2 text-xs text-fleet-ink">
              {(subs.get(key) ?? []).map((sc) => (
                <li key={sc.id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0">{sc.name}</span>
                  {money(sc.amount)}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
    </div>
  );
}
