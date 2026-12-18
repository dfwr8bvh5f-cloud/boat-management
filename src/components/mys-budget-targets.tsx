import { BUDGET_ROW_GRID } from "@/components/budget-figures";
import { attainment } from "@/lib/mys-budget";
import { formatCurrency } from "@/lib/money";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

type Row = { label: string; target: number; actual: number; strong?: boolean };

// Income target attainment, same Target | Actual | Difference | % shape as the
// budget rows above it. Only income that can be measured deterministically is
// here (paid supplier commissions, behalf-payment profit); the caller decides
// what a row is, this just lays it out. Higher is better, so beating the
// target reads moss and falling short reads coral.
function AttainmentFigures({ target, actual }: { target: number; actual: number }) {
  const { pct, diff } = attainment(target, actual);
  const good = diff >= 0;
  return (
    <>
      <span dir="ltr" className="block text-right text-sm tabular-nums text-fleet-navy">{formatCurrency(target)}</span>
      <span dir="ltr" className="block text-right text-sm font-semibold tabular-nums text-fleet-navy">{formatCurrency(actual)}</span>
      <span dir="ltr" className={`block text-sm tabular-nums sm:ps-6 ${target > 0 || actual > 0 ? (good ? "text-fleet-moss-text" : "text-fleet-coral-text") : "text-fleet-ink"}`}>
        {diff > 0 ? "+" : ""}
        {formatCurrency(diff)}
      </span>
      {pct == null ? (
        <span className="text-xs text-fleet-ink">—</span>
      ) : (
        <div className="flex items-center gap-2">
          <span dir="ltr" className="min-w-[3.25rem] text-start text-sm font-bold tabular-nums text-fleet-navy">{pct}%</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-fleet-border">
            <div className={`h-full ${pct >= 100 ? "bg-fleet-moss" : "bg-fleet-brass"}`} style={{ width: `${Math.min(100, pct)}%` }} role="presentation" />
          </div>
        </div>
      )}
    </>
  );
}

export function MysBudgetTargets({
  rows,
  plannedOnlyLabel,
  plannedOnlyAmount,
  locale,
}: {
  rows: Row[];
  plannedOnlyLabel: string;
  plannedOnlyAmount: number;
  locale: Locale;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const cls = "text-2xs font-semibold uppercase tracking-wide text-fleet-ink";
  return (
    <div className="flex flex-col gap-2.5">
      <div className={`hidden px-[13px] sm:grid sm:px-[17px] ${BUDGET_ROW_GRID}`} aria-hidden="true">
        <span />
        <span className={`${cls} text-right`}>{t("mys_budget_col_target")}</span>
        <span className={`${cls} text-right`}>{t("budget_col_actual")}</span>
        <span className={`${cls} sm:ps-6`}>{t("budget_col_difference")}</span>
        <span className={cls}>{t("mys_budget_col_pct_achieved")}</span>
      </div>
      {rows.map((r) => (
        <div key={r.label} className={`rounded-xl border bg-white p-3 sm:p-4 ${r.strong ? "border-fleet-navy/40" : "border-fleet-border"}`}>
          <div className={BUDGET_ROW_GRID}>
            <div className={`col-span-4 text-sm sm:col-span-1 ${r.strong ? "font-bold text-fleet-navy" : "font-semibold text-fleet-ink"}`}>{r.label}</div>
            <AttainmentFigures target={r.target} actual={r.actual} />
          </div>
        </div>
      ))}
      <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-fleet-border bg-white px-3 py-2.5 text-xs text-fleet-ink sm:px-4">
        <span>{plannedOnlyLabel}</span>
        <span dir="ltr" className="tabular-nums">{formatCurrency(plannedOnlyAmount)}</span>
      </div>
    </div>
  );
}
