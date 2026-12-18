import { formatCurrency } from "@/lib/money";
import { formatDateDisplay } from "@/lib/date-format";
import { MysRecurringChargesLink } from "@/components/mys-recurring-charges-link";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

export type UpcomingBillingRow = { id: string; boatName: string; description: string; dueDate: string; amount: number };

// The recurring charges that fall due in the coming month, on the /mys
// dashboard. The pencil in the header opens the recurring-charges page, where
// they are edited (it used to sit in the page title row).
export function MysUpcomingBilling({ rows, locale }: { rows: UpcomingBillingRow[]; locale: Locale }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-fleet-border bg-white p-3 shadow-sm sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-bold text-fleet-ink">{t("mys_upcoming_billing_title")}</div>
        <MysRecurringChargesLink locale={locale} />
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-xs text-fleet-ink">{t("mys_upcoming_billing_empty")}</p>
      ) : (
        <div className="flex flex-col divide-y divide-fleet-border">
          {rows.map((r) => (
            <div key={r.id} className="flex flex-nowrap items-center gap-2 py-1.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-fleet-navy">{r.boatName}</div>
                <div className="truncate text-fleet-ink">
                  {r.description} · {formatDateDisplay(r.dueDate)}
                </div>
              </div>
              <div dir="ltr" className="shrink-0 whitespace-nowrap font-bold tabular-nums text-fleet-navy">
                {formatCurrency(r.amount)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
