import { redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PrintButton } from "@/components/print-button";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getTranslator } from "@/lib/i18n/locale";
import { formatDateDisplay, todayLocalISO } from "@/lib/date-format";
import { getMysExpenseCategoryLabels, MYS_EXPENSE_CATEGORIES } from "@/lib/labels";
import { ALL_MONTHS, behalfPlan, commissionByMonth, incomeAnnual, incomeByMonth, plannedByMonth, sumAnnual } from "@/lib/mys-budget";
import { MYS_COMPANY_INFO } from "@/lib/mys-company-info";
import { round2 } from "@/lib/money";
import type { MysBudgetIncomeKind, MysBudgetIncomeLine, MysBudgetLine } from "@/lib/types/database";

const INCOME_KIND_LABEL: Record<MysBudgetIncomeKind, string> = {
  management_fee: "Management fees",
  storage: "Storage fees",
  commission: "Supplier commissions",
  other: "Other income",
};

const money = (n: number) => `€${n.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

// Printable "expected income vs expenses" report for one budget year - same
// English, LTR, logo-on-top document layout as the statements of account.
// Planned figures only (what the budget pages hold); excludes VAT.
export default async function MysBudgetReportPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");
  const { t, locale } = await getTranslator();
  const { year: yearParam } = await searchParams;
  const requested = Number(yearParam);
  const year = Number.isInteger(requested) && requested >= 2000 && requested <= 2100 ? requested : 2027;

  const supabase = await createClient();
  const [{ data: lineRows, error: linesError }, { data: incomeRows, error: incomeError }] = await Promise.all([
    supabase.from("mys_budget_lines").select("*").eq("year", year),
    supabase.from("mys_budget_income_lines").select("*").eq("year", year),
  ]);
  if (linesError || incomeError) {
    console.error("MYS budget report: loading budget failed (are migrations 0143/0144 applied?)", linesError ?? incomeError);
    return (
      <p role="alert" className="rounded-xl border border-fleet-coral/40 bg-white p-4 text-sm text-fleet-coral-text">
        {t("mys_budget_load_error")}
      </p>
    );
  }
  const lines = (lineRows ?? []) as MysBudgetLine[];
  const incomeLines = (incomeRows ?? []) as MysBudgetIncomeLine[];
  const operating = lines.filter((l) => l.category !== "boat_payment");
  const behalfLines = lines.filter((l) => l.category === "boat_payment");

  const labels = getMysExpenseCategoryLabels("en");
  const categories = MYS_EXPENSE_CATEGORIES.filter((c) => c !== "boat_payment")
    .map((c) => ({ label: labels[c], amount: sumAnnual(operating.filter((l) => l.category === c)) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);
  const incomeSources = (Object.keys(INCOME_KIND_LABEL) as MysBudgetIncomeKind[])
    .map((k) => ({ label: INCOME_KIND_LABEL[k], amount: incomeAnnual(incomeLines.filter((l) => l.kind === k)) }))
    .filter((s) => s.amount > 0);
  const behalf = behalfPlan(behalfLines);
  if (behalf.margin > 0) incomeSources.push({ label: "Profit on behalf payments", amount: behalf.margin });

  const totalExpenses = sumAnnual(operating);
  const totalIncome = round2(incomeAnnual(incomeLines) + behalf.margin);
  const result = round2(totalIncome - totalExpenses);

  const commission = commissionByMonth(behalfLines);
  const monthIncome = incomeByMonth(incomeLines).map((v, i) => round2(v + commission[i]));
  const monthExpenses = plannedByMonth(operating);
  const monthNames = ALL_MONTHS.map((m) => new Date(2000, m - 1, 1).toLocaleString("en-US", { month: "short" }));

  const th = "border-b border-fleet-border px-2 py-2 text-start";
  const td = "border-b border-dotted border-fleet-border px-2 py-1.5";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between print:hidden">
        <BackLink href={`/mys/budget?year=${year}`} label={t("mys_nav_budget")} />
        <PrintButton locale={locale} />
      </div>

      <div dir="ltr" className="rounded-xl border border-fleet-border bg-white p-6 text-sm text-fleet-navy sm:p-10 print:border-0 print:p-0">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mys-logo.png" alt="" className="h-14 w-14 shrink-0 object-contain" />
            <div>
              <div className="font-bold">{MYS_COMPANY_INFO.name}</div>
              <div className="text-xs text-fleet-ink">{MYS_COMPANY_INFO.tagline}</div>
            </div>
          </div>
          <div className="text-end">
            <div className="text-lg font-bold">Budget {year}: Expected Income vs Expenses</div>
            <div className="text-xs text-fleet-ink">Amounts in €, income excluding VAT</div>
            <div className="text-xs text-fleet-ink">Generated: {formatDateDisplay(todayLocalISO())}</div>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-3 gap-3 rounded-lg bg-fleet-paper p-4 text-center">
          <div>
            <div className="text-2xs font-bold uppercase tracking-wide text-fleet-ink">Expected Income</div>
            <div className="text-lg font-bold text-fleet-moss-text">{money(totalIncome)}</div>
          </div>
          <div>
            <div className="text-2xs font-bold uppercase tracking-wide text-fleet-ink">Operating Expenses</div>
            <div className="text-lg font-bold">{money(totalExpenses)}</div>
          </div>
          <div>
            <div className="text-2xs font-bold uppercase tracking-wide text-fleet-ink">{result >= 0 ? "Surplus" : "Shortfall"}</div>
            <div className={`text-lg font-bold ${result < 0 ? "text-fleet-coral-text" : "text-fleet-moss-text"}`}>{money(Math.abs(result))}</div>
          </div>
        </div>

        {([["Expected Income by Source", incomeSources, totalIncome], ["Expenses by Category", categories, totalExpenses]] as const).map(([title, rows, total]) => (
          <div key={title} className="mb-6">
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-fleet-ink">{title}</div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-fleet-paper">
                  <th className={th}>Item</th>
                  <th className={`${th} text-end`}>Annual</th>
                  <th className={`${th} text-end`}>Share</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label}>
                    <td className={td}>{r.label}</td>
                    <td className={`${td} text-end`}>{money(r.amount)}</td>
                    <td className={`${td} text-end`}>{total > 0 ? Math.round((r.amount / total) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold">
                  <td className="px-2 py-2 text-end">Total</td>
                  <td className="px-2 py-2 text-end">{money(total)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ))}

        <div>
          <div className="mb-2 text-xs font-bold uppercase tracking-wide text-fleet-ink">Month by Month</div>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-fleet-paper">
                <th className={th} />
                {monthNames.map((n) => (
                  <th key={n} className={`${th} text-end`}>{n}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className={`${td} font-semibold`}>Income</td>
                {monthIncome.map((v, i) => (
                  <td key={i} className={`${td} text-end`}>{Math.round(v).toLocaleString("en-US")}</td>
                ))}
              </tr>
              <tr>
                <td className={`${td} font-semibold`}>Expenses</td>
                {monthExpenses.map((v, i) => (
                  <td key={i} className={`${td} text-end`}>{Math.round(v).toLocaleString("en-US")}</td>
                ))}
              </tr>
              <tr className="font-bold">
                <td className={td}>Result</td>
                {monthIncome.map((v, i) => {
                  const r = round2(v - monthExpenses[i]);
                  return (
                    <td key={i} className={`${td} text-end ${r < 0 ? "text-fleet-coral-text" : "text-fleet-moss-text"}`}>
                      {r < 0 ? "−" : ""}
                      {Math.abs(Math.round(r)).toLocaleString("en-US")}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>

        <p className="mt-6 text-2xs text-fleet-ink">
          Planned figures from the MYS budget. Profit on behalf payments counts only lines with a client price. Supplier commissions are the monthly average of
          Sep–Nov 2026. Income tax and VAT are not yet included (awaiting the accountant).
        </p>
      </div>
    </div>
  );
}
