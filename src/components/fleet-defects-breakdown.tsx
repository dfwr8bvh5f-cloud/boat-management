import Link from "next/link";
import { translate } from "@/lib/i18n/translate";
import { getOpStatusLabels, OP_STATUS_TEXT_COLORS } from "@/lib/labels";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { IssueOpStatus } from "@/lib/types/database";

// The five defect categories shown on the main screen, in workflow order.
// Cancelled defects are not a category here and are not part of the total.
export const DEFECT_SUMMARY_STATUSES = ["completed", "in_progress", "awaiting_owner_approval", "pending", "shipyard"] as const satisfies readonly IssueOpStatus[];
export type DefectSummaryStatus = (typeof DEFECT_SUMMARY_STATUSES)[number];

export function FleetDefectsBreakdown({ counts, locale }: { counts: Record<DefectSummaryStatus, number>; locale: Locale }) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const labels = getOpStatusLabels(locale);
  const total = DEFECT_SUMMARY_STATUSES.reduce((sum, s) => sum + counts[s], 0);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-xs font-bold text-fleet-ink">{t("defects_by_status")}</div>
      <Link href="/technical/issues" className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
        <div className="rounded-xl border border-fleet-navy bg-fleet-navy p-2 text-fleet-paper">
          <div className="truncate text-3xs leading-tight">{t("defects_total")}</div>
          <div className="mt-1 text-base font-bold">{total}</div>
        </div>
        {DEFECT_SUMMARY_STATUSES.map((s) => (
          <div key={s} className="rounded-xl border border-fleet-border bg-white p-2">
            <div className="truncate text-3xs leading-tight text-fleet-ink">{labels[s]}</div>
            <div className="mt-1 text-base font-bold" style={{ color: OP_STATUS_TEXT_COLORS[s] }}>
              {counts[s]}
            </div>
          </div>
        ))}
      </Link>
    </div>
  );
}
