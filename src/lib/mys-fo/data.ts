import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { loadOpenMysDebtsTotals } from "@/lib/mys-debts-data";
import { todayLocalISO } from "@/lib/date-format";
import type { Database } from "@/lib/types/database";
import type { FoData } from "./types";

// Reads every row the Financial Overview is computed from. Nothing is cached
// or pre-aggregated: totals are rebuilt from these rows on each page load, so
// the report follows any income / expense / commission edit automatically.
// Paged with fetchAllRows (Supabase silently truncates a plain select at
// 1000 rows, which would quietly drop records from a financial report).
export async function loadFinancialOverviewData(supabase: SupabaseClient<Database>): Promise<FoData> {
  const [
    income,
    expenses,
    commissions,
    commissionPayments,
    invoices,
    invoiceLines,
    invoicePayments,
    debtSettlements,
    salaryPeriods,
    boats,
    clients,
    technicians,
    mysStaff,
    openDebts,
  ] = await Promise.all([
    fetchAllRows<FoData["income"][number]>((from, to) =>
      supabase
        .from("mys_income")
        .select("id, description, category, amount, income_date, client_name, payment_method, mys_invoice_id, linked_expense_id, linked_ad_hoc_charge_id, linked_commission_id, notes")
        .order("id")
        .range(from, to)
    ),
    fetchAllRows<FoData["expenses"][number]>((from, to) =>
      supabase
        .from("mys_expenses")
        .select("id, category, subcategory, description, amount, expense_date, payment_method, client_name, markup_percent, client_price, linked_expense_id, linked_ad_hoc_charge_id, invoice_number, notes, recurring_template_id, is_payment_plan")
        .is("archived_at", null)
        .order("id")
        .range(from, to)
    ),
    fetchAllRows<FoData["commissions"][number]>((from, to) =>
      supabase
        .from("mys_supplier_commissions")
        .select("id, supplier_name, invoice_date, invoice_amount, commission_percent, commission_amount, vat_percent, vat_amount, total_amount, status, paid_date, notes")
        .order("id")
        .range(from, to)
    ),
    fetchAllRows<FoData["commissionPayments"][number]>((from, to) =>
      supabase.from("mys_commission_payments").select("commission_id, amount, paid_date, mys_income_id").order("id").range(from, to)
    ),
    fetchAllRows<FoData["invoices"][number]>((from, to) =>
      supabase.from("mys_invoices").select("id, invoice_number, client_name, description, amount, vat_amount, status").neq("status", "void").order("id").range(from, to)
    ),
    fetchAllRows<FoData["invoiceLines"][number]>((from, to) =>
      supabase.from("mys_invoice_lines").select("invoice_id, description, amount, vat_amount, source_type, source_id").order("id").range(from, to)
    ),
    fetchAllRows<FoData["invoicePayments"][number]>((from, to) =>
      supabase.from("mys_invoice_payments").select("invoice_id, amount, paid_date, mys_income_id").order("id").range(from, to)
    ),
    fetchAllRows<FoData["debtSettlements"][number]>((from, to) =>
      supabase.from("mys_debt_settlements").select("expense_id, ad_hoc_charge_id, amount, paid_date, mys_income_id").order("id").range(from, to)
    ),
    fetchAllRows<FoData["salaryPeriods"][number]>((from, to) =>
      supabase
        .from("salary_periods")
        .select("mys_staff_id, period_month, linked_cash_mys_expense_id, linked_bank_mys_expense_id")
        .not("mys_staff_id", "is", null)
        .order("id")
        .range(from, to)
    ),
    supabase.from("boats").select("id, name, status").order("name"),
    supabase.from("mys_clients").select("name").order("name"),
    supabase.from("technicians").select("name").order("name"),
    supabase.from("mys_staff").select("id, name"),
    loadOpenMysDebtsTotals(supabase),
  ]);

  for (const [name, res] of [["boats", boats], ["clients", clients], ["technicians", technicians], ["staff", mysStaff]] as const) {
    if (res.error) {
      console.error(`loadFinancialOverviewData: ${name} query failed:`, res.error.message);
      throw new Error(res.error.message);
    }
  }

  return {
    today: todayLocalISO(),
    boats: boats.data ?? [],
    clientNames: (clients.data ?? []).map((c) => c.name),
    supplierNames: (technicians.data ?? []).map((t) => t.name),
    income,
    expenses,
    commissions,
    commissionPayments,
    invoices,
    invoiceLines,
    invoicePayments,
    debtSettlements,
    salaryPeriods,
    mysStaff: mysStaff.data ?? [],
    openDebts,
  };
}
