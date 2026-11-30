"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { setMysManagementFeeTemplateActive, updateMysManagementFeeTemplateSchedule } from "@/lib/actions/mys-management-fees";
import { CloseButton } from "@/components/close-button";
import { ConfirmPopup } from "@/components/confirm-popup";
import { CustomSelect } from "@/components/custom-select";
import { Modal } from "@/components/modal";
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
  "id" | "boat_id" | "amount" | "charge_label" | "frequency" | "trigger_day" | "trigger_month" | "last_handled_period" | "created_at" | "active"
> & {
  boatName: string;
};

// "Edit existing charges" on the MYS dashboard: opens a window listing every
// boat's recurring charge (management/storage fees...). Each row's amount, how
// often it bills (monthly / quarterly / yearly) and its billing day can be
// changed - it becomes the new default for every FUTURE charge of that boat
// (same as choosing "Permanently" in the reminder; charges already created are
// never touched) - and the charge can be stopped for a boat MYS no longer
// services, or resumed later. A stopped boat is skipped by the due-reminder
// logic (see computeDueManagementFee).
export function MysManagementFeeTemplatesButton({ templates, locale }: { templates: FeeTemplateRow[]; locale: Locale }) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const { startTransition, router } = useRefreshTransition();
  const [open, setOpen] = useState(false);
  type Draft = { amount?: string; frequency?: FeeTemplateRow["frequency"]; day?: string; month?: string };
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [pendingToggle, setPendingToggle] = useState<FeeTemplateRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (templates.length === 0) return null;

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
  const needsYearlyDate = (tpl: FeeTemplateRow) => frequencyOf(tpl) === "yearly" && (dayOf(tpl) === "" || monthOf(tpl) === "");
  const isDirty = (tpl: FeeTemplateRow) => {
    const n = Number(amountOf(tpl));
    const amountOk = amountOf(tpl).trim() !== "" && Number.isFinite(n) && n >= 0;
    const changed =
      n !== tpl.amount ||
      frequencyOf(tpl) !== tpl.frequency ||
      dayOf(tpl) !== (tpl.trigger_day == null ? "" : String(tpl.trigger_day)) ||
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
    <>
      {/* Icon-only: the label lives in aria-label/title. */}
      <Button
        type="button"
        variant="secondary"
        iconOnly
        aria-label={t("mys_fee_templates_edit_cta")}
        title={t("mys_fee_templates_edit_cta")}
        onClick={() => setOpen(true)}
      >
        <Pencil size={16} />
      </Button>

      {open && (
        <Modal tone="dialog" onClose={() => setOpen(false)}>
          <div
            className="flex max-h-[85vh] w-full max-w-xl flex-col gap-3 overflow-y-auto rounded-xl bg-white p-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-fleet-navy">{t("mys_fee_templates_title")}</h2>
              <CloseButton label={t("close_word")} onClick={() => setOpen(false)} />
            </div>
            <p className="text-xs text-fleet-ink">{t("mys_fee_templates_amount_hint")}</p>

            <div className="flex flex-col gap-1.5">
              {templates.map((tpl) => {
                const frequency = frequencyOf(tpl);
                return (
                  <div
                    key={tpl.id}
                    className={`flex flex-col gap-2 rounded-lg border border-fleet-border bg-fleet-paper px-3 py-2 ${tpl.active ? "" : "opacity-70"}`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-fleet-navy">{tpl.boatName}</div>
                      <div className="truncate text-xs text-fleet-ink">
                        {tpl.charge_label}
                        {!tpl.active && ` · ${t("mys_fee_template_stopped")}`}
                      </div>
                      {tpl.active && <div className="truncate text-xs text-fleet-ink">{nextChargeText(tpl)}</div>}
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="flex flex-col gap-0.5">
                        <label className="text-2xs text-fleet-ink">{t("amount")}</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          dir="ltr"
                          value={amountOf(tpl)}
                          onChange={(e) => setDraft(tpl.id, { amount: e.target.value })}
                          onWheel={(e) => e.currentTarget.blur()}
                          className={`${INPUT_CLASS_COMPACT} !w-24 shrink-0`}
                        />
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <label className="text-2xs text-fleet-ink">{t("recurring_frequency_label")}</label>
                        <CustomSelect
                          value={frequency}
                          onChange={(v) => setDraft(tpl.id, { frequency: v as FeeTemplateRow["frequency"] })}
                          options={frequencyOptions}
                          className={`${INPUT_CLASS_COMPACT} !w-36`}
                        />
                      </div>
                      {frequency === "yearly" && (
                        <div className="flex flex-col gap-0.5">
                          <label className="text-2xs text-fleet-ink">{t("mys_fee_template_billing_month")}</label>
                          <CustomSelect
                            value={monthOf(tpl)}
                            onChange={(v) => setDraft(tpl.id, { month: v })}
                            options={monthOptions}
                            placeholder={t("mys_fee_template_billing_month")}
                            emphasizeEmpty
                            className={`${INPUT_CLASS_COMPACT} !w-32`}
                          />
                        </div>
                      )}
                      <div className="flex flex-col gap-0.5">
                        <label className="text-2xs text-fleet-ink">{t("mys_fee_template_billing_day")}</label>
                        <CustomSelect
                          value={dayOf(tpl)}
                          onChange={(v) => setDraft(tpl.id, { day: v })}
                          options={dayOptions(frequency !== "yearly")}
                          placeholder={t("mys_fee_template_billing_day")}
                          emphasizeEmpty={frequency === "yearly"}
                          className={`${INPUT_CLASS_COMPACT} !w-32`}
                        />
                      </div>
                      <div className="ms-auto flex items-center gap-2">
                        {isDirty(tpl) && (
                          <Button size="compact" loading={busyId === tpl.id} onClick={() => saveSchedule(tpl)}>
                            {t("save_word")}
                          </Button>
                        )}
                        <Button variant="secondary" size="compact" disabled={busyId === tpl.id} onClick={() => setPendingToggle(tpl)}>
                          {tpl.active ? t("mys_fee_template_stop") : t("mys_fee_template_resume")}
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {error && <p className="text-xs text-fleet-coral-text">{error}</p>}
          </div>
        </Modal>
      )}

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
    </>
  );
}

// Amounts are entered to the cent - round so 12.345 is never stored.
function round2Amount(n: number) {
  return Math.round(n * 100) / 100;
}
