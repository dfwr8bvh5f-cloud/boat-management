import { MysRecurringChargesLink } from "@/components/mys-recurring-charges-link";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// Shown in the dashboard's billing slot while no recurring charge is due: the
// month-end reminder (MysManagementFeeReminder) takes this place as soon as
// one is. The pencil opens the recurring-charges page where they are edited.
export function MysUpcomingBilling({ locale }: { locale: Locale }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-fleet-border bg-white p-3 shadow-sm sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-bold text-fleet-ink">{t("mys_upcoming_billing_title")}</div>
        <MysRecurringChargesLink locale={locale} />
      </div>
      <p className="py-6 text-center text-xs text-fleet-ink">{t("mys_upcoming_billing_empty")}</p>
    </div>
  );
}
