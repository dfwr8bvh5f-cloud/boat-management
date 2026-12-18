import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MysDashboardBudget } from "@/components/mys-dashboard-budget";
import { MysManagementFeeReminder } from "@/components/mys-management-fee-reminder";
import { MysRecurringChargesLink } from "@/components/mys-recurring-charges-link";
import { MysUpcomingBilling } from "@/components/mys-upcoming-billing";
import { getTranslator } from "@/lib/i18n/locale";
import { thisMonthYearBounds, todayLocalISO } from "@/lib/date-format";
import { computeDueManagementFee } from "@/lib/mys-management-fees";
import { loadOpenMysDebtsTotals } from "@/lib/mys-debts-data";

export default async function MysDashboardPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { t, locale } = await getTranslator();

  const { thisYear } = thisMonthYearBounds();
  // Budget charts year: current year by default, ?year= to look at another (e.g. 2027, the planned year).
  const requestedYear = Number((await searchParams).year);
  const chartsYear = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100 ? requestedYear : Number(thisYear);

  const supabase = await createClient();

  const [
    openDebts,
    { data: feeTemplates },
  ] = await Promise.all([
    // The same total /mys/debts shows (shared rules, see
    // src/lib/mys-debts.ts) - this KPI used to run its own, simpler copy of
    // the maths and read far higher than the page it links to.
    loadOpenMysDebtsTotals(supabase),
    // Doesn't depend on anything above (only on today's date, computed
    // locally below) - batched into this same round-trip instead of
    // running as its own sequential await afterwards.
    supabase.from("mys_management_fee_templates").select("*").order("created_at"),
  ]);

  const outstandingDebtsTotal = openDebts.total;
  // Management-fee billing reminder (see src/lib/mys-management-fees.ts) -
  // evaluated here in "today, in Athens" calendar terms (see
  // todayLocalISO's own comment on why), never the server process's own
  // timezone, so the reminder fires on the right day regardless of where
  // this happens to be deployed.
  const [todayYear, todayMonth, todayDay] = todayLocalISO().split("-").map(Number);
  const todayAthens = new Date(todayYear, todayMonth - 1, todayDay);
  // `feeTemplates` holds every template, stopped ones included (for the
  // recurring-billing panel); only the active ones can ever be due.
  const activeFeeTemplates = (feeTemplates ?? []).filter((tpl) => tpl.active);
  const feeTemplateBoatIds = [...new Set((feeTemplates ?? []).map((tpl) => tpl.boat_id))];
  const { data: feeTemplateBoats } =
    feeTemplateBoatIds.length > 0
      ? await supabase.from("boats").select("id, name").in("id", feeTemplateBoatIds)
      : { data: [] as { id: string; name: string }[] };
  const boatNameById = new Map((feeTemplateBoats ?? []).map((b) => [b.id, b.name]));
  const dueManagementFees = activeFeeTemplates
    .map((tpl) => {
      const due = computeDueManagementFee(tpl, todayAthens);
      if (!due) return null;
      return { ...due, boatName: boatNameById.get(tpl.boat_id) ?? "" };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  // The recurring-charges pencil lives inside the "time to charge" frame
  // while it is shown; with nothing due (no frame) it stays in the title row.
  const reminderVisible = dueManagementFees.length > 0;
  const pageActions = <MysRecurringChargesLink locale={locale} />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("mys_dashboard_title")} />
      <MysDashboardBudget year={chartsYear} debtsTotal={outstandingDebtsTotal} upcomingBilling={
          reminderVisible ? (
            <MysManagementFeeReminder dueRows={dueManagementFees} locale={locale} actions={pageActions} />
          ) : (
            <MysUpcomingBilling locale={locale} />
          )
        } />
    </div>
  );
}
