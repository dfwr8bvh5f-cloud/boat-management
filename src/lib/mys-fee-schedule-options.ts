import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// The option lists for a recurring charge's schedule fields (how often it
// bills, the day and the month), shared by the "Add new" window and the
// "Edit existing charges" window so both offer exactly the same choices.
export function feeScheduleOptions(locale: Locale) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const monthFormatter = new Intl.DateTimeFormat(locale === "he" ? "he-IL" : locale === "el" ? "el-GR" : "en-GB", { month: "long" });
  return {
    frequencyOptions: [
      { value: "monthly", label: t("recurring_frequency_monthly") },
      { value: "quarterly", label: t("recurring_frequency_quarterly") },
      { value: "yearly", label: t("recurring_frequency_yearly") },
    ],
    // "" = the end of the month (no fixed day); a yearly charge needs a real day.
    dayOptions: (withEndOfMonth: boolean) => [
      ...(withEndOfMonth ? [{ value: "", label: t("mys_fee_template_end_of_month") }] : []),
      ...Array.from({ length: 31 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) })),
    ],
    monthOptions: Array.from({ length: 12 }, (_, i) => ({
      value: String(i + 1),
      label: monthFormatter.format(new Date(2026, i, 1)),
    })),
  };
}
