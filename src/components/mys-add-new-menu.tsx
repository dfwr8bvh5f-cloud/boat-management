"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { createMysManagementFeeTemplate } from "@/lib/actions/mys-management-fees";
import { Button } from "@/components/ui/button";
import { CustomSelect } from "@/components/custom-select";
import { DateInput } from "@/components/date-input";
import { Modal } from "@/components/modal";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import { todayLocalISO } from "@/lib/date-format";
import { feeScheduleOptions } from "@/lib/mys-fee-schedule-options";
import { INPUT_CLASS_COMPACT } from "@/lib/ui-classes";

const DEFAULT_CHARGE_LABEL = "Management fees";

// "Add new" on the MYS dashboard: a new recurring charge for a fleet boat -
// what it is for, the amount, how often it bills (monthly / quarterly /
// yearly), the billing day and the date billing starts. It is saved as one of
// the boat's recurring charges, so it appears in "Edit existing charges" with
// its next charge date and shows up in the "time to charge" frame when due.
export function MysAddNewMenu({
  locale,
  boats,
  chargeLabels,
}: {
  locale: Locale;
  boats: { id: string; name: string }[];
  chargeLabels: string[];
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const { startTransition, router } = useRefreshTransition();
  const { frequencyOptions, dayOptions, monthOptions } = feeScheduleOptions(locale);
  const labelSuggestions = [...new Set([DEFAULT_CHARGE_LABEL, ...chargeLabels])];

  const [open, setOpen] = useState(false);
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
    setOpen(false);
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
  const canSave = boatId !== "" && label.trim() !== "" && amount.trim() !== "" && Number.isFinite(amountNum) && amountNum >= 0 && startDate !== "" && !yearlyIncomplete;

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
        startDate,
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
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        <Plus /> {t("mys_add_new")}
      </Button>

      {open && (
        <Modal tone="dialog" onClose={reset} closeOnBackdrop={false}>
          <div className="flex w-full max-w-md flex-col gap-3 rounded-xl border border-fleet-border bg-white p-4 shadow-xl">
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
                  className={INPUT_CLASS_COMPACT}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-fleet-ink">{t("mys_fee_start_date")} *</label>
                <DateInput value={startDate} onChange={setStartDate} locale={locale} className={INPUT_CLASS_COMPACT} />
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
        </Modal>
      )}
    </>
  );
}
