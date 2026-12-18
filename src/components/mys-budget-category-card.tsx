"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { addMysBudgetLine, removeMysBudgetLine, updateMysBudgetLine } from "@/lib/actions/mys-budget";
import { BudgetFigures, BUDGET_ROW_GRID } from "@/components/budget-figures";
import { Button } from "@/components/ui/button";
import { ALL_MONTHS, behalfPlan, lineAnnual, sumAnnual } from "@/lib/mys-budget";
import { formatCurrency } from "@/lib/money";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { MysBudgetLine, MysExpenseCategory } from "@/lib/types/database";

const INPUT = "rounded-md border border-fleet-border bg-white px-2 py-1.5 text-sm";

function monthNames(locale: Locale): string[] {
  return ALL_MONTHS.map((m) => new Date(2027, m - 1, 1).toLocaleString(locale, { month: "short" }));
}

// "Jan, Feb" / "every month" - a compact reading of which months a line hits.
function monthsSummary(months: number[], names: string[], everyMonth: string): string {
  return months.length === 12 ? everyMonth : months.map((m) => names[m - 1]).join(", ");
}

function LineForm({
  initial,
  category,
  subcategories,
  locale,
  onSubmit,
  onCancel,
}: {
  initial?: MysBudgetLine;
  category: MysExpenseCategory;
  subcategories: Record<string, string> | null;
  locale: Locale;
  onSubmit: (formData: FormData) => Promise<void>;
  onCancel: () => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const names = monthNames(locale);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2 rounded-lg border border-fleet-border bg-fleet-paper p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError(null);
        try {
          await onSubmit(new FormData(e.currentTarget));
        } catch (err) {
          console.error("MYS budget line save failed", err);
          setError(err instanceof Error && err.message ? err.message : t("error_subcat_save_failed"));
          setSaving(false);
        }
      }}
    >
      <input name="name" required defaultValue={initial?.name ?? ""} placeholder={t("subcat_name_placeholder")} aria-label={t("subcat_name_placeholder")} autoFocus className={`${INPUT} w-full`} />
      {subcategories && (
        <select name="subcategory" defaultValue={initial?.subcategory ?? ""} aria-label={t("mys_subcategory_label")} className={`${INPUT} w-full sm:w-64`}>
          <option value="">{t("mys_subcategory_label")}</option>
          {Object.entries(subcategories).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input name="amount" type="number" step="0.01" min="0" required defaultValue={initial?.amount ?? ""} placeholder={t("mys_budget_amount_placeholder")} aria-label={t("mys_budget_amount_placeholder")} onWheel={(e) => e.currentTarget.blur()} className={`${INPUT} w-full sm:w-56`} />
        {category === "boat_payment" && (
          <input name="client_amount" type="number" step="0.01" min="0" defaultValue={initial?.client_amount ?? ""} placeholder={t("mys_budget_client_amount_placeholder")} aria-label={t("mys_budget_client_amount_placeholder")} onWheel={(e) => e.currentTarget.blur()} className={`${INPUT} w-full sm:w-64`} />
        )}
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-2xs font-semibold text-fleet-ink">{t("mys_budget_months_label")}</legend>
        <div className="grid grid-cols-6 gap-1 sm:grid-cols-12">
          {ALL_MONTHS.map((m) => (
            <label key={m} className="flex cursor-pointer items-center justify-center gap-1 rounded-md border border-fleet-border bg-white px-1 py-1 text-2xs has-[:checked]:border-fleet-navy has-[:checked]:bg-fleet-navy has-[:checked]:text-white">
              <input type="checkbox" name="month" value={m} defaultChecked={initial ? initial.months.includes(m) : true} className="sr-only" />
              {names[m - 1]}
            </label>
          ))}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-2xs font-semibold text-fleet-coral-text">
          {error}
        </p>
      )}
      <div className="flex items-center gap-2">
        <Button type="submit" size="compact" loading={saving}>
          {t("save_word")}
        </Button>
        <Button type="button" variant="secondary" size="compact" onClick={onCancel} disabled={saving}>
          {t("cancel_word")}
        </Button>
      </div>
    </form>
  );
}

// One MYS expense category of the budget: summary row (planned vs actual, the
// same figures layout as the boats' budget) and, inside, the planned lines.
export function MysBudgetCategoryCard({
  year,
  category,
  label,
  lines,
  spent,
  billed,
  subcategories,
  locale,
}: {
  year: number;
  category: MysExpenseCategory;
  label: string;
  lines: MysBudgetLine[];
  spent: number;
  // boat_payment only: actual billing recorded on this year's expenses.
  billed?: number;
  subcategories: Record<string, string> | null;
  locale: Locale;
}) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const names = monthNames(locale);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const behalf = category === "boat_payment";
  const plan = behalf ? behalfPlan(lines) : null;

  return (
    <div className="rounded-xl border border-fleet-border bg-white">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="w-full p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40 sm:p-4">
        <div className={BUDGET_ROW_GRID}>
          <div className="col-span-4 flex items-center gap-1.5 text-sm font-bold text-fleet-ink sm:col-span-1">
            <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
            {label}
          </div>
          <BudgetFigures budgeted={sumAnnual(lines)} spent={spent} locale={locale} />
        </div>
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-fleet-border p-3 sm:p-4">
          {plan && lines.length > 0 && (
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-fleet-paper p-2 text-xs">
              <div>
                <div className="text-2xs text-fleet-ink">{t("mys_budget_planned_billing")}</div>
                <div className="font-semibold tabular-nums text-fleet-navy" dir="ltr">{formatCurrency(plan.billing)}</div>
              </div>
              <div>
                <div className="text-2xs text-fleet-ink">{t("mys_budget_planned_margin")}</div>
                <div className="font-semibold tabular-nums text-fleet-moss-text" dir="ltr">{formatCurrency(plan.margin)}</div>
              </div>
              <div>
                <div className="text-2xs text-fleet-ink">{t("mys_budget_actual_billed")}</div>
                <div className="font-semibold tabular-nums text-fleet-navy" dir="ltr">{formatCurrency(billed ?? 0)}</div>
              </div>
              {plan.unpricedCost > 0 && (
                <p className="col-span-3 text-2xs text-fleet-brass">{t("mys_budget_unpriced_note", { amount: formatCurrency(plan.unpricedCost) })}</p>
              )}
            </div>
          )}
          {lines.length === 0 && !adding && <p className="text-xs text-fleet-ink">{t("mys_budget_no_lines")}</p>}
          {lines.map((line) =>
            editingId === line.id ? (
              <LineForm
                key={line.id}
                initial={line}
                category={category}
                subcategories={subcategories}
                locale={locale}
                onSubmit={async (fd) => {
                  await updateMysBudgetLine(line.id, category, fd);
                  setEditingId(null);
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div key={line.id} className="flex items-start gap-2 rounded-lg border border-fleet-border px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-fleet-ink">
                    {line.name}
                    {line.subcategory && subcategories?.[line.subcategory] && <span className="ms-1.5 font-normal text-fleet-ink/70">· {subcategories[line.subcategory]}</span>}
                  </div>
                  <div className="text-2xs text-fleet-ink">
                    <span dir="ltr" className="tabular-nums">{formatCurrency(line.amount)}</span> × {line.months.length} · {monthsSummary(line.months, names, t("mys_budget_every_month"))}
                    {behalf && line.client_amount != null && <> · {t("mys_budget_billing_short")} <span dir="ltr" className="tabular-nums">{formatCurrency(line.client_amount)}</span></>}
                  </div>
                </div>
                <div className="font-semibold tabular-nums text-fleet-navy" dir="ltr">{formatCurrency(lineAnnual(line))}</div>
                <Button variant="ghost" iconOnly size="compact" aria-label={t("edit_subcat_label")} title={t("edit_subcat_label")} onClick={() => setEditingId(line.id)}>
                  <Pencil size={14} />
                </Button>
                <Button
                  variant="ghost"
                  tone="danger"
                  iconOnly
                  size="compact"
                  aria-label={t("delete_subcat_label")}
                  title={t("delete_subcat_label")}
                  onClick={async () => {
                    if (!window.confirm(t("delete_word") + "?")) return;
                    setError(false);
                    try {
                      await removeMysBudgetLine(line.id);
                    } catch (err) {
                      console.error("Remove MYS budget line failed", err);
                      setError(true);
                    }
                  }}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            )
          )}
          {error && (
            <p role="alert" className="text-2xs font-semibold text-fleet-coral-text">
              {t("error_subcat_save_failed")}
            </p>
          )}
          {adding ? (
            <LineForm
              category={category}
              subcategories={subcategories}
              locale={locale}
              onSubmit={async (fd) => {
                await addMysBudgetLine(year, category, fd);
                setAdding(false);
              }}
              onCancel={() => setAdding(false)}
            />
          ) : (
            <Button variant="secondary" size="compact" className="self-start" onClick={() => setAdding(true)}>
              <Plus size={14} />
              {t("add_subcat_button")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
