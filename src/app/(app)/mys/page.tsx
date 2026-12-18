import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ReportKpiCard } from "@/components/report-kpi-card";
import { MysDashboardBudget } from "@/components/mys-dashboard-budget";
import { MysManagementFeeReminder } from "@/components/mys-management-fee-reminder";
import { MysRecurringChargesLink } from "@/components/mys-recurring-charges-link";
import { MysUpcomingBilling } from "@/components/mys-upcoming-billing";
import { getTranslator } from "@/lib/i18n/locale";
import { localDateToISO, thisMonthYearBounds, todayLocalISO } from "@/lib/date-format";
import { formatCurrency } from "@/lib/money";
import { computeDueManagementFee, nextManagementFee } from "@/lib/mys-management-fees";
import { loadOpenMysDebtsTotals } from "@/lib/mys-debts-data";

export default async function MysDashboardPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { t, locale } = await getTranslator();

  const { thisMonth, thisYear, firstOfNextMonth } = thisMonthYearBounds();
  // Budget charts year: current year by default, ?year= to look at another (e.g. 2027, the planned year).
  const requestedYear = Number((await searchParams).year);
  const chartsYear = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100 ? requestedYear : Number(thisYear);

  const supabase = await createClient();

  const [
    { data: expensesThisYear },
    { data: incomeThisYear },
    openDebts,
    { data: feeTemplates },
  ] = await Promise.all([
    supabase
      .from("mys_expenses")
      .select("amount, expense_date")
      .gte("expense_date", `${thisYear}-01-01`)
      .lte("expense_date", `${thisYear}-12-31`),
    supabase
      .from("mys_income")
      .select("amount, income_date")
      .gte("income_date", `${thisYear}-01-01`)
      .lte("income_date", `${thisYear}-12-31`),
    // The same total /mys/debts shows (shared rules, see
    // src/lib/mys-debts.ts) - this KPI used to run its own, simpler copy of
    // the maths and read far higher than the page it links to.
    loadOpenMysDebtsTotals(supabase),
    // Doesn't depend on anything above (only on today's date, computed
    // locally below) - batched into this same round-trip instead of
    // running as its own sequential await afterwards.
    supabase.from("mys_management_fee_templates").select("*").order("created_at"),
  ]);

  const sum = (rows: { amount: number }[] | null) => (rows ?? []).reduce((s, r) => s + r.amount, 0);

  const expensesThisMonthRows = (expensesThisYear ?? []).filter(
    (e) => e.expense_date && e.expense_date >= thisMonth && e.expense_date < firstOfNextMonth
  );
  const incomeThisMonthRows = (incomeThisYear ?? []).filter((i) => i.income_date >= thisMonth && i.income_date < firstOfNextMonth);

  const expensesThisMonthTotal = sum(expensesThisMonthRows);
  const expensesThisYearTotal = sum(expensesThisYear);
  const incomeThisMonthTotal = sum(incomeThisMonthRows);
  const incomeThisYearTotal = sum(incomeThisYear);

  const outstandingDebtsTotal = openDebts.total;
  // Status of each period: income minus expenses (profit when >= 0, loss otherwise).
  const monthNet = Math.round((incomeThisMonthTotal - expensesThisMonthTotal) * 100) / 100;
  const yearNet = Math.round((incomeThisYearTotal - expensesThisYearTotal) * 100) / 100;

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

  // Active recurring charges whose next charge falls due within the coming
  // month (already-due ones included), soonest first.
  const horizon = new Date(todayAthens);
  horizon.setDate(horizon.getDate() + 31);
  const upcomingBilling = activeFeeTemplates
    .map((tpl) => {
      const next = nextManagementFee(tpl);
      return {
        id: tpl.id,
        boatName: boatNameById.get(tpl.boat_id) ?? "",
        description: next.description,
        due: next.dueDate,
        dueDate: localDateToISO(next.dueDate.getFullYear(), next.dueDate.getMonth(), next.dueDate.getDate()),
        amount: tpl.amount,
      };
    })
    .filter((r) => r.due <= horizon)
    .sort((a, b) => a.due.getTime() - b.due.getTime() || a.boatName.localeCompare(b.boatName, "en", { sensitivity: "base" }))
    .map(({ due: _due, ...r }) => r);

  const kpis = (
  // Income next to expenses, then the status (profit / loss) of that same period: month on the first row, year on the second. Expenses read as a negative in red; the status is green for profit, red for a loss.
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        <ReportKpiCard label={t("mys_income_month")} value={formatCurrency(incomeThisMonthTotal)} tone="positive" href="/mys/income" compact />
        <ReportKpiCard label={t("mys_expenses_month")} value={formatCurrency(-expensesThisMonthTotal)} tone="negative" href="/mys/expenses" compact />
        <ReportKpiCard
          label={t(monthNet >= 0 ? "mys_profit_month" : "mys_loss_month")}
          value={formatCurrency(monthNet)}
          tone={monthNet >= 0 ? "positive" : "negative"}
          compact
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <ReportKpiCard label={t("mys_income_year")} value={formatCurrency(incomeThisYearTotal)} tone="positive" href="/mys/income" compact />
        <ReportKpiCard label={t("mys_expenses_year")} value={formatCurrency(-expensesThisYearTotal)} tone="negative" href="/mys/expenses" compact />
        <ReportKpiCard
          label={t(yearNet >= 0 ? "mys_profit_year" : "mys_loss_year")}
          value={formatCurrency(yearNet)}
          tone={yearNet >= 0 ? "positive" : "negative"}
          compact
        />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <ReportKpiCard label={t("mys_outstanding_debts")} value={formatCurrency(outstandingDebtsTotal)} tone="negative" href="/mys/debts" compact />
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("mys_dashboard_title")} />

      <MysManagementFeeReminder
        dueRows={dueManagementFees}
        locale={locale}
        actions={reminderVisible ? pageActions : undefined}
      />

      <MysDashboardBudget year={chartsYear} kpis={kpis} upcomingBilling={<MysUpcomingBilling rows={upcomingBilling} locale={locale} />} />
    </div>
  );
}
