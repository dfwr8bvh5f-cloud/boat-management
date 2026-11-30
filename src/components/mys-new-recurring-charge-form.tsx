"use client";

import { useState } from "react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { createMysManagementFeeTemplate } from "@/lib/actions/mys-management-fees";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/custom-select";
import { DateInput } from "@/components/date-input";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import { todayLocalISO } from "@/lib/date-format";
import { feeScheduleOptions } from "@/lib/mys-fee-schedule-options";
import { FORM_CARD_CLASS, INPUT_CLASS_COMPACT } from "@/lib/ui-classes";

const DEFAULT_CHARGE_LABEL = "Management fees";

// The new recurring charge form on the Recurring charges page: a fleet boat,
// what the charge is for, the amount, how often it bills (monthly / quarterly /
// yearly), the billing day and the date billing starts. It is saved as one of
// the boat's recurring charges, so it shows in the list below with its next
// charge date and in the "time to charge" frame on the dashboard when due.
export function MysNewRecurringChargeForm({
  locale,
  boats,
  chargeLabels,
  onClose,
}: {
  locale: Locale;
  boats: { id: string; name: string }[];
  chargeLabels: string[];
  onClose: () => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const { startTransition, router } = useRefreshTransition();
  const { frequencyOptions, dayOptions, monthOptions } = feeScheduleOptions(locale);
  const labelSuggestions = [...new Set([DEFAULT_CHARGE_LABEL, ...chargeLabels])];

  const [boatId, setBoatId] = useState("");
  const [label, setLabel] = useState(DEFAULT_CHARGE_LABEL);
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<"monthly" | "quarterly" | "yearly">("monthly");
  const [day, setDay] = useState(""); // "" = end of the month
  const [month, setMonth] = useState("");
  const [startDate, setStartDate] = useState(todayLocalISO());
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    onClose();
    setBoatId("");
    setLabel(DEFAULT_CHARGE_LABEL);
    setAmount("");
    setFrequency("monthly");
    setDay("");
    setMonth("");
    setStartDate(todayLocalISO());
    setError(null);
  };

  const amountNum = Number(amount);
  const yearlyIncomplete = frequency === "yearly" && (day === "" || month === "");
  const canSave = boatId !== "" && label.trim() !== "" && amount.trim() !== "" && Number.isFinite(amountNum) && amountNum >= 0 && !yearlyIncomplete;

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      const result = await createMysManagementFeeTemplate({
        boatId,
        chargeLabel: label,
        amount: Math.round(amountNum * 100) / 100,
        frequency,
        triggerDay: day === "" ? null : Number(day),
        triggerMonth: frequency === "yearly" ? Number(month) : null,
        startDate: startDate || null,
      });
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
      setTimeout(() => {
        setSaved(false);
        reset();
      }, 1200);
    } catch (e) {
      console.error("create recurring charge failed:", e);
      setError(e instanceof Error ? e.message : t("save_failed"));
      setSaving(false);
    }
  };

  return (
    <div className={FORM_CARD_CLASS}>
      <h2 className="text-base font-bold text-fleet-navy">{t("mys_fee_new_title")}</h2>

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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("mys_fee_charge_label")} *</label>
          <input list="mys-fee-labels" value={label} onChange={(e) => setLabel(e.target.value)} className={INPUT_CLASS_COMPACT} />
          <datalist id="mys-fee-labels">
            {labelSuggestions.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </div>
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
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("recurring_frequency_label")}</label>
          <CustomSelect
            value={frequency}
            onChange={(v) => setFrequency(v as typeof frequency)}
            options={frequencyOptions}
                  ordered
            className={INPUT_CLASS_COMPACT}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("mys_fee_start_date")}</label>
          <DateInput value={startDate} onChange={setStartDate} locale={locale} className={INPUT_CLASS_COMPACT} allowClear />
        </div>
      </div>
      <p className="-mt-1 text-2xs text-fleet-ink">{t("mys_fee_start_hint")}</p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {frequency === "yearly" && (
          <div className="flex flex-col gap-1">
            <label className="text-xs text-fleet-ink">{t("mys_fee_template_billing_month")} *</label>
            <CustomSelect
              value={month}
              onChange={setMonth}
              options={monthOptions}
                    ordered
              placeholder={t("mys_fee_template_billing_month")}
              emphasizeEmpty
              className={INPUT_CLASS_COMPACT}
            />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label className="text-xs text-fleet-ink">{t("mys_fee_template_billing_day")}</label>
          <CustomSelect
            value={day}
            onChange={setDay}
            options={dayOptions(frequency !== "yearly")}
            ordered
            placeholder={t("mys_fee_template_billing_day")}
            emphasizeEmpty={frequency === "yearly"}
            className={INPUT_CLASS_COMPACT}
          />
        </div>
      </div>

      {error && <p className="text-xs text-fleet-coral-text">{error}</p>}
      <div className="flex gap-2">
        <Button variant="secondary" className="flex-1" onClick={reset}>
          {t("close_word")}
        </Button>
        <Button className="flex-1" disabled={saved || !canSave} loading={saving} onClick={save}>
          {saved ? <span className="flex animate-pop-in items-center gap-2">{t("saved_word")}</span> : t("save_word")}
        </Button>
      </div>
    </div>
  );
}
