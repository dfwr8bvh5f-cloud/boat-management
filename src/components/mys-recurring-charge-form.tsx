"use client";

import { useState } from "react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { createMysManagementFeeTemplate, updateMysManagementFeeTemplateSchedule } from "@/lib/actions/mys-management-fees";
import { ActiveSwitch } from "@/components/active-switch";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/custom-select";
import { DateInput } from "@/components/date-input";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { MysManagementFeeTemplate } from "@/lib/types/database";
import { todayLocalISO } from "@/lib/date-format";
import { feeScheduleOptions } from "@/lib/mys-fee-schedule-options";
import { FORM_CARD_CLASS, INPUT_CLASS_COMPACT } from "@/lib/ui-classes";

export type FeeTemplateRow = Pick<
  MysManagementFeeTemplate,
  "id" | "boat_id" | "amount" | "charge_label" | "frequency" | "trigger_day" | "trigger_month" | "start_date" | "last_handled_period" | "created_at" | "active"
> & {
  boatName: string;
};

const DEFAULT_CHARGE_LABEL = "Management fees";

// The form of the Recurring charges page, used the same way as the expense
// form: opened empty for a new recurring charge, or with a row's values when
// its pencil is pressed. A recurring charge belongs to a fleet boat: its
// amount, how often it bills (monthly / quarterly / yearly), the billing day
// (a yearly one also a month) and the billing start date - the earliest date a
// charge can be scheduled. Only FUTURE charges follow an edit; charges already
// created are never touched. When editing, the charge can also be stopped for a
// boat MYS no longer services, or resumed.
export function MysRecurringChargeForm({
  locale,
  boats,
  chargeLabels,
  editing,
  onClose,
  onToggleActive,
}: {
  locale: Locale;
  boats: { id: string; name: string }[];
  chargeLabels: string[];
  editing: FeeTemplateRow | null;
  onClose: () => void;
  onToggleActive: (row: FeeTemplateRow) => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const { startTransition, router } = useRefreshTransition();
  const { frequencyOptions, dayOptions, monthOptions } = feeScheduleOptions(locale);
  const labelSuggestions = [...new Set([DEFAULT_CHARGE_LABEL, ...chargeLabels])];

  const [boatId, setBoatId] = useState(editing?.boat_id ?? "");
  const [label, setLabel] = useState(editing?.charge_label ?? DEFAULT_CHARGE_LABEL);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [frequency, setFrequency] = useState<FeeTemplateRow["frequency"]>(editing?.frequency ?? "monthly");
  const [day, setDay] = useState(editing?.trigger_day != null ? String(editing.trigger_day) : ""); // "" = end of the month
  const [month, setMonth] = useState(editing?.trigger_month != null ? String(editing.trigger_month) : "");
  const [startDate, setStartDate] = useState(editing ? (editing.start_date ?? "") : todayLocalISO());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountNum = Number(amount);
  const yearlyIncomplete = frequency === "yearly" && (day === "" || month === "");
  const canSave =
    (editing !== null || boatId !== "") &&
    label.trim() !== "" &&
    amount.trim() !== "" &&
    Number.isFinite(amountNum) &&
    amountNum >= 0 &&
    !yearlyIncomplete;

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      const common = {
        amount: Math.round(amountNum * 100) / 100,
        frequency,
        triggerDay: day === "" ? null : Number(day),
        triggerMonth: frequency === "yearly" ? Number(month) : null,
      };
      const result = editing
        ? await updateMysManagementFeeTemplateSchedule(editing.id, {
            ...common,
            // Only sent when changed, so saves that don't touch it never depend on the start_date column.
            ...(startDate !== (editing.start_date ?? "") ? { startDate: startDate || null } : {}),
          })
        : await createMysManagementFeeTemplate({ ...common, boatId, chargeLabel: label, startDate: startDate || null });
      if (result?.error) {
        setError(result.error);
        setSaving(false);
        return;
      }
      setSaving(false);
      setSaved(true);
      startTransition(() => {
        router.refresh();
      });
      setTimeout(onClose, 1200);
    } catch (e) {
      console.error("save recurring charge failed:", e);
      setError(e instanceof Error ? e.message : t("save_failed"));
      setSaving(false);
    }
  };

  return (
    <div className={FORM_CARD_CLASS}>
      <h2 className="text-base font-bold text-fleet-navy">{editing ? editing.boatName : t("mys_fee_new_title")}</h2>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {editing ? (
          <div className="flex flex-col gap-1">
            <label className="text-xs text-fleet-ink">{t("mys_fee_charge_label")}</label>
            <div className="flex h-10 items-center text-sm text-fleet-navy">{editing.charge_label}</div>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fleet-ink">{t("mys_fee_boat_label")} *</label>
              <CustomSelect
                value={boatId}
                onChange={setBoatId}
                options={boats.map((b) => ({ value: b.id, label: b.name }))}
                placeholder={t("mys_client_select_placeholder")}
                emphasizeEmpty
                searchable
                searchPlaceholder={t("mys_client_search_placeholder")}
                className={INPUT_CLASS_COMPACT}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs text-fleet-ink">{t("mys_fee_charge_label")} *</label>
              <input list="mys-fee-labels" value={label} onChange={(e) => setLabel(e.target.value)} className={INPUT_CLASS_COMPACT} />
              <datalist id="mys-fee-labels">
                {labelSuggestions.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
            </div>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("amount")} *</label>
          <input
            type="number"
            step="0.01"
            min="0"
            dir="ltr"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onWheel={(e) => e.currentTarget.blur()}
            className={INPUT_CLASS_COMPACT}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("recurring_frequency_label")}</label>
          <CustomSelect
            value={frequency}
            onChange={(v) => setFrequency(v as FeeTemplateRow["frequency"])}
            options={frequencyOptions}
            ordered
            className={`${INPUT_CLASS_COMPACT} whitespace-nowrap`}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t(frequency === "yearly" ? "mys_fee_template_billing_date" : "mys_fee_template_billing_day")}</label>
          <div className="flex gap-2">
            {frequency === "yearly" && (
              <div className="min-w-0 flex-[3]">
                <CustomSelect
                  value={month}
                  onChange={setMonth}
                  options={monthOptions}
                  ordered
                  placeholder={t("mys_fee_template_billing_month")}
                  emphasizeEmpty
                  className={`${INPUT_CLASS_COMPACT} whitespace-nowrap`}
                />
              </div>
            )}
            <div className={`min-w-0 ${frequency === "yearly" ? "flex-[2]" : "flex-1"}`}>
              <CustomSelect
                value={day}
                onChange={setDay}
                options={dayOptions(frequency !== "yearly")}
                ordered
                placeholder={t("mys_fee_template_billing_day")}
                emphasizeEmpty={frequency === "yearly"}
                className={`${INPUT_CLASS_COMPACT} whitespace-nowrap`}
              />
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("mys_fee_start_date")}</label>
          <DateInput value={startDate} onChange={setStartDate} locale={locale} className={INPUT_CLASS_COMPACT} allowClear />
        </div>
      </div>
      <p className="-mt-1 text-2xs text-fleet-ink">{t("mys_fee_start_hint")}</p>

      {editing && (
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("status_word")}</label>
          <ActiveSwitch
            active={editing.active}
            onToggle={() => onToggleActive(editing)}
            activeLabel={t("mys_fee_status_active")}
            inactiveLabel={t("mys_fee_status_stopped")}
            disabled={saving}
          />
        </div>
      )}

      {error && <p className="text-xs text-fleet-coral-text">{error}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={onClose}>
          {t("close_word")}
        </Button>
        <Button className="flex-1" disabled={saved || !canSave} loading={saving} onClick={save}>
          {saved ? <span className="flex animate-pop-in items-center gap-2">{t("saved_word")}</span> : t("save_word")}
        </Button>
      </div>
    </div>
  );
}
