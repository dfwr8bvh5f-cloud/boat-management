"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { addMysBudgetIncomeLine, removeMysBudgetIncomeLine, updateMysBudgetIncomeLine } from "@/lib/actions/mys-budget-income";
import { Button } from "@/components/ui/button";
import { ALL_MONTHS, incomeAnnual } from "@/lib/mys-budget";
import { formatCurrency } from "@/lib/money";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { MysBudgetIncomeKind, MysBudgetIncomeLine } from "@/lib/types/database";

const INPUT = "rounded-md border border-fleet-border bg-white px-2 py-1.5 text-xs";
const KINDS: MysBudgetIncomeKind[] = ["management_fee", "storage", "commission", "other", "casual_client"];

function monthNames(locale: Locale): string[] {
  return ALL_MONTHS.map((m) => new Date(2027, m - 1, 1).toLocaleString(locale, { month: "short" }));
}

function IncomeForm({
  initial,
  kinds,
  locale,
  onSubmit,
  onCancel,
}: {
  initial?: MysBudgetIncomeLine;
  kinds: MysBudgetIncomeKind[];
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
          console.error("MYS budget income line save failed", err);
          setError(err instanceof Error && err.message ? err.message : t("error_subcat_save_failed"));
          setSaving(false);
        }
      }}
    >
      <input name="name" required defaultValue={initial?.name ?? ""} placeholder={t("mys_budget_income_name_placeholder")} aria-label={t("mys_budget_income_name_placeholder")} autoFocus className={`${INPUT} w-full`} />
      <div className="flex flex-wrap items-center gap-2">
        <select name="kind" defaultValue={initial?.kind ?? kinds[0]} aria-label={t("mys_budget_income_kind_label")} className={`${INPUT} w-full sm:w-56`}>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {translate(locale, `mys_budget_income_kind_${k}`)}
            </option>
          ))}
        </select>
        <input name="amount" type="number" step="0.01" min="0" required defaultValue={initial?.amount ?? ""} placeholder={t("mys_budget_income_amount_placeholder")} aria-label={t("mys_budget_income_amount_placeholder")} onWheel={(e) => e.currentTarget.blur()} className={`${INPUT} w-full sm:w-56`} />
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-2xs font-semibold text-fleet-ink">{t("mys_budget_income_months_label")}</legend>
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

// The expected-income lines of the MYS budget (management fees, storage,
// commissions...). Amounts exclude VAT. Planned only - no "actual" column,
// because recorded income also holds cost recoveries that must not be
// compared against fee income.
// `title` and `kinds` let the budget page show one card per type of income
// (each with only its own kinds); without them it is the single all-kinds card.
export function MysBudgetIncomeCard({ year, lines, locale, title, kinds = KINDS }: { year: number; lines: MysBudgetIncomeLine[]; locale: Locale; title?: string; kinds?: MysBudgetIncomeKind[] }) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const names = monthNames(locale);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState(false);

  return (
    <div className="rounded-xl border border-fleet-border bg-white">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center gap-2 p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fleet-teal/40 sm:p-4">
        <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        <span className="flex-1 text-sm font-bold text-fleet-ink">{title ?? t("mys_budget_income_title")}</span>
        <span className="text-sm font-semibold tabular-nums text-fleet-moss-text" dir="ltr">{formatCurrency(incomeAnnual(lines))}</span>
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-fleet-border p-3 sm:p-4">
          <p className="text-2xs text-fleet-ink">{t("mys_budget_income_hint")}</p>
          {lines.length === 0 && !adding && <p className="text-xs text-fleet-ink">{t("mys_budget_no_lines")}</p>}
          {lines.map((line) =>
            editingId === line.id ? (
              <IncomeForm
                key={line.id}
                initial={line}
                kinds={kinds}
                locale={locale}
                onSubmit={async (fd) => {
                  await updateMysBudgetIncomeLine(line.id, fd);
                  setEditingId(null);
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div key={line.id} className="flex items-start gap-2 rounded-lg border border-fleet-border px-3 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-fleet-ink">
                    {line.name}
                    <span className="ms-1.5 font-normal text-fleet-ink/70">· {t(`mys_budget_income_kind_${line.kind}`)}</span>
                  </div>
                  <div className="text-2xs text-fleet-ink">
                    <span dir="ltr" className="tabular-nums">{formatCurrency(line.amount)}</span> × {line.months.length} ·{" "}
                    {line.months.length === 12 ? t("mys_budget_every_month") : line.months.map((m) => names[m - 1]).join(", ")}
                  </div>
                </div>
                <div className="font-semibold tabular-nums text-fleet-navy" dir="ltr">{formatCurrency(line.amount * line.months.length)}</div>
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
                      await removeMysBudgetIncomeLine(line.id);
                    } catch (err) {
                      console.error("Remove MYS budget income line failed", err);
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
            <IncomeForm
              kinds={kinds}
              locale={locale}
              onSubmit={async (fd) => {
                await addMysBudgetIncomeLine(year, fd);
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
