import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTranslator } from "@/lib/i18n/locale";
import { MysBackLink } from "@/components/mys-back-link";
import { MysFinancialOverview } from "@/components/mys-fo/overview";
import { loadFinancialOverviewData } from "@/lib/mys-fo/data";

// Management-only (same gate as every /mys page). Rows are read fresh on each
// request, so the report always reflects the latest income, expenses and
// supplier commissions.
export default async function MysFinancialOverviewPage() {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { locale } = await getTranslator();
  const supabase = await createClient();
  const data = await loadFinancialOverviewData(supabase);

  return (
    <div className="flex flex-col gap-3">
      <MysBackLink locale={locale} />
      <MysFinancialOverview data={data} locale={locale} />
    </div>
  );
}
