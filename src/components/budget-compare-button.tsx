"use client";

import { Columns2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// Opens the previous year's budget (read-only) in a separate pop-up window so
// it can sit next to the budget being worked on.
export function BudgetCompareButton({ boatId, fromYear, locale }: { boatId: string; fromYear: number; locale: Locale }) {
  return (
    <Button
      variant="secondary"
      size="compact"
      onClick={() => {
        const w = Math.min(560, window.screen.availWidth);
        const h = Math.min(window.screen.availHeight, 900);
        const win = window.open(
          `/boats/${boatId}/finance/budget/compare?year=${fromYear}`,
          "budget-compare",
          `popup=yes,width=${w},height=${h},left=0,top=0`
        );
        win?.focus();
      }}
    >
      <Columns2 size={14} />
      {translate(locale, "budget_compare_with_year", { year: fromYear })}
    </Button>
  );
}
