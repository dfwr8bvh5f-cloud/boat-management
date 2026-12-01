import Link from "next/link";
import { Check, Wallet } from "lucide-react";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

export type FinancialApprovalItem = {
  key: string;
  label: string;
  // Staff records carry no amount.
  amount: string | null;
  approveAction: () => Promise<void>;
};

// "Financial approvals" tile on /boats: the total, plus the oldest pending
// records with a one-click approve (the same server actions the approvals page
// uses). The header/number is the link to the full list - the rows sit outside
// it so the approve buttons aren't nested inside a link.
export function FinancialApprovalTile({
  total,
  items,
  locale,
}: {
  total: number;
  items: FinancialApprovalItem[];
  locale: Locale;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const hidden = total - items.length;
  return (
    <div className={`rounded-xl border p-2 hover:shadow-sm ${total > 0 ? "border-fleet-coral bg-fleet-coral/5" : "border-fleet-border bg-white"}`}>
      <Link href="/approvals?type=financial" className="block">
        <div className="flex items-center gap-1 text-3xs leading-tight text-fleet-ink">
          <Wallet size={14} className="shrink-0" /> <span>{t("approvals_financial")}</span>
        </div>
        <div className={`mt-1 text-base font-bold ${total > 0 ? "text-fleet-coral-text" : "text-fleet-moss-text"}`}>{total}</div>
      </Link>
      {items.length > 0 && (
        <div className="mt-1.5 flex flex-col gap-0.5">
          {items.map((i) => (
            <form key={i.key} action={i.approveAction} className="flex items-center justify-between gap-2 text-3xs leading-tight">
              <span className="min-w-0 truncate text-fleet-ink">{i.label}</span>
              <span className="flex shrink-0 items-center gap-1">
                {i.amount && (
                  <span dir="ltr" className="text-fleet-ink">
                    {i.amount}
                  </span>
                )}
                <button
                  type="submit"
                  aria-label={t("approve")}
                  title={t("approve")}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-fleet-moss-text hover:bg-fleet-moss/15"
                >
                  <Check size={14} />
                </button>
              </span>
            </form>
          ))}
          {hidden > 0 && <Link href="/approvals?type=financial" className="text-3xs leading-tight text-fleet-ink/70">+{hidden}</Link>}
        </div>
      )}
    </div>
  );
}
