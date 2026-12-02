import { formatCurrency } from "@/lib/money";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// One muted line under a budget row showing last year's budget, what was
// actually spent, and how this year's budget differs from last year's.
export function BudgetPrevStrip({
  year,
  budgeted,
  prevBudget,
  prevSpent,
  locale,
  tone = "light",
}: {
  year: number;
  budgeted: number;
  prevBudget: number;
  prevSpent: number;
  locale: Locale;
  tone?: "light" | "dark";
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const dark = tone === "dark";
  const diff = Math.round((budgeted - prevBudget) * 100) / 100;
  const pct = prevBudget > 0 ? Math.round((diff / prevBudget) * 100) : null;
  const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
  const diffCls = diff === 0 ? "" : dark ? "text-white" : "text-fleet-navy";
  return (
    <div
      className={`mt-2 flex flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-dashed pt-2 text-xs ${
        dark ? "border-white/30 text-white/70" : "border-fleet-border text-fleet-ink"
      }`}
    >
      <span className="font-semibold">{year}</span>
      <span>
        {t("budget_col_budgeted")} <bdi dir="ltr" className="tabular-nums">{formatCurrency(prevBudget)}</bdi>
      </span>
      <span>
        {t("budget_col_actual")} <bdi dir="ltr" className="font-semibold tabular-nums">{formatCurrency(prevSpent)}</bdi>
      </span>
      <span className={diffCls}>
        {t("budget_change_vs_prev")}{" "}
        <bdi dir="ltr" className="tabular-nums">
          {sign}
          {formatCurrency(Math.abs(diff))}
          {pct != null ? ` (${sign}${Math.abs(pct)}%)` : ""}
        </bdi>
      </span>
    </div>
  );
}
