import { getOpStatusLabels, OP_STATUS_TEXT_COLORS } from "@/lib/labels";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { IssueOpStatus } from "@/lib/types/database";

// Categories listed inside the "open defects" tile, in workflow order. The
// open ones add up to the tile's total; "completed" is listed after them for
// reference but is already closed, so it is not part of that total. Cancelled
// defects are not a category here.
export const OPEN_DEFECT_STATUSES = ["in_progress", "awaiting_owner_approval", "pending", "shipyard"] as const satisfies readonly IssueOpStatus[];
export const DEFECT_SUMMARY_STATUSES = [...OPEN_DEFECT_STATUSES, "completed"] as const;
export type DefectSummaryStatus = (typeof DEFECT_SUMMARY_STATUSES)[number];

export function DefectStatusRows({ counts, locale }: { counts: Record<DefectSummaryStatus, number>; locale: Locale }) {
  const labels = getOpStatusLabels(locale);
  const row = (s: DefectSummaryStatus) => (
    <div key={s} className="flex items-center justify-between gap-2 text-3xs leading-tight">
      <span className="truncate text-fleet-ink">{labels[s]}</span>
      <span className="shrink-0 font-bold" style={{ color: OP_STATUS_TEXT_COLORS[s] }}>
        {counts[s]}
      </span>
    </div>
  );
  return (
    <div className="mt-1.5 flex flex-col gap-0.5 border-t border-fleet-border pt-1.5">
      {OPEN_DEFECT_STATUSES.map(row)}
      <div className="mt-0.5 border-t border-fleet-border pt-1 opacity-70">{row("completed")}</div>
    </div>
  );
}
