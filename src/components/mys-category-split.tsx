"use client";

import { useState } from "react";
import { CustomSelect } from "@/components/custom-select";
import { INPUT_CLASS_INLINE } from "@/lib/ui-classes";
import { budgetColor } from "@/lib/labels";
import { formatCurrency } from "@/lib/money";
import type { Locale } from "@/lib/i18n/dictionaries";

export type CategorySplitRow = {
  label: string;
  yearActual: number;
  yearBudget: number;
  monthActual: number[];
  monthBudget: number[];
};

// Operating expenses by category, for the whole year or one month. With a
// budget for the period the bar fills toward it in the same colour scale as
// the budget pages and shows the % used; with no budget there is no % (a
// share of the total says nothing about the budget) and the bar is plain.
export function MysCategorySplit({
  rows,
  months,
  defaultMonth,
  locale,
  labels,
  emptyText,
}: {
  rows: CategorySplitRow[];
  months: string[];
  defaultMonth: number;
  locale: Locale;
  labels: { year: string; month: string };
  emptyText: string;
}) {
  const [view, setView] = useState<"year" | "month">("year");
  const [month, setMonth] = useState(defaultMonth);

  const shown = rows
    .map((r) => ({
      label: r.label,
      value: view === "year" ? r.yearActual : r.monthActual[month],
      budget: view === "year" ? r.yearBudget : r.monthBudget[month],
    }))
    .filter((r) => r.value > 0 || r.budget > 0);
  const max = Math.max(1, ...shown.flatMap((r) => [r.value, r.budget]));

  const tab = (v: "year" | "month", text: string) => (
    <button
      type="button"
      onClick={() => setView(v)}
      aria-pressed={view === v}
      className={`rounded-full px-3 py-1 text-xs font-semibold ${view === v ? "bg-fleet-navy text-white" : "border border-fleet-border bg-white text-fleet-navy hover:bg-fleet-paper"}`}
    >
      {text}
    </button>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {tab("year", labels.year)}
        {tab("month", labels.month)}
        {view === "month" && (
          <div className="w-28">
            <CustomSelect
              ordered
              locale={locale}
              value={String(month)}
              onChange={(v) => setMonth(Number(v))}
              options={months.map((m, i) => ({ value: String(i), label: m }))}
              className={`${INPUT_CLASS_INLINE}`}
            />
          </div>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-xs text-fleet-ink">{emptyText}</p>
      ) : (
        <div className="flex flex-col gap-2.5">
          {shown.map((r) => {
            const budgeted = r.budget > 0;
            const used = budgeted ? Math.round((r.value / r.budget) * 100) : 0;
            return (
              <div key={r.label} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-semibold text-fleet-ink">{r.label}</span>
                  <span dir="ltr" className="shrink-0 tabular-nums text-fleet-ink">
                    {formatCurrency(r.value)}
                    {budgeted ? ` / ${formatCurrency(r.budget)} · ${used}%` : ""}
                  </span>
                </div>
                <div dir="ltr" className="h-2 rounded-full bg-fleet-paper">
                  {budgeted ? (
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, used)}%`, backgroundColor: budgetColor(used) }} />
                  ) : (
                    <div className="h-full rounded-full bg-fleet-ink/35" style={{ width: `${(r.value / max) * 100}%` }} />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
