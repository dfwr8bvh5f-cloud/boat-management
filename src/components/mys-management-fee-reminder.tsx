"use client";

import { useState } from "react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { Check, Trash2 } from "lucide-react";
import { createMysManagementFeeCharges, skipMysManagementFeePeriod } from "@/lib/actions/mys-management-fees";
import { Button } from "@/components/ui/button";
import type { DueManagementFee } from "@/lib/mys-management-fees";
import { formatCurrency, round2 } from "@/lib/money";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

type Row = DueManagementFee & { boatName: string };

// An inline banner on /mys for every management-fee template due (see
// src/lib/mys-management-fees.ts for the "is this due" logic evaluated
// server-side in mys/page.tsx) - stays in place, embedded on the page like
// the recurring-expenses due banner (mys-recurring-expenses-panel.tsx),
// rather than a blocking popup, since an unhandled row is meant to keep
// showing until she deals with it. Each row shows the boat, the charge and its
// amount; the checkmark ("Add to debts") creates the real charge with the
// amount and description as scheduled, and the trash icon skips just this
// period (skipMysManagementFeePeriod) without ever touching the recurring
// charge. A recurring charge itself (amount, frequency, billing day, start date)
// is edited on the Recurring charges page, which the pencil opens.
export function MysManagementFeeReminder({
  dueRows,
  locale,
  actions,
}: {
  dueRows: Row[];
  locale: Locale;
  // Page-level buttons shown at the end of the frame's title row while the
  // frame is on screen.
  actions?: React.ReactNode;
}) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const { startTransition, router } = useRefreshTransition();

  // A-Z by boat name (the stable sort keeps a boat's own rows in their
  // original order, e.g. its storage vs. management fee).
  const [rows, setRows] = useState<Row[]>(() =>
    dueRows.slice().sort((a, b) => a.boatName.localeCompare(b.boatName, "en", { sensitivity: "base" }))
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  if (rows.length === 0) return null;

  const removeRow = (templateId: string, period: string) => {
    setRows((prev) => prev.filter((r) => r.templateId !== templateId));
    skipMysManagementFeePeriod(templateId, period).catch((e) => {
      console.error("MysManagementFeeReminder: failed to skip period", e);
    });
  };

  const total = round2(rows.reduce((s, r) => s + r.amount, 0));

  // Confirms just this one row, independent of every other row still in the
  // list - she doesn't have to wait for every due boat before acting on the
  // one she's looking at.
  const confirmOne = async (r: Row) => {
    setError(null);
    setConfirmingId(r.templateId);
    try {
      const result = await createMysManagementFeeCharges([
        { templateId: r.templateId, boatId: r.boatId, amount: r.amount, description: r.description, period: r.period },
      ]);
      if (result?.errors && result.errors.length > 0) {
        setError(t("mys_management_fee_partial_error", { list: result.errors.join(", ") }));
        setConfirmingId(null);
        return;
      }
      setRows((prev) => prev.filter((x) => x.templateId !== r.templateId));
      startTransition(() => {
        router.refresh();
        setConfirmingId(null);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : t("save_failed"));
      setConfirmingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-fleet-brass bg-fleet-brass/10 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-lg font-bold text-fleet-brass">{t("mys_management_fee_reminder_title")}</div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>

      <div className="flex flex-col gap-2">
        {rows.map((r) => (
          <div key={r.templateId} className="flex flex-nowrap items-center gap-1.5 rounded-xl border border-fleet-border bg-white p-3 sm:gap-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-fleet-navy">{r.boatName}</div>
              <div className="truncate text-xs text-fleet-ink">{r.description}</div>
            </div>
            <span className="shrink-0 whitespace-nowrap text-sm font-bold text-fleet-navy sm:text-base" dir="ltr">
              {formatCurrency(r.amount)}
            </span>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                iconOnly
                variant="ghost"
                tone="success"
                disabled={confirmingId === r.templateId}
                onClick={() => confirmOne(r)}
                aria-label={t("mys_management_fee_add_to_debts_cta")}
                title={t("mys_management_fee_add_to_debts_cta")}
              >
                <Check size={16} />
              </Button>
              <Button iconOnly variant="ghost" tone="danger" onClick={() => removeRow(r.templateId, r.period)} aria-label={t("delete_word")}>
                <Trash2 size={16} />
              </Button>
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-sm font-bold text-fleet-navy">
        <span>{t("total")}</span>
        <span dir="ltr">{formatCurrency(total)}</span>
      </div>

      {error && <p className="text-xs text-fleet-coral-text">{error}</p>}
    </div>
  );
}
