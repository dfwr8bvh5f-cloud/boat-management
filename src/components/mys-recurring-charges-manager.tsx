"use client";

import { useState } from "react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { setMysManagementFeeTemplateActive, updateMysManagementFeeTemplateSchedule } from "@/lib/actions/mys-management-fees";
import { AddToggleLabel } from "@/components/add-toggle-label";
import { ConfirmPopup } from "@/components/confirm-popup";
import { CustomSelect } from "@/components/custom-select";
import { DateInput } from "@/components/date-input";
import { MysNewRecurringChargeForm } from "@/components/mys-new-recurring-charge-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { MysManagementFeeTemplate } from "@/lib/types/database";
import { INPUT_CLASS_COMPACT } from "@/lib/ui-classes";
import { feeScheduleOptions } from "@/lib/mys-fee-schedule-options";
import { nextManagementFee } from "@/lib/mys-management-fees";
import { formatDateDisplay, localDateToISO } from "@/lib/date-format";

export type FeeTemplateRow = Pick<
  MysManagementFeeTemplate,
  "id" | "boat_id" | "amount" | "charge_label" | "frequency" | "trigger_day" | "trigger_month" | "start_date" | "last_handled_period" | "created_at" | "active"
> & {
  boatName: string;
};

// The Recurring charges page: every boat's recurring charge (management/storage
// fees...) listed in the app itself, with a button to add a new one. Each row's
// amount, how often it bills (monthly / quarterly / yearly) and its billing day
// can be changed - it becomes the new default for every FUTURE charge of that
// boat (charges already created are never touched) - and the charge can be
// stopped for a boat MYS no longer services, or resumed later. A stopped boat is
// skipped by the due-reminder logic (see computeDueManagementFee).
export function MysRecurringChargesManager({
  templates,
  boats,
  locale,
}: {
  templates: FeeTemplateRow[];
  boats: { id: string; name: string }[];
  locale: Locale;
}) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const { startTransition, router } = useRefreshTransition();
  const [showForm, setShowForm] = useState(false);
  type Draft = { amount?: string; frequency?: FeeTemplateRow["frequency"]; day?: string; month?: string; startDate?: string };
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pendingToggle, setPendingToggle] = useState<FeeTemplateRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (id: string, action: () => Promise<void>) => {
    setError(null);
    setBusyId(id);
    try {
      await action();
      startTransition(() => {
        router.refresh();
        setBusyId(null);
      });
    } catch (e) {
      console.error("management fee template update failed:", e);
      setError(e instanceof Error ? e.message : t("save_failed"));
      setBusyId(null);
    }
  };

  const setDraft = (id: string, patch: Draft) => setDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }));
  const amountOf = (tpl: FeeTemplateRow) => drafts[tpl.id]?.amount ?? String(tpl.amount);
  const frequencyOf = (tpl: FeeTemplateRow) => drafts[tpl.id]?.frequency ?? tpl.frequency;
  // "" = the end of the month (no fixed day).
  const dayOf = (tpl: FeeTemplateRow) => drafts[tpl.id]?.day ?? (tpl.trigger_day == null ? "" : String(tpl.trigger_day));
  const monthOf = (tpl: FeeTemplateRow) => drafts[tpl.id]?.month ?? (tpl.trigger_month == null ? "" : String(tpl.trigger_month));
  // "" = no start date.
  const startOf = (tpl: FeeTemplateRow) => drafts[tpl.id]?.startDate ?? tpl.start_date ?? "";
  const needsYearlyDate = (tpl: FeeTemplateRow) => frequencyOf(tpl) === "yearly" && (dayOf(tpl) === "" || monthOf(tpl) === "");
  const isDirty = (tpl: FeeTemplateRow) => {
    const n = Number(amountOf(tpl));
    const amountOk = amountOf(tpl).trim() !== "" && Number.isFinite(n) && n >= 0;
    const changed =
      n !== tpl.amount ||
      frequencyOf(tpl) !== tpl.frequency ||
      dayOf(tpl) !== (tpl.trigger_day == null ? "" : String(tpl.trigger_day)) ||
      startOf(tpl) !== (tpl.start_date ?? "") ||
      (frequencyOf(tpl) === "yearly" && monthOf(tpl) !== (tpl.trigger_month == null ? "" : String(tpl.trigger_month)));
    return amountOk && changed && !needsYearlyDate(tpl);
  };
  const saveSchedule = (tpl: FeeTemplateRow) =>
    run(tpl.id, async () => {
      const frequency = frequencyOf(tpl);
      const result = await updateMysManagementFeeTemplateSchedule(tpl.id, {
        amount: round2Amount(Number(amountOf(tpl))),
        frequency,
        triggerDay: dayOf(tpl) === "" ? null : Number(dayOf(tpl)),
        triggerMonth: frequency === "yearly" ? Number(monthOf(tpl)) : null,
        // Only sent when changed, so saves that don't touch it never depend on the start_date column.
        ...(startOf(tpl) !== (tpl.start_date ?? "") ? { startDate: startOf(tpl) || null } : {}),
      });
      if (result?.error) throw new Error(result.error);
      setDrafts((d) => {
        const { [tpl.id]: _saved, ...rest } = d;
        return rest;
      });
    });

  const { frequencyOptions, dayOptions, monthOptions } = feeScheduleOptions(locale);
  // The upcoming charge of the saved schedule: what it will be called and the
  // date it is due (the date its reminder appears on the dashboard).
  const nextChargeText = (tpl: FeeTemplateRow) => {
    const next = nextManagementFee(tpl);
    const due = formatDateDisplay(localDateToISO(next.dueDate.getFullYear(), next.dueDate.getMonth(), next.dueDate.getDate()));
    return t("mys_fee_template_next_charge", { description: next.description, date: due });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("mys_fee_templates_title")}
        actions={
          <Button onClick={() => setShowForm((v) => !v)}>
            <AddToggleLabel open={showForm} label={t("mys_fee_new_title")} closeLabel={t("close_word")} />
          </Button>
        }
      />

      {showForm && (
        <MysNewRecurringChargeForm
          locale={locale}
          boats={boats}
          chargeLabels={[...new Set(templates.map((tpl) => tpl.charge_label))]}
          onClose={() => setShowForm(false)}
        />
      )}

      <p className="text-xs text-fleet-ink">{t("mys_fee_templates_amount_hint")}</p>

      {templates.length === 0 && <p className="text-sm text-fleet-ink">{t("mys_fee_templates_empty")}</p>}

      <div className="flex flex-col gap-1.5">
        {templates.map((tpl) => {
          const frequency = frequencyOf(tpl);
          const yearly = frequency === "yearly";
          return (
            <section
              key={tpl.id}
              className={`flex flex-col gap-2.5 rounded-xl border border-fleet-border bg-fleet-paper p-3 ${tpl.active ? "" : "opacity-70"}`}
            >
              <header className="min-w-0 max-w-full">
                <div className="truncate text-sm font-bold text-fleet-navy">{tpl.boatName}</div>
                <div className="truncate text-xs text-fleet-ink">
                  {tpl.charge_label}
                  {!tpl.active && ` · ${t("mys_fee_template_stopped")}`}
                  {tpl.active && ` · ${nextChargeText(tpl)}`}
                </div>
              </header>
              {/* Same columns for every boat from lg up (amount | frequency | billing
                  day | start date | actions); two fields per row below that, with the
                  actions on their own row at the end. */}
              <div className="grid grid-cols-[repeat(2,minmax(0,1fr))] items-end gap-x-3 gap-y-2.5 lg:grid-cols-[7rem_11rem_13rem_11rem_minmax(0,1fr)]">
                <div className="flex min-w-0 flex-col gap-1">
                  <label className="text-xs text-fleet-ink">{t("amount")}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    dir="ltr"
                    value={amountOf(tpl)}
                    onChange={(e) => setDraft(tpl.id, { amount: e.target.value })}
                    onWheel={(e) => e.currentTarget.blur()}
                    className={`${INPUT_CLASS_COMPACT} w-full`}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <label className="text-xs text-fleet-ink">{t("recurring_frequency_label")}</label>
                  <CustomSelect
                    value={frequency}
                    onChange={(v) => setDraft(tpl.id, { frequency: v as FeeTemplateRow["frequency"] })}
                    options={frequencyOptions}
                    ordered
                    className={`${INPUT_CLASS_COMPACT} whitespace-nowrap`}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <label className="text-xs text-fleet-ink">{t(yearly ? "mys_fee_template_billing_date" : "mys_fee_template_billing_day")}</label>
                  <div className="flex gap-2">
                    {yearly && (
                      <div className="min-w-0 flex-[3]">
                        <CustomSelect
                          value={monthOf(tpl)}
                          onChange={(v) => setDraft(tpl.id, { month: v })}
                          options={monthOptions}
                          ordered
                          placeholder={t("mys_fee_template_billing_month")}
                          emphasizeEmpty
                          className={`${INPUT_CLASS_COMPACT} whitespace-nowrap`}
                        />
                      </div>
                    )}
                    <div className={`min-w-0 ${yearly ? "flex-[2]" : "flex-1"}`}>
                      <CustomSelect
                        value={dayOf(tpl)}
                        onChange={(v) => setDraft(tpl.id, { day: v })}
                        options={dayOptions(!yearly)}
                        ordered
                        placeholder={t("mys_fee_template_billing_day")}
                        emphasizeEmpty={yearly}
                        className={`${INPUT_CLASS_COMPACT} whitespace-nowrap`}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <label className="text-xs text-fleet-ink">{t("mys_fee_start_date")}</label>
                  <DateInput
                    value={startOf(tpl)}
                    onChange={(iso) => setDraft(tpl.id, { startDate: iso })}
                    locale={locale}
                    className={`${INPUT_CLASS_COMPACT} w-full`}
                    allowClear
                  />
                </div>
                <div className="col-span-2 flex items-center justify-end gap-2 lg:col-span-1">
                  {isDirty(tpl) && (
                    <Button loading={busyId === tpl.id} onClick={() => saveSchedule(tpl)}>
                      {t("save_word")}
                    </Button>
                  )}
                  <Button variant="secondary" disabled={busyId === tpl.id} onClick={() => setPendingToggle(tpl)}>
                    {tpl.active ? t("mys_fee_template_stop") : t("mys_fee_template_resume")}
                  </Button>
                </div>
              </div>
            </section>
          );
        })}
      </div>
      {error && <p className="text-xs text-fleet-coral-text">{error}</p>}

      {pendingToggle && (
        <ConfirmPopup
          message={t(pendingToggle.active ? "mys_fee_template_stop_confirm" : "mys_fee_template_resume_confirm", {
            boat: pendingToggle.boatName,
            label: pendingToggle.charge_label,
          })}
          destructive={pendingToggle.active}
          locale={locale}
          onCancel={() => setPendingToggle(null)}
          onConfirm={() => {
            const row = pendingToggle;
            setPendingToggle(null);
            void run(row.id, () => setMysManagementFeeTemplateActive(row.id, !row.active));
          }}
        />
      )}
    </div>
  );
}

// Amounts are entered to the cent - round so 12.345 is never stored.
function round2Amount(n: number) {
  return Math.round(n * 100) / 100;
}
