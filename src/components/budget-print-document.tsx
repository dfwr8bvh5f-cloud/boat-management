import Image from "next/image";
import { Ship } from "lucide-react";
import { formatAmount, formatCurrency } from "@/lib/money";
import { budgetColor } from "@/lib/labels";
import { formatDateDisplay, todayLocalISO } from "@/lib/date-format";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

const DIVIDER = "#e3e6ec";

export type BudgetPrintRow = {
  label: string;
  budget: number;
  spent: number;
  // Budget lines (subcategories) the category's budget is made of, if any.
  lines: { name: string; amount: number }[];
};

// Printable "Save as PDF" budget report for one boat: the annual budget by
// category and, when the boat has one, each separate-budget category (e.g.
// MINTU's Project 2027) with its own budget and spend. Hidden on screen,
// shown only through window.print() (see PrintButton) - same convention as
// the inventory and expenses print documents. Layout follows the other
// printed reports (FinancialReportDocument / OwnerTripReportDocument): same
// header + logo slot, flat divider-separated sections, brass section titles,
// brand font and the named A4 @page with page numbers.
export function BudgetPrintDocument({
  boatName,
  boatLogoUrl,
  year,
  annual,
  annualTotalBudget,
  annualTotalSpent,
  separate,
  locale,
}: {
  boatName: string;
  boatLogoUrl: string | null;
  year: string;
  annual: BudgetPrintRow[];
  // The same totals the budget page's navy summary block shows (spend on
  // expenses with no category yet counts in the total, so it can't be
  // re-derived from the rows).
  annualTotalBudget: number;
  annualTotalSpent: number;
  separate: BudgetPrintRow[];
  locale: Locale;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  // Colours must survive printing (browsers drop backgrounds by default).
  const exact = { WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" } as const;
  const totalPct = annualTotalBudget ? Math.round((annualTotalSpent / annualTotalBudget) * 100) : 0;

  const sectionTitleClass = "text-2xs font-semibold tracking-[0.18em] text-fleet-brass uppercase print:break-after-avoid";

  // Flat, card-free category block (literal divider hex, not the
  // border-fleet-border class - see FinancialReportDocument for why).
  const renderCard = (r: BudgetPrintRow) => {
    const pct = r.budget ? Math.round((r.spent / r.budget) * 100) : 0;
    return (
      <div key={r.label} className="border-t py-4 print:break-inside-avoid print:py-3" style={{ borderColor: DIVIDER }}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-fleet-navy">{r.label}</span>
          <span className="text-xs text-fleet-ink tabular-nums">
            {t("budget_spent_word")} <span dir="ltr">{formatCurrency(r.spent)}</span> · {t("budget_planned_word")}{" "}
            <span dir="ltr">{formatCurrency(r.budget)}</span>
          </span>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-fleet-highlight" style={exact}>
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.min(100, pct)}%`, backgroundColor: budgetColor(r.budget ? (r.spent / r.budget) * 100 : 0), ...exact }}
          />
        </div>
        {r.budget > 0 && (
          <div className={`mt-1 text-2xs ${r.spent > r.budget ? "font-semibold text-fleet-coral-text" : "text-fleet-ink"}`}>
            {pct}% {t("budget_used_pct")}
            {r.spent > r.budget && ` · ${translate(locale, "budget_over_amount", { amount: formatAmount(r.spent - r.budget) })}`}
          </div>
        )}
        {r.lines.length > 0 && (
          <div className="mt-2 flex flex-col">
            {r.lines.map((l) => (
              <div key={l.name} className="flex items-center justify-between gap-3 border-b py-1 text-xs text-fleet-ink last:border-b-0" style={{ borderColor: DIVIDER }}>
                <span>{l.name}</span>
                <span className="font-medium text-fleet-navy whitespace-nowrap tabular-nums" dir="ltr">{formatCurrency(l.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="hidden print:block">
      <div
        className="print:block print:max-w-none print:p-0 print:pt-[15mm] print-page-budget-report"
        style={exact}
      >
        {/* The app shell paints the body fleet-paper; a printed report is plain white. */}
        <style>{"@media print{html,body{background:#fff!important}}"}</style>

        <header className="flex items-start justify-between gap-6 border-b border-fleet-navy pb-6 print:break-inside-avoid print:pb-4">
          <div className="min-w-0">
            <div className="text-2xs font-semibold tracking-[0.22em] text-fleet-brass uppercase">MYS FLEET</div>
            <h1 className="mt-2 font-brand text-4xl font-light leading-tight text-fleet-navy print:text-3xl">{boatName}</h1>
            <div className="mt-1 text-base font-medium text-fleet-navy">{t("budget_report_title")}</div>
            <div className="mt-4 flex flex-wrap gap-x-8 gap-y-1 text-xs text-fleet-ink print:mt-2">
              <div>
                {t("report_generated_on")}:{" "}
                <span className="font-medium text-fleet-navy" dir="ltr">{formatDateDisplay(todayLocalISO())}</span>
              </div>
            </div>
          </div>
          <div className="relative flex h-24 w-48 shrink-0 items-center justify-center print:h-20 print:w-44">
            {boatLogoUrl ? (
              <Image src={boatLogoUrl} alt="" fill sizes="192px" className="object-contain" />
            ) : (
              <Ship size={28} className="text-fleet-brass" />
            )}
          </div>
        </header>

        <section className="py-6 print:break-inside-avoid print:py-4">
          <h2 className={sectionTitleClass}>
            {t("budget_word_annual")} {year}
          </h2>
          <div className="mt-2 text-4xl font-light tracking-tight text-fleet-navy tabular-nums print:text-3xl">
            <span dir="ltr">{formatCurrency(annualTotalSpent)}</span>{" "}
            <span className="text-sm font-normal text-fleet-ink">
              · {t("budget_planned_word")} <span dir="ltr">{formatCurrency(annualTotalBudget)}</span>
            </span>
          </div>
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-fleet-highlight" style={exact}>
            <div className="h-full rounded-full" style={{ width: `${Math.min(100, totalPct)}%`, backgroundColor: budgetColor(totalPct), ...exact }} />
          </div>
          {annualTotalBudget > 0 && (
            <div className="mt-1 text-2xs text-fleet-ink">
              {totalPct}% {t("budget_used_pct")}
            </div>
          )}
        </section>

        {separate.length > 0 && (
          <section>
            <h2 className={`${sectionTitleClass} mb-2`}>
              {t("budget_separate_title")} <span className="font-normal normal-case tracking-normal">· {t("budget_separate_note")}</span>
            </h2>
            {separate.map(renderCard)}
          </section>
        )}

        <section className="border-t pt-6 print:pt-4" style={{ borderColor: DIVIDER }}>
          <h2 className={`${sectionTitleClass} mb-2`}>{t("budget_by_category")}</h2>
          {annual.map(renderCard)}
        </section>
        {/* Inert trailing spacer - same Chrome print-pagination workaround as the other report documents. */}
        <div aria-hidden="true" style={{ height: 40 }} />
      </div>
    </div>
  );
}
