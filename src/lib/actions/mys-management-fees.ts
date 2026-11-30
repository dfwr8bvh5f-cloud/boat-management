"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireManagement } from "@/lib/auth";
import { todayLocalISO } from "@/lib/date-format";
import { convertHandledPeriod, currentPeriodFor } from "@/lib/mys-management-fees";
import type { MysManagementFeeTemplate, PaymentMethod } from "@/lib/types/database";

function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return !Number.isNaN(new Date(`${value}T00:00:00`).getTime());
}

// Every action here re-asserts management itself via requireManagement
// rather than trusting the page gate alone, same defense-in-depth every
// other MYS server action already has (see src/lib/actions/mys.ts).
function revalidateManagementFees() {
  revalidatePath("/mys");
  revalidatePath("/mys/debts");
}

// The "edit permanently" choice on the reminder popup - changes what this
// boat's management fee will default to from now on. The "edit just this
// time" choice never calls this at all; it only changes the value handed
// to createMysManagementFeeCharges below for that one row.
export async function updateMysManagementFeeTemplateAmount(templateId: string, amount: number) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_management_fee_templates").update({ amount }).eq("id", templateId);
  if (error) throw new Error(error.message);

  revalidateManagementFees();
}

// A new recurring charge for a fleet boat (the "New recurring charge" form on
// the Recurring charges page). startDate (optional) is the earliest date a charge
// can be scheduled - the frequency and billing day still decide the actual
// dates (see nextManagementFee). A boat can have one recurring charge per label
// (the table's unique (boat_id, charge_label)).
export async function createMysManagementFeeTemplate(input: {
  boatId: string;
  chargeLabel: string;
  amount: number;
  frequency: "monthly" | "quarterly" | "yearly";
  triggerDay: number | null;
  triggerMonth: number | null;
  startDate: string | null;
}): Promise<{ error: string } | undefined> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const { boatId, amount, frequency, triggerDay, triggerMonth, startDate } = input;
  const chargeLabel = input.chargeLabel.trim();
  if (!boatId) return { error: "Choose a boat" };
  if (!chargeLabel) return { error: "Enter what the charge is for" };
  if (!Number.isFinite(amount) || amount < 0) return { error: "Invalid amount" };
  if (frequency !== "monthly" && frequency !== "quarterly" && frequency !== "yearly") return { error: "Invalid frequency" };
  if (triggerDay != null && (!Number.isInteger(triggerDay) || triggerDay < 1 || triggerDay > 31)) return { error: "Invalid billing day" };
  if (frequency === "yearly") {
    if (triggerDay == null) return { error: "A yearly charge needs a billing day" };
    if (triggerMonth == null || !Number.isInteger(triggerMonth) || triggerMonth < 1 || triggerMonth > 12) {
      return { error: "A yearly charge needs a billing month" };
    }
  }
  if (startDate != null && !isValidISODate(startDate)) return { error: "Invalid start date" };

  const { error } = await supabase.from("mys_management_fee_templates").insert({
    boat_id: boatId,
    charge_label: chargeLabel,
    amount,
    frequency,
    trigger_day: triggerDay,
    trigger_month: frequency === "yearly" ? triggerMonth : null,
    // start_date only exists once 0140_mys_management_fee_start_date.sql is
    // applied; a rule without one never sends it.
    ...(startDate ? { start_date: startDate } : {}),
    active: true,
    created_by: profile.id,
  });
  if (error) {
    console.error("createMysManagementFeeTemplate failed", input, error);
    // unique (boat_id, charge_label)
    if (error.code === "23505") return { error: "This boat already has a recurring charge with that name" };
    return { error: error.message };
  }

  revalidateManagementFees();
}

// "Edit existing charges" window: changes a recurring charge's amount, how
// often it bills (monthly / quarterly / yearly) and the day it is billed on
// (a fixed day of the month, or the end of the month when triggerDay is null;
// a yearly charge also needs a month). Only FUTURE charges follow it - charges
// already created are never touched. Switching how often it bills re-expresses
// last_handled_period in the new frequency (convertHandledPeriod) so the next
// cycle follows on from the last billed one: nothing already handled is
// offered again and nothing after it is skipped.
export async function updateMysManagementFeeTemplateSchedule(
  templateId: string,
  input: {
    amount: number;
    frequency: "monthly" | "quarterly" | "yearly";
    triggerDay: number | null;
    triggerMonth: number | null;
    // Omit to leave the saved start date alone; null clears it.
    startDate?: string | null;
    // Omit to leave what the charge is for alone. Charges already created keep
    // their description; only future ones are named with it.
    chargeLabel?: string;
  }
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { amount, frequency, triggerDay, triggerMonth, startDate } = input;
  const chargeLabel = input.chargeLabel?.trim();
  if (input.chargeLabel !== undefined && !chargeLabel) return { error: "Enter what the charge is for" };
  if (!Number.isFinite(amount) || amount < 0) return { error: "Invalid amount" };
  if (startDate != null && !isValidISODate(startDate)) return { error: "Invalid start date" };
  if (frequency !== "monthly" && frequency !== "quarterly" && frequency !== "yearly") return { error: "Invalid frequency" };
  if (triggerDay != null && (!Number.isInteger(triggerDay) || triggerDay < 1 || triggerDay > 31)) return { error: "Invalid billing day" };
  if (frequency === "yearly") {
    if (triggerDay == null) return { error: "A yearly charge needs a billing day" };
    if (triggerMonth == null || !Number.isInteger(triggerMonth) || triggerMonth < 1 || triggerMonth > 12) {
      return { error: "A yearly charge needs a billing month" };
    }
  }

  const { data: existing, error: readError } = await supabase
    .from("mys_management_fee_templates")
    .select("frequency, last_handled_period")
    .eq("id", templateId)
    .single();
  if (readError || !existing) return { error: "Recurring charge not found" };

  const update: Partial<MysManagementFeeTemplate> = {
    amount,
    frequency,
    trigger_day: triggerDay,
    last_handled_period: convertHandledPeriod(existing.last_handled_period, existing.frequency, frequency),
  };
  // trigger_month only exists once 0139_mys_management_fee_yearly.sql is
  // applied; leave it out of monthly/quarterly saves so those work without it.
  if (frequency === "yearly") update.trigger_month = triggerMonth;
  // Likewise start_date needs 0140; only touched when the caller changed it.
  if (startDate !== undefined) update.start_date = startDate;
  if (chargeLabel) update.charge_label = chargeLabel;

  const { error } = await supabase.from("mys_management_fee_templates").update(update).eq("id", templateId);
  if (error) {
    console.error("updateMysManagementFeeTemplateSchedule failed", templateId, error);
    // unique (boat_id, charge_label)
    if (error.code === "23505") return { error: "This boat already has a recurring charge with that name" };
    return { error: error.message };
  }

  revalidateManagementFees();
}

// A debt she folded into a fee occurrence via the reminder's "+" button
// (mys-management-fee-reminder.tsx) - its amount and description are
// already inside the charge being created below, so the original row must
// disappear rather than also keep showing as a separate open debt.
// Re-verified against its real current state first, exactly like
// createMysInvoiceFromDebts's own lines do, since the UI's list can be
// slightly stale (the debt may have been settled or invoiced elsewhere
// since the page loaded) - a debt that's no longer open is just skipped.
async function absorbOtherDebt(
  supabase: Awaited<ReturnType<typeof createClient>>,
  debt: { kind: "charge" | "ad_hoc"; id: string }
) {
  if (debt.kind === "charge") {
    const { data: expense } = await supabase
      .from("expenses")
      .select("id, paid_by, bill_to_mys, status, is_payment_plan, mys_invoice_id, mys_charge_settled_at")
      .eq("id", debt.id)
      .single();
    if (
      !expense ||
      expense.paid_by !== "management" ||
      !expense.bill_to_mys ||
      expense.status !== "approved" ||
      expense.is_payment_plan ||
      expense.mys_invoice_id ||
      expense.mys_charge_settled_at
    )
      return;
    const { error } = await supabase.from("expenses").delete().eq("id", debt.id);
    if (error) console.error("absorbOtherDebt: failed to remove absorbed charge", debt, error);
  } else {
    const { data: charge } = await supabase.from("mys_ad_hoc_charges").select("id, status, invoice_id").eq("id", debt.id).single();
    if (!charge || charge.status !== "unpaid" || charge.invoice_id) return;
    const { error } = await supabase.from("mys_ad_hoc_charges").delete().eq("id", debt.id);
    if (error) console.error("absorbOtherDebt: failed to remove absorbed ad-hoc charge", debt, error);
  }
}

// The reminder popup's "Add to debts" button - creates one real boat
// expense per row (same paid_by='management'/bill_to_mys=true/status=
// 'approved' shape createMysAdHocCharge's matched-boat branch already
// uses, so it shows up on /mys/debts and that boat's own Expenses list
// exactly like any other MYS-initiated charge), then stamps
// last_handled_period so this period's reminder stops firing. Best-effort
// per row - one boat's insert failing doesn't lose the rest.
export async function createMysManagementFeeCharges(
  rows: {
    templateId: string;
    boatId: string;
    amount: number;
    description: string;
    period: string;
    expenseDate?: string;
    paymentMethod?: PaymentMethod | null;
    notes?: string | null;
    attachedDebts?: { kind: "charge" | "ad_hoc"; id: string }[];
  }[]
) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const today = todayLocalISO();
  const now = new Date().toISOString();
  const errors: string[] = [];

  for (const row of rows) {
    const { error: expenseError } = await supabase.from("expenses").insert({
      boat_id: row.boatId,
      description: row.description,
      amount: row.amount,
      category: "management",
      paid_by: "management",
      bill_to_mys: true,
      expense_date: row.expenseDate || today,
      payment_method: row.paymentMethod ?? null,
      notes: row.notes ?? null,
      status: "approved",
      created_by: profile.id,
      approved_by: profile.id,
      approved_at: now,
      mys_management_fee_template_id: row.templateId,
    });
    if (expenseError) {
      console.error("createMysManagementFeeCharges: failed to create charge", row, expenseError);
      errors.push(row.description);
      continue;
    }
    const { error: templateError } = await supabase
      .from("mys_management_fee_templates")
      .update({ last_handled_period: row.period })
      .eq("id", row.templateId);
    if (templateError) console.error("createMysManagementFeeCharges: failed to stamp last_handled_period", row, templateError);
    for (const debt of row.attachedDebts ?? []) await absorbOtherDebt(supabase, debt);
    revalidatePath(`/boats/${row.boatId}/finance/expenses`);
  }

  revalidateManagementFees();
  return errors.length > 0 ? { errors } : undefined;
}

// The reminder popup's "delete this row" action - skips this one boat for
// the current period only (stamps last_handled_period without creating a
// charge), so it stops showing up until the next period's own reminder.
// Never touches the template's stored amount.
export async function skipMysManagementFeePeriod(templateId: string, period: string) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_management_fee_templates").update({ last_handled_period: period }).eq("id", templateId);
  if (error) throw new Error(error.message);

  revalidateManagementFees();
}

// Stops (or resumes) a boat's recurring charge - for a boat MYS no longer
// services. A stopped template is skipped by computeDueManagementFee, so no
// reminder is ever raised for it; charges already created are never touched.
// Resuming does NOT backfill the period it was stopped for: last_handled_period
// is moved up to the current period (never backwards), so the next reminder is
// the next cycle's, exactly like a template that has been kept up to date.
export async function setMysManagementFeeTemplateActive(templateId: string, active: boolean) {
  await requireManagement();
  const supabase = await createClient();

  const update: { active: boolean; last_handled_period?: string } = { active };
  if (active) {
    const { data: template, error: fetchError } = await supabase
      .from("mys_management_fee_templates")
      .select("frequency, last_handled_period")
      .eq("id", templateId)
      .single();
    if (fetchError || !template) throw new Error(fetchError?.message ?? "Billing template not found");
    const [y, m, d] = todayLocalISO().split("-").map(Number);
    const current = currentPeriodFor(template.frequency, new Date(y, m - 1, d));
    if (!template.last_handled_period || template.last_handled_period < current) update.last_handled_period = current;
  }

  const { error } = await supabase.from("mys_management_fee_templates").update(update).eq("id", templateId);
  if (error) throw new Error(error.message);

  revalidateManagementFees();
}
