"use server";

import { clampDiscountPercent, invoiceLineAmount } from "@/lib/invoice-lines";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireManagement } from "@/lib/auth";
import { getTranslator } from "@/lib/i18n/locale";
import { revalidateAll as revalidateBoatExpenses } from "@/lib/actions/expenses";
import { deleteExpenseRow } from "@/lib/expense-delete";
import { syncMysExpenseFromDebtEdit } from "@/lib/mys-debt-sync";
import { addMysSupplierCommissionPayment, syncMysCommissionPaidStatus } from "@/lib/actions/mys-commissions";
import { missingPaymentFields } from "@/lib/mys-payment-validation";
import { emptyToNull, emptyToUndefined } from "@/lib/form-utils";
import { todayLocalISO } from "@/lib/date-format";
import { round2 } from "@/lib/money";
import { checkDebtsFitInvoice } from "@/lib/mys-invoice-debt-link";
import { MYS_SUBCATEGORIES_BY_CATEGORY } from "@/lib/labels";
import type { ExpenseCategory, MysExpenseCategory, MysIncome, PaymentMethod, RecurrenceFrequency } from "@/lib/types/database";

// Every page in this module is management-only (see each page's own
// `requireProfile` + role check), and every action here re-asserts that
// itself via requireManagement rather than trusting the page gate alone -
// same defense-in-depth every other server action in this app already has.
function revalidateAll() {
  revalidatePath("/mys");
  revalidatePath("/mys/expenses");
  revalidatePath("/mys/income");
  // A create/edit/delete of an unlinked income (no debt link - see
  // linkMysIncomeToDebt) changes each client's net tile total on
  // /mys/debts too now (see creditsByClient, src/app/(app)/mys/debts/
  // page.tsx). Cheap to always include here rather than threading through
  // whether this particular income happened to be unlinked.
  revalidatePath("/mys/debts");
}

function revalidateDebts() {
  revalidatePath("/mys");
  revalidatePath("/mys/debts");
}

// Signed upload URL for a MYS expense's own receipt - same direct-to-
// storage pattern as createExpenseUploadUrl (src/lib/actions/expenses.ts),
// just under a "mys/" prefix in the same shared "receipts" bucket instead
// of a boat_id one (see 0073_mys_module.sql for why no new bucket/policy
// was needed).
export async function createMysExpenseUploadUrl(fileName: string) {
  await requireManagement();
  const supabase = await createClient();
  const safeName = fileName.replace(/[^\w.\-]+/g, "_");
  const storagePath = `mys/${Date.now()}_${safeName}`;
  const { data, error } = await supabase.storage.from("receipts").createSignedUploadUrl(storagePath);
  if (error) throw new Error(error.message);
  return { path: storagePath, token: data.token };
}

// Shared by createMysExpense and updateMysExpense: category/subcategory,
// plus the "boat_payment" category's own fields. client_price is always
// derived here from amount * (1 + markup_percent/100), never trusted from
// the client directly - the browser only sends amount and markup_percent,
// see mys-expenses-manager.tsx's live-preview computation for why it can
// still show the same number instantly without waiting on this.
export async function readMysExpenseFields(formData: FormData) {
  // Nullable ("not decided yet") - same reasoning as the boat side's own
  // category/expense_date. See 0088_mys_expense_category_date_optional.sql.
  const category = emptyToNull(formData.get("category")) as MysExpenseCategory | null;
  const amount = Number(formData.get("amount") ?? 0);
  const isBoatPayment = category === "boat_payment";
  const markupPercent = isBoatPayment ? Number(formData.get("markup_percent") ?? 0) || null : null;
  // Set only when she typed the final charge price directly ("Charge
  // price" mode in the form, mys-expenses-manager.tsx) rather than picking
  // a markup% - that price is then the one actually billed, verbatim,
  // never recomputed from markup_percent (which is still derived and
  // stored alongside it, but purely as the informational "implied profit%"
  // shown on the row - never the source of the amount owed). Previously
  // every "Charge price" entry was silently converted into a markup% and
  // the price rebuilt from THAT, which could land a cent or two off a
  // round number she explicitly typed (confirmed live: 800 on a 600 cost
  // became 799.98 via a 33.33%-rounded markup).
  const explicitClientPrice = isBoatPayment ? Number(formData.get("client_price_input") ?? 0) || null : null;

  return {
    category,
    subcategory: category && MYS_SUBCATEGORIES_BY_CATEGORY[category] ? emptyToNull(formData.get("subcategory")) : null,
    description: String(formData.get("description") ?? "").trim(),
    amount,
    expense_date: emptyToNull(formData.get("expense_date")),
    payment_method: emptyToNull(formData.get("payment_method")) as PaymentMethod | null,
    client_name: isBoatPayment ? emptyToNull(formData.get("client_name")) : null,
    markup_percent: markupPercent,
    client_price: explicitClientPrice != null ? round2(explicitClientPrice) : isBoatPayment && markupPercent != null ? round2(amount * (1 + markupPercent / 100)) : null,
    invoice_number: emptyToNull(formData.get("invoice_number")),
    notes: emptyToNull(formData.get("notes")),
  };
}

// A "boat_payment" expense's client_name is checked against the fleet's
// real boats, same match-or-fallback lookup createMysAdHocCharge already
// uses:
//  - a match mirrors a row onto that boat's own ledger - what the boat
//    actually owes back, at the marked-up figure, with no payment_method
//    (never paid from the boat's own bank/cash) and its receipt withheld
//    the moment a markup is applied (it would reveal the real cost).
//  - no match (a genuinely outside client) mirrors a mys_ad_hoc_charges row
//    instead, so it still shows up as an open debt on /mys/debts even
//    though there's no real boat to attach an expense to.
// Both branches are best-effort: a failure here is logged, not thrown -
// the mys_expenses row (the primary intent) is already saved.
export async function mirrorBoatPaymentExpense(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  mysExpenseId: string,
  fields: Awaited<ReturnType<typeof readMysExpenseFields>>,
  receiptPath: string | null
) {
  if (fields.category !== "boat_payment" || !fields.client_name) return;

  const { data: matchedBoat } = await supabase.from("boats").select("id").eq("name", fields.client_name).maybeSingle();

  if (matchedBoat) {
    const now = new Date().toISOString();
    const { data: boatExpense, error: boatExpenseError } = await supabase
      .from("expenses")
      .insert({
        boat_id: matchedBoat.id,
        description: fields.description,
        amount: fields.client_price ?? fields.amount,
        // Left unset ("not decided yet") rather than guessed as "management" -
        // she picks the real category herself on the boat's own expense list,
        // same nullable-category treatment expenses already support
        // (0058_expense_category_optional.sql). The MYS logo badge on that
        // row (expenses-manager.tsx, driven by paid_by='management' below)
        // is what marks it as hers to categorize.
        category: null,
        paid_by: "management",
        // A genuine MYS-initiated client charge, not a routine boat cost -
        // always a real debt owed back, unlike most paid_by='management'
        // rows entered directly on the boat's own expense form. See
        // Expense.bill_to_mys / 0099_expense_bill_to_mys.sql.
        bill_to_mys: true,
        expense_date: fields.expense_date,
        // Carries over whatever payment_method this MYS expense already has
        // at creation time (null if it hasn't been marked paid yet) - MYS is
        // the source of truth for a linked expense's own payment state (see
        // the matching sync in updateMysExpense), so an expense entered and
        // marked paid in the same submission shouldn't need a second edit
        // just to reach the boat page as paid.
        payment_method: fields.payment_method,
        status: "approved",
        created_by: profileId,
        approved_by: profileId,
        approved_at: now,
        receipt_path: fields.markup_percent ? null : receiptPath,
      })
      .select("id")
      .single();

    if (boatExpenseError || !boatExpense) {
      console.error("mirrorBoatPaymentExpense: failed to insert mirrored boat expense", boatExpenseError);
      return;
    }

    const { error: linkError } = await supabase.from("mys_expenses").update({ linked_expense_id: boatExpense.id }).eq("id", mysExpenseId);
    if (linkError) console.error("mirrorBoatPaymentExpense: failed to link mys_expenses row to mirrored boat expense", linkError);

    revalidatePath(`/boats/${matchedBoat.id}/finance/expenses`);
    revalidatePath(`/boats/${matchedBoat.id}`);
    revalidateDebts();
    return;
  }

  const { data: adHocCharge, error: adHocError } = await supabase
    .from("mys_ad_hoc_charges")
    .insert({
      client_name: fields.client_name,
      description: fields.description,
      amount: fields.client_price ?? fields.amount,
      charge_date: fields.expense_date ?? undefined,
      created_by: profileId,
    })
    .select("id")
    .single();

  if (adHocError || !adHocCharge) {
    console.error("mirrorBoatPaymentExpense: failed to insert ad-hoc debt charge", adHocError);
    return;
  }

  const { error: linkError } = await supabase
    .from("mys_expenses")
    .update({ linked_ad_hoc_charge_id: adHocCharge.id })
    .eq("id", mysExpenseId);
  if (linkError) console.error("mirrorBoatPaymentExpense: failed to link mys_expenses row to ad-hoc debt charge", linkError);

  revalidateDebts();
}

// Shared by createMysExpense: if the recurring-expense checkbox is set,
// creates a new monthly template from this occurrence's own shared fields
// and links the expense back to it (recurring_template_id) - mirrors
// maybeCreateRecurringTemplate (src/lib/actions/expenses.ts) for the boat
// side, just scoped to mys_expenses/mys_expense_recurring_templates
// instead. Best-effort: a failure here doesn't roll back the expense
// itself, which has already been saved successfully by the caller.
async function maybeCreateMysRecurringTemplate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  expenseId: string,
  formData: FormData,
  fields: Awaited<ReturnType<typeof readMysExpenseFields>>,
  createdBy: string | null
) {
  if (formData.get("is_recurring") !== "on") return;
  const nextDueDate = emptyToNull(formData.get("recurring_next_date"));
  if (!nextDueDate) return;
  const dayOfMonth = Number(nextDueDate.split("-")[2]);
  const frequency = (String(formData.get("recurring_frequency") ?? "monthly") as RecurrenceFrequency) || "monthly";
  const endDate = emptyToNull(formData.get("recurring_end_date"));

  const { data: template, error: templateError } = await supabase
    .from("mys_expense_recurring_templates")
    .insert({
      category: fields.category,
      subcategory: fields.subcategory,
      description: fields.description,
      invoice_number: fields.invoice_number,
      amount: fields.amount,
      payment_method: fields.payment_method,
      client_name: fields.client_name,
      markup_percent: fields.markup_percent,
      notes: fields.notes,
      frequency,
      day_of_month: dayOfMonth,
      next_due_date: nextDueDate,
      end_date: endDate,
      active: true,
      created_by: createdBy,
    })
    .select("id")
    .single();
  if (templateError) {
    console.error("mys recurring expense template creation failed:", templateError);
    return;
  }

  const { error: linkError } = await supabase.from("mys_expenses").update({ recurring_template_id: template.id }).eq("id", expenseId);
  if (linkError) console.error("mys recurring expense template link failed:", linkError);
}

// One row per file, alongside whatever mys_expenses.receipt_path already
// holds - same shape as insertAdHocChargeAttachments below and the boat
// side's own insertExpenseAttachments (src/lib/actions/expenses.ts).
async function insertMysExpenseAttachments(
  supabase: Awaited<ReturnType<typeof createClient>>,
  expenseId: string,
  paths: string[],
  createdBy: string | null
) {
  if (paths.length === 0) return;
  const { error } = await supabase
    .from("mys_expense_attachments")
    .insert(paths.map((file_path) => ({ mys_expense_id: expenseId, file_path, created_by: createdBy })));
  if (error) {
    await supabase.storage.from("receipts").remove(paths);
    throw new Error(error.message);
  }
}

export async function removeMysExpenseAttachment(attachmentId: string, filePath: string) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_expense_attachments").delete().eq("id", attachmentId);
  if (error) throw new Error(error.message);

  await supabase.storage.from("receipts").remove([filePath]);

  revalidateAll();
}

// Clears just the legacy single-file column, same as removeExpenseReceipt
// (src/lib/actions/expenses.ts) - removing one of the newer multi-file
// attachments is removeMysExpenseAttachment above instead.
export async function removeMysExpenseReceipt(expenseId: string) {
  await requireManagement();
  const supabase = await createClient();

  const { data: existing } = await supabase.from("mys_expenses").select("receipt_path").eq("id", expenseId).single();
  const { error } = await supabase.from("mys_expenses").update({ receipt_path: null }).eq("id", expenseId);
  if (error) throw new Error(error.message);

  if (existing?.receipt_path) await supabase.storage.from("receipts").remove([existing.receipt_path]);

  revalidateAll();
}

export async function createMysExpense(formData: FormData): Promise<{ attachError?: string } | undefined> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const fields = await readMysExpenseFields(formData);
  const receiptPaths = formData.getAll("receipt_paths").filter((v): v is string => typeof v === "string" && v.length > 0);
  const receiptPath = receiptPaths[0] ?? null;
  const { data: inserted, error } = await supabase
    .from("mys_expenses")
    .insert({ ...fields, receipt_path: receiptPath })
    .select("id")
    .single();

  if (error || !inserted) {
    if (receiptPaths.length > 0) await supabase.storage.from("receipts").remove(receiptPaths);
    throw new Error(error?.message ?? "Failed to create expense");
  }

  await insertMysExpenseAttachments(supabase, inserted.id, receiptPaths, profile.id);

  // Only the first file ever mirrors onto the boat's own ledger below - a
  // boat_payment charge only ever carried one receipt before multi-file
  // support existed, and the boat-side row already has its own separate
  // multi-attachment support (expense_attachments) she can use directly
  // there for anything beyond this first one.
  await mirrorBoatPaymentExpense(supabase, profile.id, inserted.id, fields, receiptPath);

  // Marking this expense as recurring schedules a monthly suggestion (see
  // src/lib/actions/mys-recurring-expenses.ts) rather than auto-repeating
  // it - this occurrence, being entered right now, is a real expense either
  // way.
  await maybeCreateMysRecurringTemplate(supabase, inserted.id, formData, fields, profile.id);

  // Optional: the client already paid an invoice that covers this payment made
  // on their behalf - attach the debt the mirror step just created to it. The
  // expense itself is already saved either way; a refused attach (invoice too
  // small, wrong client...) is reported back instead of failing the save.
  let attachError: string | undefined;
  const attachInvoiceId = emptyToNull(formData.get("attach_invoice_id"));
  if (attachInvoiceId) {
    const { data: created } = await supabase
      .from("mys_expenses")
      .select("linked_expense_id, linked_ad_hoc_charge_id")
      .eq("id", inserted.id)
      .single();
    const debt = created?.linked_expense_id
      ? { kind: "charge" as const, id: created.linked_expense_id }
      : created?.linked_ad_hoc_charge_id
        ? { kind: "ad_hoc" as const, id: created.linked_ad_hoc_charge_id }
        : null;
    if (!debt) attachError = "No debt was created for this expense, so there is nothing to attach";
    else attachError = (await linkMysDebtsToInvoice(attachInvoiceId, [debt]))?.error;
  }

  revalidateAll();
  return attachError ? { attachError } : undefined;
}

export async function updateMysExpense(expenseId: string, formData: FormData) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("mys_expenses")
    .select("category, receipt_path, linked_expense_id, linked_ad_hoc_charge_id")
    .eq("id", expenseId)
    .single();
  const fields = await readMysExpenseFields(formData);
  const receiptPaths = formData.getAll("receipt_paths").filter((v): v is string => typeof v === "string" && v.length > 0);

  // A "behalf payment" (boat_payment) mirrors a real expense onto the
  // boat's own ledger at creation time (mirrorBoatPaymentExpense) - a
  // genuine debt the boat owes back to MYS. If she recategorizes the row
  // away from boat_payment, it's no longer a client charge MYS is
  // tracking here; only the boat-side expense that was already created
  // is real, so the MYS-side row is dropped instead of updated, leaving
  // that boat expense untouched.
  if (existing?.linked_expense_id && existing.category === "boat_payment" && fields.category !== "boat_payment") {
    // Fetched before the delete below - the cascade (0109's on delete
    // cascade) removes these rows the moment their parent expense goes, so
    // this query would come back empty if it ran after.
    const { data: oldAttachments } = await supabase
      .from("mys_expense_attachments")
      .select("file_path")
      .eq("mys_expense_id", expenseId);
    const { error: deleteError } = await supabase.from("mys_expenses").delete().eq("id", expenseId);
    if (deleteError) throw new Error(deleteError.message);
    const orphanedReceiptPaths = [
      ...new Set(
        [existing.receipt_path, ...receiptPaths, ...(oldAttachments ?? []).map((a) => a.file_path)].filter((p): p is string => !!p)
      ),
    ];
    if (orphanedReceiptPaths.length > 0) await supabase.storage.from("receipts").remove(orphanedReceiptPaths);
    revalidateAll();
    return;
  }

  const { error } = await supabase
    .from("mys_expenses")
    .update({
      ...fields,
      // An expense created before multi-file support existed (or one that
      // simply never had a receipt yet) has its legacy column filled in by
      // the first newly-added file - one already set is never overwritten,
      // it just keeps whatever else gets uploaded now as separate rows in
      // mys_expense_attachments below (added, never replaced - removing one
      // is the separate removeMysExpenseAttachment/removeMysExpenseReceipt
      // actions instead).
      ...(!existing?.receipt_path && receiptPaths[0] ? { receipt_path: receiptPaths[0] } : {}),
    })
    .eq("id", expenseId);

  if (error) throw new Error(error.message);

  await insertMysExpenseAttachments(supabase, expenseId, receiptPaths, profile.id);

  // The boat/client itself is locked at creation time (see
  // mirrorBoatPaymentExpense) - editing here only syncs the mutable fields
  // onto an already-linked mirrored row, it never creates a new link or
  // moves an existing one to a different boat.
  if (existing?.linked_expense_id) {
    const currentReceiptPath = existing.receipt_path ?? receiptPaths[0] ?? null;
    const { error: syncError } = await supabase
      .from("expenses")
      .update({
        description: fields.description,
        amount: fields.client_price ?? fields.amount,
        expense_date: fields.expense_date,
        // Was missing entirely - the boat page's own "awaiting payment"
        // box is driven purely by payment_method being null (see
        // expenses-manager.tsx), so marking this expense paid here on the
        // MYS side never used to reach the boat page at all: the mirrored
        // row stayed stuck exactly as mirrorBoatPaymentExpense first left
        // it (payment_method: null) no matter what got entered here
        // afterward. MYS is the source of truth for a linked expense's own
        // payment state - same one-directional sync as description/amount/
        // expense_date above, just extended to cover this field too.
        // category is deliberately NOT synced: MysExpenseCategory and
        // ExpenseCategory are two different, non-overlapping enums (e.g.
        // "boat_payment"/"operational_supplies" vs "diesel"/"repairs") -
        // copying one into the other would write a meaningless value into
        // the boat's own category breakdown instead of leaving it for her
        // to pick for real, which is what the null category at mirror time
        // was already deliberately leaving room for.
        payment_method: fields.payment_method,
        receipt_path: fields.markup_percent ? null : currentReceiptPath,
      })
      .eq("id", existing.linked_expense_id);
    if (syncError) console.error("updateMysExpense: failed to sync mirrored boat expense", syncError);
    revalidateDebts();
  }

  if (existing?.linked_ad_hoc_charge_id) {
    const { error: syncError } = await supabase
      .from("mys_ad_hoc_charges")
      .update({
        description: fields.description,
        amount: fields.client_price ?? fields.amount,
        charge_date: fields.expense_date ?? undefined,
      })
      .eq("id", existing.linked_ad_hoc_charge_id);
    if (syncError) console.error("updateMysExpense: failed to sync linked ad-hoc debt charge", syncError);
    revalidateDebts();
  }

  // A row that was never linked (either it wasn't boat_payment yet at
  // creation, or its client_name didn't match a boat/was blank back then)
  // but is now boat_payment with a client_name has never had a mirror
  // attempt run for it at all - without this, such a row silently stays
  // invisible from both the boat's own expenses and /mys/debts forever,
  // since the sync blocks above only ever update an *existing* link.
  if (!existing?.linked_expense_id && !existing?.linked_ad_hoc_charge_id && fields.category === "boat_payment" && fields.client_name) {
    const currentReceiptPath = existing?.receipt_path ?? receiptPaths[0] ?? null;
    await mirrorBoatPaymentExpense(supabase, profile.id, expenseId, fields, currentReceiptPath);
  }

  revalidateAll();
}

// Returns { error } for a refusal she needs to see and act on (an expected
// outcome, not a bug) rather than throwing it - this app's Next.js build
// redacts a thrown Server Action error's message before it reaches the
// client in production (only the generic "Server Components render" text
// survives), so a throw here would silently hide exactly the guidance she
// needs. A genuine unexpected failure (a real DB error) still throws below,
// since that case is a bug worth surfacing as a hard crash + server log.
export async function deleteMysExpense(expenseId: string, receiptPath: string | null): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("mys_expenses")
    .select("linked_expense_id, linked_ad_hoc_charge_id")
    .eq("id", expenseId)
    .single();

  let linkedBoatId: string | null = null;
  if (existing?.linked_expense_id) {
    const { data: linkedExpense } = await supabase
      .from("expenses")
      .select("id, boat_id, mys_invoice_id, bank_statement_line_id")
      .eq("id", existing.linked_expense_id)
      .single();
    if (linkedExpense) {
      if (linkedExpense.mys_invoice_id) {
        return { error: "This charge has already been invoiced on the boat's side - void that invoice before deleting it here" };
      }
      if (linkedExpense.bank_statement_line_id) {
        return { error: "This charge is already matched to a bank statement line on the boat's side - unlink it there before deleting it here" };
      }
      const { error: deleteLinkedError } = await supabase.from("expenses").delete().eq("id", linkedExpense.id);
      if (deleteLinkedError) throw new Error(deleteLinkedError.message);
      linkedBoatId = linkedExpense.boat_id;
    }
  }

  let hadLinkedAdHocCharge = false;
  if (existing?.linked_ad_hoc_charge_id) {
    const { data: linkedCharge } = await supabase
      .from("mys_ad_hoc_charges")
      .select("id, status, invoice_id")
      .eq("id", existing.linked_ad_hoc_charge_id)
      .single();
    if (linkedCharge) {
      if (linkedCharge.invoice_id) {
        return { error: "This charge has already been invoiced - void that invoice before deleting it here" };
      }
      if (linkedCharge.status === "paid") {
        return { error: "This charge has already been marked paid - it can't be deleted here anymore" };
      }
      const { error: deleteChargeError } = await supabase.from("mys_ad_hoc_charges").delete().eq("id", linkedCharge.id);
      if (deleteChargeError) throw new Error(deleteChargeError.message);
      hadLinkedAdHocCharge = true;
    }
  }

  const { data: attachments } = await supabase.from("mys_expense_attachments").select("file_path").eq("mys_expense_id", expenseId);

  const { error } = await supabase.from("mys_expenses").delete().eq("id", expenseId);
  if (error) throw new Error(error.message);

  const toRemove = [receiptPath, ...(attachments ?? []).map((a) => a.file_path)].filter((p): p is string => Boolean(p));
  if (toRemove.length > 0) await supabase.storage.from("receipts").remove(toRemove);

  if (linkedBoatId) {
    revalidatePath(`/boats/${linkedBoatId}/finance/expenses`);
    revalidatePath(`/boats/${linkedBoatId}`);
    revalidateDebts();
  }
  if (hadLinkedAdHocCharge) revalidateDebts();

  revalidateAll();
}

// ---------------------------------------------------------------------------
// Payment plans (installments) - see 0135_mys_expense_payment_plans.sql.
//
// A plan is one dateless/methodless header row (is_payment_plan) plus one
// ordinary mys_expenses row per payment (parent_expense_id -> header). Every
// payment is a real expense from the moment it exists: counted in totals on
// its own date, matched in bank reconciliation, and - for a "Behalf payment" -
// mirrored onto the client's ledger at ITS OWN amount (client price derived
// from the plan's markup percent), exactly like a single expense. The header
// never carries a date or payment method, which is what keeps it out of every
// date-filtered total (same trick as the boat side's plans).
// ---------------------------------------------------------------------------

type MysPlanShared = Pick<
  Awaited<ReturnType<typeof readMysExpenseFields>>,
  "category" | "subcategory" | "description" | "client_name" | "markup_percent" | "invoice_number" | "notes"
>;

// One payment's own amount/method/date/proof - index i across the four
// parallel lists describes payment i (same shape the boat side's form posts).
function readMysPlanPayments(formData: FormData) {
  const amounts = formData.getAll("payment_amount");
  const methods = formData.getAll("payment_payment_method");
  const dates = formData.getAll("payment_expense_date");
  const proofPaths = formData.getAll("payment_proof_path");
  return amounts.map((_, i) => ({
    amount: round2(Number(amounts[i] ?? 0)),
    payment_method: (String(methods[i] ?? "") || null) as PaymentMethod | null,
    expense_date: emptyToNull(dates[i]) ?? todayLocalISO(),
    proof_path: (String(proofPaths[i] ?? "") || null) as string | null,
  }));
}

// The client price of one payment is derived from the plan's markup percent
// (never a typed price - a fixed price can't be split across installments).
function mysPlanPaymentFields(
  shared: MysPlanShared,
  payment: { amount: number; payment_method: PaymentMethod | null; expense_date: string }
) {
  return {
    ...shared,
    amount: payment.amount,
    expense_date: payment.expense_date,
    payment_method: payment.payment_method,
    client_price:
      shared.category === "boat_payment" && shared.markup_percent != null
        ? round2(payment.amount * (1 + shared.markup_percent / 100))
        : null,
  };
}

async function insertMysPlanPayment(
  supabase: Awaited<ReturnType<typeof createClient>>,
  profileId: string,
  planId: string,
  shared: MysPlanShared,
  payment: { amount: number; payment_method: PaymentMethod | null; expense_date: string; proof_path: string | null }
) {
  const fields = mysPlanPaymentFields(shared, payment);
  const { data: inserted, error } = await supabase
    .from("mys_expenses")
    .insert({ ...fields, receipt_path: payment.proof_path, parent_expense_id: planId, is_payment_plan: false })
    .select("id")
    .single();
  if (error || !inserted) {
    if (payment.proof_path) await supabase.storage.from("receipts").remove([payment.proof_path]);
    throw new Error(error?.message ?? "Failed to create payment");
  }
  await mirrorBoatPaymentExpense(supabase, profileId, inserted.id, fields, payment.proof_path);
  return inserted.id;
}

// The header's amount is cosmetic (it is never dated, so no total reads it) -
// kept equal to the sum of its payments so the row isn't misleading.
async function syncMysPlanHeaderAmount(supabase: Awaited<ReturnType<typeof createClient>>, planId: string) {
  const { data: payments } = await supabase.from("mys_expenses").select("amount").eq("parent_expense_id", planId);
  const { error } = await supabase
    .from("mys_expenses")
    .update({ amount: round2((payments ?? []).reduce((s, p) => s + p.amount, 0)) })
    .eq("id", planId);
  if (error) console.error("syncMysPlanHeaderAmount failed:", error);
}

export async function createMysExpensePaymentPlan(formData: FormData): Promise<void> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const base = await readMysExpenseFields(formData);
  const shared: MysPlanShared = {
    category: base.category,
    subcategory: base.subcategory,
    description: base.description,
    client_name: base.client_name,
    markup_percent: base.markup_percent,
    invoice_number: base.invoice_number,
    notes: base.notes,
  };
  // A blank trailing row (added via "Add payment" but never filled in) must
  // not become a spurious €0 payment.
  const payments = readMysPlanPayments(formData).filter((p) => p.amount > 0);
  const proofPaths = payments.map((p) => p.proof_path).filter((p): p is string => Boolean(p));

  const { data: header, error } = await supabase
    .from("mys_expenses")
    .insert({
      ...shared,
      amount: round2(payments.reduce((s, p) => s + p.amount, 0)),
      expense_date: null,
      payment_method: null,
      client_price: null,
      is_payment_plan: true,
    })
    .select("id")
    .single();
  if (error || !header) {
    if (proofPaths.length > 0) await supabase.storage.from("receipts").remove(proofPaths);
    throw new Error(error?.message ?? "Failed to create payment plan");
  }

  for (const payment of payments) {
    try {
      await insertMysPlanPayment(supabase, profile.id, header.id, shared, payment);
    } catch (e) {
      console.error("createMysExpensePaymentPlan: payment insert failed, rolling the plan back:", e);
      // Undo what was created so far (each payment's mirrored client charge
      // included) instead of leaving a half-built plan behind.
      await deleteMysExpensePlan(header.id);
      const unsaved = proofPaths.slice(payments.indexOf(payment) + 1);
      if (unsaved.length > 0) await supabase.storage.from("receipts").remove(unsaved);
      throw e;
    }
  }

  revalidateAll();
}

// Adds one more payment to an existing plan, copying the plan's shared fields
// from its header rather than asking for them again.
export async function addMysExpensePlanPayment(planId: string, formData: FormData): Promise<void> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const { data: header, error: headerError } = await supabase
    .from("mys_expenses")
    .select("is_payment_plan, category, subcategory, description, client_name, markup_percent, invoice_number, notes")
    .eq("id", planId)
    .single();
  if (headerError || !header || !header.is_payment_plan) throw new Error(headerError?.message ?? "Payment plan not found");

  const [payment] = readMysPlanPayments(formData);
  if (!payment || !(payment.amount > 0)) throw new Error("Payment amount must be greater than zero");

  await insertMysPlanPayment(supabase, profile.id, planId, header, payment);
  await syncMysPlanHeaderAmount(supabase, planId);

  revalidateAll();
}

// Deletes a plan: every payment goes through deleteMysExpense (so its mirrored
// client charge is cleaned up, and refused when that charge is already
// invoiced/matched), then the header itself. Stops at the first refusal and
// returns it - payments deleted before that point stay deleted.
export async function deleteMysExpensePlan(planId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: payments } = await supabase.from("mys_expenses").select("id, receipt_path").eq("parent_expense_id", planId);
  for (const payment of payments ?? []) {
    const result = await deleteMysExpense(payment.id, payment.receipt_path);
    if (result?.error) return result;
  }

  const { error } = await supabase.from("mys_expenses").delete().eq("id", planId).eq("is_payment_plan", true);
  if (error) throw new Error(error.message);

  revalidateAll();
}

// Signed upload URL for a MYS income's own invoice document - same
// direct-to-storage pattern as createMysExpenseUploadUrl above, under the
// same "mys/" prefix in the shared "receipts" bucket.
export async function createMysIncomeUploadUrl(fileName: string) {
  await requireManagement();
  const supabase = await createClient();
  const safeName = fileName.replace(/[^\w.\-]+/g, "_");
  const storagePath = `mys/${Date.now()}_${safeName}`;
  const { data, error } = await supabase.storage.from("receipts").createSignedUploadUrl(storagePath);
  if (error) throw new Error(error.message);
  return { path: storagePath, token: data.token };
}

// One or more invoices per income row go into `mys_income_attachments`, one
// row per file - the legacy singular invoice_path column stays populated
// with the first file too, for backward compatibility with anything
// reading it directly. Same shape as insertExpenseAttachments
// (src/lib/actions/expenses.ts).
async function insertMysIncomeAttachments(
  supabase: Awaited<ReturnType<typeof createClient>>,
  incomeId: string,
  paths: string[],
  createdBy: string | null
) {
  if (paths.length === 0) return;
  const { error } = await supabase
    .from("mys_income_attachments")
    .insert(paths.map((file_path) => ({ mys_income_id: incomeId, file_path, created_by: createdBy })));
  if (error) {
    await supabase.storage.from("receipts").remove(paths);
    throw new Error(error.message);
  }
}

export async function createMysIncome(formData: FormData) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const invoicePaths = formData.getAll("invoice_path").map(String).filter(Boolean);
  const invoicePath = invoicePaths[0] ?? null;
  const { data: inserted, error } = await supabase
    .from("mys_income")
    .insert({
      description: String(formData.get("description") ?? "").trim(),
      category: emptyToNull(formData.get("category")),
      amount: Number(formData.get("amount") ?? 0),
      income_date: emptyToUndefined(formData.get("income_date")),
      client_name: emptyToNull(formData.get("client_name")),
      payment_method: emptyToNull(formData.get("payment_method")) as PaymentMethod | null,
      invoice_path: invoicePath,
      invoice_issued: invoicePath != null,
      notes: emptyToNull(formData.get("notes")),
    })
    .select("id")
    .single();

  if (error || !inserted) {
    if (invoicePaths.length) await supabase.storage.from("receipts").remove(invoicePaths);
    throw new Error(error?.message ?? "Failed to create income");
  }

  await insertMysIncomeAttachments(supabase, inserted.id, invoicePaths, profile.id);
  revalidateAll();
}

// A lean, read-only snapshot of every currently-open /mys/debts row (all 4
// kinds), just enough to offer as a match/link target while typing a new
// income entry (see linkMysIncomeToDebt below) - not the richer shape the
// debts page itself renders (no attachments/settlement history needed here).
export type MysOpenDebtForMatch = {
  kind: "charge" | "ad_hoc" | "invoice" | "commission";
  id: string;
  boatId: string | null;
  label: string;
  clientName: string | null;
  amount: number;
};

export async function getOpenMysDebtsForIncomeMatch(): Promise<MysOpenDebtForMatch[]> {
  await requireManagement();
  const supabase = await createClient();

  const [{ data: charges }, { data: adHocCharges }, { data: invoices }, { data: commissions }, { data: boats }] = await Promise.all([
    supabase
      .from("expenses")
      .select("id, boat_id, description, amount")
      .eq("paid_by", "management")
      .eq("bill_to_mys", true)
      .eq("is_payment_plan", false)
      .eq("status", "approved")
      .is("mys_invoice_id", null),
    supabase.from("mys_ad_hoc_charges").select("id, client_name, description, amount").eq("status", "unpaid").is("invoice_id", null),
    supabase.from("mys_invoices").select("id, boat_id, client_name, description, amount, vat_amount").in("status", ["draft", "sent"]),
    supabase.from("mys_supplier_commissions").select("id, supplier_name, total_amount").eq("status", "unpaid"),
    supabase.from("boats").select("id, name"),
  ]);

  const boatNameById = new Map((boats ?? []).map((b) => [b.id, b.name]));

  const chargeIds = (charges ?? []).map((c) => c.id);
  const adHocIds = (adHocCharges ?? []).map((c) => c.id);
  const invoiceIds = (invoices ?? []).map((i) => i.id);

  const [{ data: chargeSettlements }, { data: adHocSettlements }, { data: invoicePayments }] = await Promise.all([
    chargeIds.length > 0
      ? supabase.from("mys_debt_settlements").select("expense_id, amount").in("expense_id", chargeIds)
      : Promise.resolve({ data: [] as { expense_id: string | null; amount: number }[] }),
    adHocIds.length > 0
      ? supabase.from("mys_debt_settlements").select("ad_hoc_charge_id, amount").in("ad_hoc_charge_id", adHocIds)
      : Promise.resolve({ data: [] as { ad_hoc_charge_id: string | null; amount: number }[] }),
    invoiceIds.length > 0
      ? supabase.from("mys_invoice_payments").select("invoice_id, amount").in("invoice_id", invoiceIds)
      : Promise.resolve({ data: [] as { invoice_id: string; amount: number }[] }),
  ]);

  const paidByChargeId = new Map<string, number>();
  for (const s of chargeSettlements ?? []) if (s.expense_id) paidByChargeId.set(s.expense_id, (paidByChargeId.get(s.expense_id) ?? 0) + s.amount);
  const paidByAdHocId = new Map<string, number>();
  for (const s of adHocSettlements ?? [])
    if (s.ad_hoc_charge_id) paidByAdHocId.set(s.ad_hoc_charge_id, (paidByAdHocId.get(s.ad_hoc_charge_id) ?? 0) + s.amount);
  const paidByInvoiceId = new Map<string, number>();
  for (const p of invoicePayments ?? []) paidByInvoiceId.set(p.invoice_id, (paidByInvoiceId.get(p.invoice_id) ?? 0) + p.amount);

  const rows: MysOpenDebtForMatch[] = [];
  for (const c of charges ?? []) {
    const amount = round2(c.amount - (paidByChargeId.get(c.id) ?? 0));
    if (amount > 0) rows.push({ kind: "charge", id: c.id, boatId: c.boat_id, label: c.description, clientName: boatNameById.get(c.boat_id) ?? null, amount });
  }
  for (const c of adHocCharges ?? []) {
    const amount = round2(c.amount - (paidByAdHocId.get(c.id) ?? 0));
    if (amount > 0) rows.push({ kind: "ad_hoc", id: c.id, boatId: null, label: c.description, clientName: c.client_name, amount });
  }
  for (const i of invoices ?? []) {
    const amount = round2(i.amount + i.vat_amount - (paidByInvoiceId.get(i.id) ?? 0));
    if (amount > 0)
      rows.push({ kind: "invoice", id: i.id, boatId: i.boat_id, label: i.description, clientName: i.client_name ?? boatNameById.get(i.boat_id ?? "") ?? null, amount });
  }
  for (const c of commissions ?? []) {
    if (c.total_amount > 0) rows.push({ kind: "commission", id: c.id, boatId: null, label: c.supplier_name, clientName: c.supplier_name, amount: round2(c.total_amount) });
  }

  return rows.sort((a, b) => a.amount - b.amount);
}

// Creates a mys_income row AND, in the same action, records it as the
// (possibly partial) payment that settles the matched open debt - she picks
// the debt either from a confident automatic amount match or by hand from
// getOpenMysDebtsForIncomeMatch's full list (see mys-income-manager.tsx).
// The settlement side is the half of this action that actually matters, so
// a failure there rolls the just-inserted income row back rather than
// leaving an income entry with no matching debt movement behind it.
// Shared by linkMysIncomeToDebt (one debt) and linkMysIncomeToDebts (several
// debts settled by one combined payment) - amountOverride lets the latter
// give each debt its own share instead of the whole form's amount, and
// includeInvoice is false for every debt after the first in that case so
// the one uploaded file isn't attached to more than one income row (see
// linkMysIncomeToDebts for why that matters).
async function linkOneIncomeToDebt(
  formData: FormData,
  debtKind: "charge" | "ad_hoc" | "invoice" | "commission",
  debtId: string,
  boatId: string | null,
  amountOverride: number | null,
  includeInvoice: boolean
): Promise<{ error: string } | { id: string }> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const amount = amountOverride ?? Number(formData.get("amount") ?? 0);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (amount <= 0) return { error: "Amount must be greater than zero" };

  const invoicePaths = includeInvoice ? formData.getAll("invoice_path").map(String).filter(Boolean) : [];
  const invoicePath = invoicePaths[0] ?? null;
  const linkFields: Pick<MysIncome, "linked_expense_id" | "linked_ad_hoc_charge_id" | "mys_invoice_id" | "linked_commission_id"> = {
    linked_expense_id: debtKind === "charge" ? debtId : null,
    linked_ad_hoc_charge_id: debtKind === "ad_hoc" ? debtId : null,
    mys_invoice_id: debtKind === "invoice" ? debtId : null,
    linked_commission_id: debtKind === "commission" ? debtId : null,
  };

  const { data: inserted, error: insertError } = await supabase
    .from("mys_income")
    .insert({
      description: String(formData.get("description") ?? "").trim(),
      category: emptyToNull(formData.get("category")),
      amount,
      income_date: emptyToUndefined(formData.get("income_date")),
      client_name: emptyToNull(formData.get("client_name")),
      payment_method: emptyToNull(formData.get("payment_method")) as PaymentMethod | null,
      invoice_path: invoicePath,
      invoice_issued: invoicePath != null,
      notes: emptyToNull(formData.get("notes")),
      ...linkFields,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    if (invoicePaths.length) await supabase.storage.from("receipts").remove(invoicePaths);
    return { error: insertError?.message ?? "Failed to create income" };
  }
  try {
    await insertMysIncomeAttachments(supabase, inserted.id, invoicePaths, profile.id);
  } catch (e) {
    await supabase.from("mys_income").delete().eq("id", inserted.id);
    return { error: e instanceof Error ? e.message : String(e) };
  }

  const settleFormData = new FormData();
  settleFormData.set("amount", String(amount));
  settleFormData.set("paid_date", String(formData.get("income_date") ?? todayLocalISO()));
  const paymentMethod = formData.get("payment_method");
  if (paymentMethod) settleFormData.set("payment_method", String(paymentMethod));
  settleFormData.set("notes", String(formData.get("notes") ?? ""));

  try {
    // Passing inserted.id through as linkedIncomeId tells the settle step
    // "the income row for this payment already exists, don't create
    // another one" - this action already inserted it above, so without
    // this the settle step's own auto-income-on-payment logic (see
    // createLinkedIncomeForSettlement / addMysInvoicePayment) would create
    // a second, duplicate income row for the same money.
    if (debtKind === "charge" || debtKind === "ad_hoc") {
      const result = await addMysDebtSettlement(debtKind, debtId, boatId, settleFormData, inserted.id);
      if (result?.error) throw new Error(result.error);
    } else if (debtKind === "invoice") {
      const result = await addMysInvoicePayment(debtId, settleFormData, inserted.id);
      if (result?.error) throw new Error(result.error);
    } else {
      const result = await addMysSupplierCommissionPayment(debtId, settleFormData, inserted.id);
      if (result?.error) throw new Error(result.error);
    }
  } catch (e) {
    // The mys_income row's own delete cascades to mys_income_attachments
    // (on delete cascade) - only the storage files themselves need cleaning
    // up by hand here.
    await supabase.from("mys_income").delete().eq("id", inserted.id);
    if (invoicePaths.length) await supabase.storage.from("receipts").remove(invoicePaths);
    return { error: e instanceof Error ? e.message : String(e) };
  }

  return { id: inserted.id };
}

export async function linkMysIncomeToDebt(
  formData: FormData,
  debtKind: "charge" | "ad_hoc" | "invoice" | "commission",
  debtId: string,
  boatId: string | null
): Promise<{ error: string } | undefined> {
  const result = await linkOneIncomeToDebt(formData, debtKind, debtId, boatId, null, true);
  if ("error" in result) return result;

  revalidateAll();
  revalidateDebts();
}

// Records one combined payment as the settlement for several open debts at
// once (she picks more than one from the same list linkMysIncomeToDebt
// offers) - a mys_income row only ever links to a single debt
// (linked_expense_id/linked_ad_hoc_charge_id/mys_invoice_id/
// linked_commission_id are mutually exclusive), so this creates one income
// row per debt instead, each settling that debt for its own full share.
// The entered amount must exactly equal the sum of the debts' own amounts -
// never split some other way - so there's never a guess about how much of
// one combined payment went toward which debt. The one invoice file (if
// any) attaches only to the first row created, never duplicated across all
// of them, so deleting one later doesn't risk the storage cleanup other
// rows still depend on.
export async function linkMysIncomeToDebts(
  formData: FormData,
  debts: { kind: "charge" | "ad_hoc" | "invoice" | "commission"; id: string; boatId: string | null; amount: number }[]
): Promise<{ error: string } | undefined> {
  await requireManagement();
  if (debts.length === 0) return { error: "No debts selected" };

  const enteredAmount = round2(Number(formData.get("amount") ?? 0));
  const debtsTotal = round2(debts.reduce((s, d) => s + d.amount, 0));
  if (enteredAmount !== debtsTotal) {
    return { error: `Amount (${enteredAmount}) doesn't match the selected debts' total (${debtsTotal})` };
  }

  const createdIds: string[] = [];
  for (let i = 0; i < debts.length; i++) {
    const d = debts[i];
    const result = await linkOneIncomeToDebt(formData, d.kind, d.id, d.boatId, d.amount, i === 0);
    if ("error" in result) {
      for (const id of createdIds) await deleteMysIncome(id);
      return { error: result.error };
    }
    createdIds.push(result.id);
  }

  revalidateAll();
  revalidateDebts();
}

// Attaches an already-existing income row - recorded as plain/general
// income with no debt picked at the time (client_name typed by hand, no
// link) - to a specific debt after the fact. The counterpart to
// linkMysIncomeToDebt above, which only ever creates a brand-new
// already-linked row: this is for when the payment was already entered
// unlinked and should have reduced a specific charge's remaining balance
// instead of only netting into the aggregate per-client credit total (see
// creditsByClient, mys/debts/page.tsx) - confirmed with her as the exact
// cause of a boat showing net credit while a specific charge still sat
// open. Sets the income row's own link field (so it stops counting as
// unlinked credit) and records the same real settlement/payment against
// the target debt "record payment" would (reducing its remaining
// balance), reusing this income row via linkedIncomeId instead of
// creating a second one for the same money.
export async function relinkMysIncomeToDebt(
  incomeId: string,
  debtKind: "charge" | "ad_hoc" | "invoice" | "commission",
  debtId: string,
  boatId: string | null
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: income } = await supabase
    .from("mys_income")
    .select("amount, income_date, payment_method, notes, linked_expense_id, linked_ad_hoc_charge_id, mys_invoice_id, linked_commission_id")
    .eq("id", incomeId)
    .single();
  if (!income) return { error: "Income row not found" };
  if (income.linked_expense_id || income.linked_ad_hoc_charge_id || income.mys_invoice_id || income.linked_commission_id) {
    return { error: "This income is already linked to a debt" };
  }

  const linkFields: Pick<MysIncome, "linked_expense_id" | "linked_ad_hoc_charge_id" | "mys_invoice_id" | "linked_commission_id"> = {
    linked_expense_id: debtKind === "charge" ? debtId : null,
    linked_ad_hoc_charge_id: debtKind === "ad_hoc" ? debtId : null,
    mys_invoice_id: debtKind === "invoice" ? debtId : null,
    linked_commission_id: debtKind === "commission" ? debtId : null,
  };
  const { error: linkError } = await supabase.from("mys_income").update(linkFields).eq("id", incomeId);
  if (linkError) return { error: linkError.message };

  const settleFormData = new FormData();
  settleFormData.set("amount", String(income.amount));
  settleFormData.set("paid_date", income.income_date);
  if (income.payment_method) settleFormData.set("payment_method", income.payment_method);
  settleFormData.set("notes", income.notes ?? "");

  try {
    if (debtKind === "charge" || debtKind === "ad_hoc") {
      const result = await addMysDebtSettlement(debtKind, debtId, boatId, settleFormData, incomeId);
      if (result?.error) throw new Error(result.error);
    } else if (debtKind === "invoice") {
      const result = await addMysInvoicePayment(debtId, settleFormData, incomeId);
      if (result?.error) throw new Error(result.error);
    } else {
      const result = await addMysSupplierCommissionPayment(debtId, settleFormData, incomeId);
      if (result?.error) throw new Error(result.error);
    }
  } catch (e) {
    // Roll back the link if the settlement step failed, so this income
    // never ends up "linked" to a debt with no matching payment record.
    await supabase
      .from("mys_income")
      .update({ linked_expense_id: null, linked_ad_hoc_charge_id: null, mys_invoice_id: null, linked_commission_id: null })
      .eq("id", incomeId);
    return { error: e instanceof Error ? e.message : "Failed to link this income to the debt" };
  }

  revalidatePath("/mys/income");
  revalidateDebts();
}

// The counterpart to relinkMysIncomeToDebt above: separates an income row
// from the debt/invoice/commission it's currently settling, without
// deleting the income itself - per her explicit choice ("להפריד בין החוב
// להכנסה") over deleteMysIncome's existing behavior of deleting both
// together. Deletes the settlement/payment row (the thing that actually
// paid down the debt), resyncs that debt's own paid status back open (same
// helpers deleteMysDebtSettlement/deleteMysInvoicePayment already use so
// this never leaves a debt incorrectly marked settled), then clears the
// income row's link field so it survives as a plain, general income entry.
export async function unlinkMysIncomeFromDebt(incomeId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const [{ data: invoicePayment }, { data: settlement }, { data: commissionPayment }] = await Promise.all([
    supabase.from("mys_invoice_payments").select("id, invoice_id").eq("mys_income_id", incomeId).maybeSingle(),
    supabase.from("mys_debt_settlements").select("id, expense_id, ad_hoc_charge_id").eq("mys_income_id", incomeId).maybeSingle(),
    supabase.from("mys_commission_payments").select("id, commission_id").eq("mys_income_id", incomeId).maybeSingle(),
  ]);

  if (!invoicePayment && !settlement && !commissionPayment) {
    return { error: "This income isn't linked to any debt" };
  }

  if (invoicePayment) {
    const { error } = await supabase.from("mys_invoice_payments").delete().eq("id", invoicePayment.id);
    if (error) throw new Error(error.message);
    await syncMysInvoicePaidStatus(supabase, invoicePayment.invoice_id);
  } else if (settlement) {
    const kind: "charge" | "ad_hoc" = settlement.expense_id ? "charge" : "ad_hoc";
    const targetId = (settlement.expense_id ?? settlement.ad_hoc_charge_id)!;
    const { error } = await supabase.from("mys_debt_settlements").delete().eq("id", settlement.id);
    if (error) throw new Error(error.message);
    await syncMysDebtSettledStatus(supabase, kind, targetId);
    if (kind === "charge") {
      const { data: expense } = await supabase.from("expenses").select("boat_id").eq("id", targetId).single();
      if (expense?.boat_id) revalidatePath(`/boats/${expense.boat_id}/finance/expenses`);
    }
  } else if (commissionPayment) {
    const { error } = await supabase.from("mys_commission_payments").delete().eq("id", commissionPayment.id);
    if (error) throw new Error(error.message);
    await syncMysCommissionPaidStatus(commissionPayment.commission_id);
  }

  const { error: clearError } = await supabase
    .from("mys_income")
    .update({ linked_expense_id: null, linked_ad_hoc_charge_id: null, mys_invoice_id: null, linked_commission_id: null })
    .eq("id", incomeId);
  if (clearError) throw new Error(clearError.message);

  revalidateAll();
  revalidateDebts();
}

// invoice_path here is always a NEW file picked during this edit session
// (see getReceiptFiles-style patterns elsewhere) - never a full replace of
// what's already attached. An existing attachment is only ever removed via
// deleteMysIncomeAttachment below, same split as updateCharterFutureIncome/
// deleteCharterDocument (src/lib/actions/incomes.ts).
export async function updateMysIncome(incomeId: string, formData: FormData) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const { data: existing } = await supabase.from("mys_income").select("invoice_path").eq("id", incomeId).single();
  const newInvoicePaths = formData.getAll("invoice_path").map(String).filter(Boolean);

  const { error } = await supabase
    .from("mys_income")
    .update({
      description: String(formData.get("description") ?? "").trim(),
      category: emptyToNull(formData.get("category")),
      amount: Number(formData.get("amount") ?? 0),
      income_date: emptyToUndefined(formData.get("income_date")),
      client_name: emptyToNull(formData.get("client_name")),
      payment_method: emptyToNull(formData.get("payment_method")) as PaymentMethod | null,
      ...(!existing?.invoice_path && newInvoicePaths[0] ? { invoice_path: newInvoicePaths[0], invoice_issued: true } : {}),
      notes: emptyToNull(formData.get("notes")),
    })
    .eq("id", incomeId);

  if (error) {
    if (newInvoicePaths.length) await supabase.storage.from("receipts").remove(newInvoicePaths);
    throw new Error(error.message);
  }

  await insertMysIncomeAttachments(supabase, incomeId, newInvoicePaths, profile.id);
  revalidateAll();
}

// Removes one already-saved invoice from an income row - the counterpart to
// the "add a new one" flows above, which only ever add. Clears the legacy
// single invoice_path column too when that's the file being removed,
// pointing it at another remaining attachment if one exists (so the legacy
// column still reflects *an* attached invoice until none are left) rather
// than leaving it referencing a now-deleted file.
export async function deleteMysIncomeAttachment(incomeId: string, attachmentId: string, filePath: string) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_income_attachments").delete().eq("id", attachmentId);
  if (error) throw new Error(error.message);

  const { data: existing } = await supabase.from("mys_income").select("invoice_path").eq("id", incomeId).single();
  if (existing?.invoice_path === filePath) {
    const { data: remaining } = await supabase
      .from("mys_income_attachments")
      .select("file_path")
      .eq("mys_income_id", incomeId)
      .limit(1)
      .maybeSingle();
    const { error: updateError } = await supabase
      .from("mys_income")
      .update({ invoice_path: remaining?.file_path ?? null, invoice_issued: remaining != null })
      .eq("id", incomeId);
    if (updateError) throw new Error(updateError.message);
  }

  await supabase.storage.from("receipts").remove([filePath]);
  revalidateAll();
}

// A pick list feeding the "client" dropdown on the debts page's
// ad-hoc-charge form and the income form's "paying client" field, alongside
// the fleet's own boats (see 0074_mys_clients_and_income_fields.sql for why
// this is deliberately not a foreign key target for either). Also carries
// optional contact/company details (0092_mys_client_contact_details.sql),
// editable from /mys/clients and used to auto-fill an invoice's
// client_email/client_company_details when this client is picked.
function revalidateMysClients() {
  revalidatePath("/mys/clients");
  revalidatePath("/mys/debts");
  revalidatePath("/mys/income");
  revalidatePath("/mys/expenses");
  revalidatePath("/mys/invoices");
}

export async function createMysClient(formData: FormData) {
  await requireManagement();
  const supabase = await createClient();

  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Client name is required");

  const { error } = await supabase.from("mys_clients").insert({
    name,
    email: emptyToNull(formData.get("email")),
    phone: emptyToNull(formData.get("phone")),
    company_details: emptyToNull(formData.get("company_details")),
  });
  if (error) throw new Error(error.message);

  revalidateMysClients();
}

// Renaming a client here also relabels every existing mys_expenses/
// mys_income/mys_ad_hoc_charges/mys_invoices row that used the old name
// (confirmed with her: a client's historical records should read under
// their current name, not freeze at whatever name was typed at the time).
// The cascade runs first and the mys_clients row itself is only updated
// once every one of those succeeds, so a failed cascade never leaves the
// picklist entry renamed while historical rows still show the old name.
export async function updateMysClient(clientId: string, formData: FormData): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: existing } = await supabase.from("mys_clients").select("name").eq("id", clientId).single();
  if (!existing) return { error: "Client not found" };

  const newName = String(formData.get("name") ?? "").trim();
  if (!newName) return { error: "Client name is required" };

  if (newName !== existing.name) {
    const results = await Promise.all([
      supabase.from("mys_expenses").update({ client_name: newName }).eq("client_name", existing.name),
      supabase.from("mys_income").update({ client_name: newName }).eq("client_name", existing.name),
      supabase.from("mys_ad_hoc_charges").update({ client_name: newName }).eq("client_name", existing.name),
      supabase.from("mys_invoices").update({ client_name: newName }).eq("client_name", existing.name),
    ]);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      console.error("updateMysClient: failed renaming historical records", failed.error);
      return { error: "Failed to update historical records with the new name - the client wasn't renamed" };
    }
  }

  const { error } = await supabase
    .from("mys_clients")
    .update({
      name: newName,
      email: emptyToNull(formData.get("email")),
      phone: emptyToNull(formData.get("phone")),
      company_details: emptyToNull(formData.get("company_details")),
    })
    .eq("id", clientId);
  if (error) throw new Error(error.message);

  revalidateMysClients();
}

// Removes only the picklist suggestion entry - never touches historical
// expenses/income/charges/invoices that already used this client's name
// (same reasoning as deleting a supplier, src/lib/actions/mys-commissions.ts).
export async function deleteMysClient(clientId: string) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_clients").delete().eq("id", clientId);
  if (error) throw new Error(error.message);

  revalidateMysClients();
}

// An income row auto-recorded from an invoice payment or a debt/ad-hoc
// settlement (see addMysInvoicePayment/addMysDebtSettlement) is linked back
// from that source row's own mys_income_id - deleting only this income row
// would leave the real payment/settlement behind, silently detached from
// the money it's supposed to represent (the invoice would keep reading as
// paid, the debt as settled, with no income record to show for it either).
// Deleting the source instead keeps everything in sync - it deletes this
// income row itself too, as a side effect of the same cleanup
// deleteMysInvoicePayment/deleteMysDebtSettlement already do on their own.
// A plain manually-typed income row (the common case, no source at all)
// still just deletes outright, exactly as before.
export async function deleteMysIncome(incomeId: string) {
  await requireManagement();
  const supabase = await createClient();

  const [{ data: invoicePayment }, { data: settlement }] = await Promise.all([
    supabase.from("mys_invoice_payments").select("id").eq("mys_income_id", incomeId).maybeSingle(),
    supabase.from("mys_debt_settlements").select("id, expense_id, ad_hoc_charge_id").eq("mys_income_id", incomeId).maybeSingle(),
  ]);

  if (invoicePayment) {
    const result = await deleteMysInvoicePayment(invoicePayment.id);
    if (result?.error) throw new Error(result.error);
    return;
  }

  if (settlement) {
    const kind: "charge" | "ad_hoc" = settlement.expense_id ? "charge" : "ad_hoc";
    const targetId = (settlement.expense_id ?? settlement.ad_hoc_charge_id)!;
    let boatId: string | null = null;
    if (kind === "charge") {
      const { data: expense } = await supabase.from("expenses").select("boat_id").eq("id", targetId).single();
      boatId = expense?.boat_id ?? null;
    }
    await deleteMysDebtSettlement(settlement.id, kind, targetId, boatId);
    return;
  }

  // Every attached invoice's storage object, not just the legacy single
  // invoice_path - mys_income_attachments rows cascade-delete with the
  // income row below, but their storage files don't clean up on their own.
  const { data: attachments } = await supabase.from("mys_income_attachments").select("file_path").eq("mys_income_id", incomeId);
  const { data: existing } = await supabase.from("mys_income").select("invoice_path").eq("id", incomeId).single();
  const { error } = await supabase.from("mys_income").delete().eq("id", incomeId);
  if (error) throw new Error(error.message);

  const toRemove = [...new Set([existing?.invoice_path, ...(attachments ?? []).map((a) => a.file_path)].filter((p): p is string => Boolean(p)))];
  if (toRemove.length) await supabase.storage.from("receipts").remove(toRemove);

  revalidateAll();
}

// A boat expense that MYS paid and bills back, with NO payment method yet,
// is not part of the boat's bank/cash balance (balances only count expenses
// that have a method). While such a debt is only PARTLY repaid, each payment
// the boat has made so far still has to leave its account on the payment's
// own date and method: each one is mirrored as an ordinary boat expense row
// (parent_expense_id = the debt, paid by the crew, never billed back) that
// the balances count like any other expense. Rebuilt from scratch on every
// change (idempotent), and removed again once the debt is fully paid - at
// that point the debt itself gets its payment method and counts in full, so
// keeping the rows would count the money twice. A debt that already has a
// method counts in full from the start, so it never gets mirrored rows.
async function syncPartialPaymentRows(supabase: Awaited<ReturnType<typeof createClient>>, expenseId: string) {
  const { data: debt } = await supabase
    .from("expenses")
    .select("id, boat_id, description, category, payment_method, paid_by, bill_to_mys, is_payment_plan, mys_charge_settled_at, created_by")
    .eq("id", expenseId)
    .single();
  if (!debt) return;

  const { error: deleteError } = await supabase.from("expenses").delete().eq("parent_expense_id", expenseId).eq("is_payment_plan", false);
  if (deleteError) {
    console.error("syncPartialPaymentRows: failed to clear mirrored rows", expenseId, deleteError.message);
    return;
  }

  const eligible = debt.paid_by === "management" && debt.bill_to_mys && !debt.is_payment_plan && !debt.payment_method && !debt.mys_charge_settled_at;
  if (!eligible) return;

  const { data: settlements } = await supabase
    .from("mys_debt_settlements")
    .select("amount, paid_date, payment_method")
    .eq("expense_id", expenseId)
    .order("paid_date");
  const rows = (settlements ?? []).filter((st) => st.payment_method && st.paid_date);
  if (rows.length === 0) return;

  const now = new Date().toISOString();
  const { error: insertError } = await supabase.from("expenses").insert(
    rows.map((st) => ({
      boat_id: debt.boat_id,
      parent_expense_id: expenseId,
      description: debt.description,
      amount: st.amount,
      category: debt.category,
      payment_method: st.payment_method,
      expense_date: st.paid_date,
      paid_by: "crew" as const,
      bill_to_mys: false,
      status: "approved" as const,
      is_payment_plan: false,
      is_warranty: false,
      created_by: debt.created_by,
      approved_by: debt.created_by,
      approved_at: now,
    }))
  );
  if (insertError) console.error("syncPartialPaymentRows: failed to mirror payments", expenseId, insertError.message);
}

// After any insert/update of a mys_debt_settlements row, re-sums everything
// paid against the debt row it belongs to and syncs the same "settled"
// markers the old one-click settleMysCharge/markMysAdHocChargePaid used to
// set directly (expenses.mys_charge_settled_at / mys_ad_hoc_charges.status+
// paid_date). Symmetric in both directions - covers not just reaching full
// payment, but also an edit that brings an already-fully-paid row back
// below its full amount (e.g. correcting a payment down), which reopens it
// exactly like reopenExpensePlan does for a boat's own payment plans.
async function syncMysDebtSettledStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  kind: "charge" | "ad_hoc",
  id: string
) {
  const fullAmount =
    kind === "charge"
      ? (await supabase.from("expenses").select("amount").eq("id", id).single()).data?.amount
      : (await supabase.from("mys_ad_hoc_charges").select("amount").eq("id", id).single()).data?.amount;
  if (fullAmount == null) return;

  const { data: settlements } = await supabase
    .from("mys_debt_settlements")
    .select("amount, paid_date, payment_method")
    .eq(kind === "charge" ? "expense_id" : "ad_hoc_charge_id", id);

  const totalPaid = round2((settlements ?? []).reduce((s, p) => s + p.amount, 0));
  const isFullyPaid = totalPaid >= round2(fullAmount);

  if (kind === "charge") {
    const { error } = await supabase
      .from("expenses")
      .update({ mys_charge_settled_at: isFullyPaid ? new Date().toISOString() : null })
      .eq("id", id);
    if (error) throw new Error(error.message);

    // A debt created without a payment method (e.g. a management-fee charge
    // from the monthly billing tool) sits in the boat's "pending
    // (incomplete)" list until it has one. Once it is fully paid, the
    // method it was actually paid with is known - take it from the latest
    // payment recorded (never overwriting a method already set).
    if (isFullyPaid) {
      const latest = [...(settlements ?? [])].sort((a, b) => (a.paid_date < b.paid_date ? 1 : -1))[0];
      if (latest?.payment_method) {
        const { error: methodError } = await supabase
          .from("expenses")
          .update({ payment_method: latest.payment_method })
          .eq("id", id)
          .is("payment_method", null);
        if (methodError) console.error("syncMysDebtSettledStatus: failed to fill payment method", id, methodError.message);
      }
    }
    await syncPartialPaymentRows(supabase, id);
  } else {
    if (isFullyPaid) {
      const latestPaidDate = (settlements ?? []).reduce((max, p) => (p.paid_date > max ? p.paid_date : max), todayLocalISO());
      const { error } = await supabase.from("mys_ad_hoc_charges").update({ status: "paid", paid_date: latestPaidDate }).eq("id", id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from("mys_ad_hoc_charges").update({ status: "unpaid", paid_date: null }).eq("id", id);
      if (error) throw new Error(error.message);
    }
  }
}

// Auto-records the income the moment any payment (partial or full) is
// recorded against a boat charge or ad-hoc charge debt (addMysDebtSettlement
// below) - she shouldn't have to separately re-type what was just paid to
// have it show up on /mys/income, mirroring what addMysInvoicePayment does
// for invoice payments. Stamps the new income row's id back onto the
// settlement so a later edit/delete of that settlement can keep the income
// entry in sync (see updateMysDebtSettlement/deleteMysDebtSettlement).
async function createLinkedIncomeForSettlement(
  supabase: Awaited<ReturnType<typeof createClient>>,
  kind: "charge" | "ad_hoc",
  targetId: string,
  settlementId: string,
  amount: number,
  paidDate: string,
  paymentMethod: PaymentMethod | null,
  notes: string | null
) {
  let description = "";
  let clientName: string | null = null;
  if (kind === "charge") {
    const { data: expense } = await supabase.from("expenses").select("description, boat_id").eq("id", targetId).single();
    description = expense?.description ?? "";
    if (expense?.boat_id) {
      const { data: boat } = await supabase.from("boats").select("name").eq("id", expense.boat_id).single();
      clientName = boat?.name ?? null;
    }
  } else {
    const { data: charge } = await supabase.from("mys_ad_hoc_charges").select("description, client_name").eq("id", targetId).single();
    description = charge?.description ?? "";
    clientName = charge?.client_name ?? null;
  }

  const { data: income, error: incomeError } = await supabase
    .from("mys_income")
    .insert({
      description,
      amount,
      income_date: paidDate,
      client_name: clientName,
      payment_method: paymentMethod,
      notes,
      linked_expense_id: kind === "charge" ? targetId : null,
      linked_ad_hoc_charge_id: kind === "ad_hoc" ? targetId : null,
    })
    .select("id")
    .single();
  if (incomeError || !income) {
    console.error("createLinkedIncomeForSettlement: failed to auto-record income", incomeError);
    return;
  }
  await supabase.from("mys_debt_settlements").update({ mys_income_id: income.id }).eq("id", settlementId);
  revalidatePath("/mys/income");
}

// Records a (possibly partial) payment against a boat charge or ad-hoc
// charge debt row (see 0093_mys_debt_settlements.sql) - a partial payment
// leaves the row open on /mys/debts showing what's still owed, exactly as
// she asked. boatId is only used (for a "charge") to revalidate that
// boat's own finance pages too, since the expense row itself is rendered
// there. linkedIncomeId is set only by linkMysIncomeToDebt, which already
// created its own income row for this exact payment on the /mys/income
// side - passing it here just stamps that id onto the settlement instead
// of creating a second (duplicate) income row.
// Server-side gate for every payment recorded on the MYS side - see
// lib/mys-payment-validation.ts. Returns a translated { error } naming what's
// missing, or null when the payment is complete.
async function paymentIncompleteError(input: Parameters<typeof missingPaymentFields>[0]): Promise<{ error: string } | null> {
  const missing = missingPaymentFields(input);
  if (missing.length === 0) return null;
  const { t } = await getTranslator();
  return { error: t("mys_payment_missing_fields", { fields: missing.map((f) => t(f)).join(", ") }) };
}

export async function addMysDebtSettlement(
  kind: "charge" | "ad_hoc",
  id: string,
  boatId: string | null,
  formData: FormData,
  linkedIncomeId?: string
): Promise<{ error: string } | undefined> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const amount = Number(formData.get("amount") ?? 0);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (amount <= 0) return { error: "Payment amount must be greater than zero" };
  const paidDate = emptyToUndefined(formData.get("paid_date"));
  const paymentMethod = emptyToNull(formData.get("payment_method")) as PaymentMethod | null;
  const notes = emptyToNull(formData.get("notes"));
  // Only offered (and only meaningful) for a "charge" - a real boat expenses
  // row, mirrored into existence with no category yet (see
  // mirrorBoatPaymentExpense above). Letting her set it right here, while
  // recording the payment, means it shows up correctly categorized on the
  // boat's own Expenses list without a separate trip there to fix it.
  const category = kind === "charge" ? (emptyToNull(formData.get("category")) as ExpenseCategory | null) : null;
  // A boat charge must end up with a category: the one chosen here, or the
  // one the expense already has.
  const existingCategory =
    kind === "charge" && !category ? (await supabase.from("expenses").select("category").eq("id", id).single()).data?.category : null;
  const incomplete = await paymentIncompleteError({
    amount,
    date: paidDate,
    method: paymentMethod,
    category: category ?? existingCategory,
    categoryRequired: kind === "charge",
  });
  if (incomplete) return incomplete;

  const { data: settlement, error: insertError } = await supabase
    .from("mys_debt_settlements")
    .insert({
      expense_id: kind === "charge" ? id : null,
      ad_hoc_charge_id: kind === "ad_hoc" ? id : null,
      amount,
      paid_date: paidDate,
      payment_method: paymentMethod,
      notes,
      created_by: profile.id,
    })
    .select("id, paid_date")
    .single();
  if (insertError || !settlement) throw new Error(insertError?.message ?? "Failed to record payment");

  if (category) {
    const { error: categoryError } = await supabase.from("expenses").update({ category }).eq("id", id);
    if (categoryError) console.error("addMysDebtSettlement: failed to set expense category", categoryError);
  }

  await syncMysDebtSettledStatus(supabase, kind, id);

  if (linkedIncomeId) {
    await supabase.from("mys_debt_settlements").update({ mys_income_id: linkedIncomeId }).eq("id", settlement.id);
  } else {
    await createLinkedIncomeForSettlement(supabase, kind, id, settlement.id, amount, settlement.paid_date, paymentMethod, notes);
  }

  if (kind === "charge" && boatId) revalidatePath(`/boats/${boatId}/finance/expenses`);
  revalidateDebts();
}

// Edits a previously-recorded settlement (e.g. fixing an amount, date, or
// payment method typo) - re-syncs the parent debt row's settled status
// afterward, since correcting the amount can change whether it's now fully
// paid (either direction). Also keeps this settlement's auto-recorded
// income entry (if it has one - see createLinkedIncomeForSettlement) in
// sync with the correction, so /mys/income never shows a stale copy of
// what the payment used to be.
export async function updateMysDebtSettlement(
  settlementId: string,
  kind: "charge" | "ad_hoc",
  targetId: string,
  boatId: string | null,
  formData: FormData
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const amount = Number(formData.get("amount") ?? 0);
  if (amount <= 0) return { error: "Payment amount must be greater than zero" };
  const paidDate = emptyToUndefined(formData.get("paid_date"));
  const paymentMethod = emptyToNull(formData.get("payment_method")) as PaymentMethod | null;
  const notes = emptyToNull(formData.get("notes"));
  const incomplete = await paymentIncompleteError({ amount, date: paidDate, method: paymentMethod });
  if (incomplete) return incomplete;

  const { data: updated, error } = await supabase
    .from("mys_debt_settlements")
    .update({ amount, paid_date: paidDate, payment_method: paymentMethod, notes })
    .eq("id", settlementId)
    .select("mys_income_id")
    .single();
  if (error) throw new Error(error.message);

  await syncMysDebtSettledStatus(supabase, kind, targetId);

  if (updated?.mys_income_id) {
    await supabase
      .from("mys_income")
      .update({ amount, income_date: paidDate, payment_method: paymentMethod, notes })
      .eq("id", updated.mys_income_id);
    revalidatePath("/mys/income");
  }

  if (kind === "charge" && boatId) revalidatePath(`/boats/${boatId}/finance/expenses`);
  revalidateDebts();
}

// Removes a previously-recorded (possibly mistaken/duplicate) settlement
// outright - e.g. the double €80 entry that overpaid a debt into a
// negative remaining balance. Re-syncs the parent debt's settled status
// afterward, same as updateMysDebtSettlement - deleting one can reopen an
// already-"paid" row exactly like editing its amount down can. Also
// deletes this settlement's auto-recorded income entry (if it has one),
// since that income row only ever existed to represent this exact payment
// - leaving it behind once the payment itself is gone would double-count
// nothing, but would misrepresent income that was never actually received.
export async function deleteMysDebtSettlement(
  settlementId: string,
  kind: "charge" | "ad_hoc",
  targetId: string,
  boatId: string | null
) {
  await requireManagement();
  const supabase = await createClient();

  const { data: deleted, error } = await supabase
    .from("mys_debt_settlements")
    .delete()
    .eq("id", settlementId)
    .select("mys_income_id")
    .single();
  if (error) throw new Error(error.message);

  await syncMysDebtSettledStatus(supabase, kind, targetId);

  if (deleted?.mys_income_id) {
    await supabase.from("mys_income").delete().eq("id", deleted.mys_income_id);
    revalidatePath("/mys/income");
  }

  if (kind === "charge" && boatId) revalidatePath(`/boats/${boatId}/finance/expenses`);
  revalidateDebts();
}

// Edits a "charge"-kind debt row directly from /mys/debts - since that row
// IS a real boat expenses row (paid_by='management'), this writes straight
// to it (description/amount/date only, not the other expense fields a full
// edit form would touch) rather than through the boat side's own generic
// updateExpense, which would also require/overwrite category/payment_method/
// paid_by. Reverse-syncs the mys_expenses row that originally mirrored this
// charge into existence, if any.
export async function updateMysDebtCharge(boatId: string, expenseId: string, formData: FormData) {
  await requireManagement();
  const supabase = await createClient();

  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const date = emptyToNull(formData.get("date"));

  const { error } = await supabase.from("expenses").update({ description, amount, expense_date: date }).eq("id", expenseId);
  if (error) throw new Error(error.message);

  await syncMysExpenseFromDebtEdit(supabase, "linked_expense_id", expenseId, { description, amount, date });

  revalidatePath(`/boats/${boatId}/finance/expenses`);
  revalidatePath(`/boats/${boatId}`);
  revalidatePath("/mys/expenses");
  revalidateDebts();
}

// Deletes a "charge"-kind debt row directly from /mys/debts - i.e. actually
// deletes the real boat expense it is (via the same deleteExpense() the
// boat's own Expenses page uses, attachment/storage cleanup included), not
// just a local removal from this list. The mys_expenses row that mirrored
// it into existence, if any, isn't deleted - its own link column just goes
// null (on delete set null, see 0087_mys_expense_linked_boat_expense.sql),
// leaving her own cost bookkeeping intact but no longer tracked as a debt.
//
// Refuses (returning { error }, for the same redaction reason as
// deleteMysExpense above) when deleting would orphan accounting that hangs
// off this charge: payments already recorded against it (each auto-created
// an income row that would be left pointing at nothing), a match to a bank
// statement line, or an invoice. deleteMysExpense already guards the
// equivalent cases for the linked-expense path.
export async function deleteMysDebtCharge(
  boatId: string,
  expenseId: string,
  receiptPath: string | null,
  photoPath: string | null
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();
  const { t } = await getTranslator();

  const [{ data: expense }, { count: settlementCount }] = await Promise.all([
    supabase.from("expenses").select("mys_invoice_id, bank_statement_line_id, mys_charge_settled_at").eq("id", expenseId).maybeSingle(),
    supabase.from("mys_debt_settlements").select("id", { count: "exact", head: true }).eq("expense_id", expenseId),
  ]);
  if (expense?.mys_invoice_id) return { error: t("error_mys_charge_invoiced") };
  if (expense?.bank_statement_line_id) return { error: t("error_mys_charge_bank_matched") };
  if ((settlementCount ?? 0) > 0 || expense?.mys_charge_settled_at) return { error: t("error_mys_charge_has_payments") };

  // Not the boat page's deleteExpense: that one refuses an expense managed from
  // /mys/debts, and this IS the /mys/debts delete.
  await deleteExpenseRow(supabase, expenseId, receiptPath, photoPath);
  await revalidateBoatExpenses(boatId);
  revalidatePath("/mys/expenses");
  revalidateDebts();
}

// Signed upload URL for the invoice she issued the client for an ad-hoc
// charge - same direct-to-storage pattern as createMysSupplierUploadUrl
// (src/lib/actions/mys-commissions.ts), same shared "receipts" bucket.
export async function createMysAdHocChargeUploadUrl(fileName: string) {
  await requireManagement();
  const supabase = await createClient();
  const safeName = fileName.replace(/[^\w.\-]+/g, "_");
  const storagePath = `mys/${Date.now()}_${safeName}`;
  const { data, error } = await supabase.storage.from("receipts").createSignedUploadUrl(storagePath);
  if (error) throw new Error(error.message);
  return { path: storagePath, token: data.token };
}

async function insertAdHocChargeAttachments(
  supabase: Awaited<ReturnType<typeof createClient>>,
  chargeId: string,
  paths: string[],
  createdBy: string | null
) {
  if (paths.length === 0) return;
  const { error } = await supabase
    .from("mys_ad_hoc_charge_attachments")
    .insert(paths.map((file_path) => ({ ad_hoc_charge_id: chargeId, file_path, created_by: createdBy })));
  if (error) {
    await supabase.storage.from("receipts").remove(paths);
    throw new Error(error.message);
  }
}

export async function removeMysAdHocChargeAttachment(attachmentId: string, filePath: string) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_ad_hoc_charge_attachments").delete().eq("id", attachmentId);
  if (error) throw new Error(error.message);

  await supabase.storage.from("receipts").remove([filePath]);

  revalidateDebts();
}

// Edits an "ad_hoc"-kind debt row directly from /mys/debts. Reverse-syncs
// the mys_expenses row that mirrored this charge into existence, if any -
// see syncMysExpenseFromDebtEdit above. Newly-uploaded invoice files
// (attachment_paths, from createMysAdHocChargeUploadUrl) are added
// alongside whatever's already attached - removing one is a separate action
// (removeMysAdHocChargeAttachment), not done here.
export async function updateMysAdHocCharge(chargeId: string, formData: FormData) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const date = emptyToNull(formData.get("date"));
  const newPaths = formData.getAll("attachment_paths").filter((v): v is string => typeof v === "string" && v.length > 0);

  const { error } = await supabase
    .from("mys_ad_hoc_charges")
    .update({ description, amount, charge_date: date ?? undefined })
    .eq("id", chargeId);
  if (error) throw new Error(error.message);

  await insertAdHocChargeAttachments(supabase, chargeId, newPaths, profile.id);

  await syncMysExpenseFromDebtEdit(supabase, "linked_ad_hoc_charge_id", chargeId, { description, amount, date });

  revalidatePath("/mys/expenses");
  revalidateDebts();
}

// Charging a client/boat for something. If the picked name is an actual
// fleet boat (checked here server-side, never trusted from the client),
// this writes a real `expenses` row on that boat instead of a standalone
// mys_ad_hoc_charges one - paid_by: 'management' is the exact same flag a
// boat's own expense form already uses for "MYS covered this cost", and
// the debts page already surfaces every such unsettled expense
// automatically (see mys/debts/page.tsx's `charges` query) - so a boat
// charge needs no separate debt-tracking record of its own, and appears
// directly in that boat's own Expenses list at the same time. Only a name
// that matches no real boat (a genuinely one-off/external client) still
// goes into mys_ad_hoc_charges, exactly as before.
export async function createMysAdHocCharge(formData: FormData) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const clientName = String(formData.get("client_name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const chargeDate = emptyToUndefined(formData.get("charge_date"));
  const notes = emptyToNull(formData.get("notes"));

  const { data: matchedBoat } = await supabase.from("boats").select("id").eq("name", clientName).maybeSingle();

  if (matchedBoat) {
    const now = new Date().toISOString();
    const { error } = await supabase.from("expenses").insert({
      boat_id: matchedBoat.id,
      description,
      amount,
      category: "other",
      paid_by: "management",
      // Same reasoning as mirrorBoatPaymentExpense above - a genuine
      // MYS-initiated client charge, always a real debt.
      bill_to_mys: true,
      expense_date: chargeDate,
      notes,
      status: "approved",
      created_by: profile.id,
      approved_by: profile.id,
      approved_at: now,
    });
    if (error) throw new Error(error.message);
    revalidatePath(`/boats/${matchedBoat.id}/finance/expenses`);
    revalidatePath(`/boats/${matchedBoat.id}`);
  } else {
    const { error } = await supabase.from("mys_ad_hoc_charges").insert({
      client_name: clientName,
      description,
      amount,
      charge_date: chargeDate,
      notes,
    });
    if (error) throw new Error(error.message);
  }

  revalidateDebts();
}

export async function deleteMysAdHocCharge(chargeId: string) {
  await requireManagement();
  const supabase = await createClient();

  const { data: attachments } = await supabase
    .from("mys_ad_hoc_charge_attachments")
    .select("file_path")
    .eq("ad_hoc_charge_id", chargeId);

  const { error } = await supabase.from("mys_ad_hoc_charges").delete().eq("id", chargeId);
  if (error) throw new Error(error.message);

  const paths = (attachments ?? []).map((a) => a.file_path);
  if (paths.length > 0) await supabase.storage.from("receipts").remove(paths);

  // The originating mys_expenses row (if any) just loses its link (on
  // delete set null) rather than being deleted itself - revalidate so its
  // now-stale "also added to debts" note disappears from /mys/expenses too.
  revalidatePath("/mys/expenses");
  revalidateDebts();
}

function revalidateInvoices() {
  revalidatePath("/mys");
  revalidatePath("/mys/invoices");
  // The generated invoice document itself (Amount Paid/Balance Due,
  // computed live from mys_invoice_payments) - revalidatePath("/mys/invoices")
  // above only ever covers that exact literal path, not this nested dynamic
  // route, so every payment change needs this one named explicitly too.
  revalidatePath("/mys/invoices/[id]", "page");
  revalidatePath("/mys/debts");
}

// Issued straight away as either a real invoice ('sent') or, with
// asProforma, a 'proforma' - never as a 'draft' (the table's own default,
// which is why the status is always written explicitly). invoice_number/
// issued_date fill in from the table's own defaults (see
// 0073_mys_module.sql).
//
// Freely-typed line items (product/service, quantity, price, VAT%) rather
// than a single amount - matching the multi-line invoice creation flow she
// wants (see mys-invoices-manager.tsx). Called directly with a typed object
// rather than a <form action>, since the line list is dynamic - same shape
// as createMysInvoiceFromDebts. clientName is matched against the fleet's
// own boats server-side (never trusted/picked via a separate boat_id field)
// so the picker in the UI is just one combined client-name list.
// The kind (invoice or proforma) is chosen in the form; it can still be
// switched later from the invoice row's own status menu
// (markMysInvoiceProforma / markMysInvoiceSent).
export async function createMysInvoice({
  clientName,
  clientEmail,
  title,
  dueDate,
  lines,
  asProforma,
}: {
  clientName: string;
  clientEmail: string | null;
  title: string;
  dueDate: string | null;
  lines: { description: string; quantity: number; unitPrice: number; vatPercent: number; discountPercent?: number }[];
  asProforma?: boolean;
}) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const verifiedLines = lines
    .map((l) => {
      const quantity = Number(l.quantity) || 0;
      const unitPrice = Number(l.unitPrice) || 0;
      const vatPercent = Number(l.vatPercent) || 0;
      const discountPercent = clampDiscountPercent(l.discountPercent);
      // The line's amount is the NET figure, after its discount.
      const amount = invoiceLineAmount(quantity, unitPrice, discountPercent);
      return {
        description: l.description.trim(),
        quantity,
        unitPrice,
        discountPercent,
        amount,
        vatPercent,
        vatAmount: round2(amount * (vatPercent / 100)),
      };
    })
    .filter((l) => l.description && l.quantity > 0);
  if (verifiedLines.length === 0) throw new Error("Add at least one line item");

  const { data: matchedBoat } = await supabase.from("boats").select("id").eq("name", clientName).maybeSingle();

  const amount = round2(verifiedLines.reduce((s, l) => s + l.amount, 0));
  const vatAmount = round2(verifiedLines.reduce((s, l) => s + l.vatAmount, 0));

  const { data: invoice, error: invoiceError } = await supabase
    .from("mys_invoices")
    .insert({
      boat_id: matchedBoat?.id ?? null,
      client_name: clientName,
      client_email: clientEmail,
      description: title.trim(),
      amount,
      vat_amount: vatAmount,
      due_date: dueDate,
      created_by: profile.id,
      status: asProforma ? "proforma" : "sent",
    })
    .select("id")
    .single();
  if (invoiceError) throw new Error(invoiceError.message);

  const { error: linesError } = await supabase.from("mys_invoice_lines").insert(
    verifiedLines.map((l, index) => ({
      invoice_id: invoice.id,
      description: l.description,
      quantity: l.quantity,
      unit_price: l.unitPrice,
      amount: l.amount,
      // discount_percent needs 0141_mys_invoice_line_discount.sql; a line with
      // no discount never sends it.
      ...(l.discountPercent > 0 ? { discount_percent: l.discountPercent } : {}),
      vat_percent: l.vatPercent,
      vat_amount: l.vatAmount,
      sort_order: index,
    }))
  );
  if (linesError) {
    await supabase.from("mys_invoices").delete().eq("id", invoice.id);
    throw new Error(linesError.message);
  }

  revalidateInvoices();
}

// Signed upload URL for the real invoice document she issues through her
// external accounting software - same direct-to-storage pattern as
// createMysExpenseUploadUrl/createMysIncomeUploadUrl above.
export async function createMysInvoiceUploadUrl(fileName: string) {
  await requireManagement();
  const supabase = await createClient();
  const safeName = fileName.replace(/[^\w.\-]+/g, "_");
  const storagePath = `mys/${Date.now()}_${safeName}`;
  const { data, error } = await supabase.storage.from("receipts").createSignedUploadUrl(storagePath);
  if (error) throw new Error(error.message);
  return { path: storagePath, token: data.token };
}

// Lightweight sibling to updateMysInvoice, scoped to just the attached real
// invoice file (invoice_path) - the Invoices page's per-row upload control
// uses this instead, now that editing the invoice's own fields (client/
// description/amount/status) lives on the Debts page's invoice-row actions.
export async function updateMysInvoiceFile(invoiceId: string, formData: FormData) {
  await requireManagement();
  const supabase = await createClient();

  const { data: existing } = await supabase.from("mys_invoices").select("invoice_path").eq("id", invoiceId).single();
  const invoicePath = emptyToNull(formData.get("invoice_path"));

  const { error } = await supabase.from("mys_invoices").update({ invoice_path: invoicePath }).eq("id", invoiceId);
  if (error) throw new Error(error.message);

  if (existing?.invoice_path && existing.invoice_path !== invoicePath) {
    await supabase.storage.from("receipts").remove([existing.invoice_path]);
  }

  revalidateInvoices();
}

// Lets an invoice be corrected before it's paid - client/description/
// due-date always; amount/vat_amount only when this invoice has no
// mys_invoice_lines (a plain manually-typed invoice, where she already
// enters the amount directly at creation) - a combined-from-debts
// invoice's amount/vat_amount must stay exactly what they were computed as
// from its real linked expenses/charges, or the invoice total would drift
// from what those records actually say. Refused once 'paid' - the amount
// then represents money already reconciled as received, same reasoning
// updateMysSupplierCommission already applies once a commission is paid.
// invoice_path is left untouched unless the caller explicitly sends it
// (formData.has, not just a truthy value) - the file itself is managed
// only from the Invoices page's own upload/remove controls
// (updateMysInvoiceFile), never as a side effect of editing these fields.
export async function updateMysInvoice(invoiceId: string, formData: FormData): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const [{ data: existing }, { count: lineCount }] = await Promise.all([
    supabase.from("mys_invoices").select("status, invoice_path").eq("id", invoiceId).single(),
    supabase.from("mys_invoice_lines").select("id", { count: "exact", head: true }).eq("invoice_id", invoiceId),
  ]);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (existing?.status === "paid") {
    return { error: "This invoice has already been marked paid and can't be edited" };
  }

  const invoicePath = formData.has("invoice_path") ? emptyToNull(formData.get("invoice_path")) : (existing?.invoice_path ?? null);

  const { error } = await supabase
    .from("mys_invoices")
    .update({
      client_name: String(formData.get("client_name") ?? "").trim(),
      client_email: emptyToNull(formData.get("client_email")),
      client_company_details: emptyToNull(formData.get("client_company_details")),
      description: String(formData.get("description") ?? "").trim(),
      due_date: emptyToNull(formData.get("due_date")),
      invoice_path: invoicePath,
      ...(lineCount === 0
        ? { amount: Number(formData.get("amount") ?? 0), vat_amount: Number(formData.get("vat_amount") ?? 0) }
        : {}),
    })
    .eq("id", invoiceId);

  if (error) throw new Error(error.message);

  if (existing?.invoice_path && existing.invoice_path !== invoicePath) {
    await supabase.storage.from("receipts").remove([existing.invoice_path]);
  }

  revalidateInvoices();
}

// Corrects one line of a combined-from-debts invoice (description/amount/
// VAT%) after issuing - e.g. fixing a rate or a typo. vat_amount is always
// recomputed here from amount*vat_percent, never trusted from the client
// (same rule createMysInvoiceFromDebts already applies at creation time).
// Since a lines-based invoice's own amount/vat_amount are just the sum of
// its lines (updateMysInvoice refuses to edit them directly - see above),
// editing a line has to also re-sum every line back onto the parent
// mys_invoices row, or the header total would silently drift from what its
// lines actually say.
// quantity/unit_price are optional in formData for backward compatibility
// with mys-debts-manager.tsx's own editLines UI, which predates the
// quantity/unit_price columns and only ever sends amount+vat_percent
// directly. When quantity is present (mys-invoices-manager.tsx's fuller
// edit panel), amount is always recomputed from quantity*unit_price here,
// never trusted as sent.
export async function updateMysInvoiceLine(lineId: string, formData: FormData) {
  await requireManagement();
  const supabase = await createClient();

  const { data: line } = await supabase.from("mys_invoice_lines").select("invoice_id, quantity, unit_price").eq("id", lineId).single();
  if (!line) throw new Error("Invoice line not found");

  const vatPercent = Number(formData.get("vat_percent") ?? 0);
  let amount: number;
  let quantity = line.quantity;
  let unitPrice = line.unit_price;
  // Only sent by the full edit panel, and only for a line that has (or just had)
  // a discount; absent means the line's discount is left as it is.
  const discountPercent = clampDiscountPercent(formData.get("discount_percent") as string | null);
  if (formData.has("quantity")) {
    quantity = Number(formData.get("quantity") ?? 0);
    unitPrice = Number(formData.get("unit_price") ?? 0);
    amount = invoiceLineAmount(quantity, unitPrice, discountPercent);
  } else {
    amount = Number(formData.get("amount") ?? 0);
  }
  const vatAmount = round2(amount * (vatPercent / 100));

  const { error: lineError } = await supabase
    .from("mys_invoice_lines")
    .update({
      description: String(formData.get("description") ?? "").trim(),
      quantity,
      unit_price: unitPrice,
      amount,
      // Written when the panel sent it (including back to 0 when a discount is
      // removed). Needs 0141_mys_invoice_line_discount.sql.
      ...(formData.has("quantity") && formData.has("discount_percent") ? { discount_percent: discountPercent } : {}),
      vat_percent: vatPercent,
      vat_amount: vatAmount,
      ...(formData.has("sort_order") ? { sort_order: Number(formData.get("sort_order")) } : {}),
    })
    .eq("id", lineId);
  if (lineError) throw new Error(lineError.message);

  const { data: allLines } = await supabase.from("mys_invoice_lines").select("amount, vat_amount").eq("invoice_id", line.invoice_id);
  const totalAmount = round2((allLines ?? []).reduce((s, l) => s + l.amount, 0));
  const totalVat = round2((allLines ?? []).reduce((s, l) => s + l.vat_amount, 0));

  const { error: invoiceError } = await supabase
    .from("mys_invoices")
    .update({ amount: totalAmount, vat_amount: totalVat })
    .eq("id", line.invoice_id);
  if (invoiceError) throw new Error(invoiceError.message);

  revalidateInvoices();
}

// Detaches one line from a combined-from-debts invoice and returns its
// source (the boat expense or ad-hoc charge it was billed from) to the open
// debts list - the exact inverse of the link createMysInvoiceFromDebts
// writes when the line is first created. Refused once the invoice has any
// payment recorded against it (same caution voidMysInvoice applies) or is
// already void, since either means the invoice's current total is no
// longer just "whatever its lines add up to" - unlinking a line then would
// silently make the numbers wrong instead of safely reopening a debt. If
// this was the invoice's last remaining line, the now-empty invoice
// (nothing left to bill) is deleted outright rather than left behind as a
// zero-value phantom.
export async function removeMysInvoiceLine(lineId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: line } = await supabase
    .from("mys_invoice_lines")
    .select("id, invoice_id, source_type, source_id")
    .eq("id", lineId)
    .single();
  if (!line) throw new Error("Invoice line not found");

  const [{ data: invoice }, { count: paymentCount }] = await Promise.all([
    supabase.from("mys_invoices").select("status").eq("id", line.invoice_id).single(),
    supabase.from("mys_invoice_payments").select("id", { count: "exact", head: true }).eq("invoice_id", line.invoice_id),
  ]);
  if (!invoice) throw new Error("Invoice not found");
  // Returned, not thrown - see deleteMysExpense's comment on why: this
  // app's production build redacts a thrown Server Action error's message.
  if (invoice.status === "void") return { error: "This invoice is already void" };
  if (paymentCount && paymentCount > 0) {
    return { error: "This invoice already has payments recorded against it and can't be changed" };
  }

  const { error: deleteLineError } = await supabase.from("mys_invoice_lines").delete().eq("id", lineId);
  if (deleteLineError) throw new Error(deleteLineError.message);

  if (line.source_type === "charge" && line.source_id) {
    await supabase.from("expenses").update({ mys_invoice_id: null }).eq("id", line.source_id);
  } else if (line.source_type === "ad_hoc" && line.source_id) {
    await supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).eq("id", line.source_id);
  }

  const { data: remainingLines } = await supabase.from("mys_invoice_lines").select("amount, vat_amount").eq("invoice_id", line.invoice_id);

  if (!remainingLines || remainingLines.length === 0) {
    const { error: deleteInvoiceError } = await supabase.from("mys_invoices").delete().eq("id", line.invoice_id);
    if (deleteInvoiceError) throw new Error(deleteInvoiceError.message);
  } else {
    const totalAmount = round2(remainingLines.reduce((s, l) => s + l.amount, 0));
    const totalVat = round2(remainingLines.reduce((s, l) => s + l.vat_amount, 0));
    const { error: invoiceError } = await supabase
      .from("mys_invoices")
      .update({ amount: totalAmount, vat_amount: totalVat })
      .eq("id", line.invoice_id);
    if (invoiceError) throw new Error(invoiceError.message);
  }

  revalidateInvoices();
}

// Adds a fresh line to an already-issued invoice during full edit
// (mys-invoices-manager.tsx's edit panel) - same guards as
// removeMysInvoiceLine (refuses once void, already paid, or any payment is
// recorded, since the invoice's current total then represents money
// already reconciled/committed and must not silently change). Unlike
// createMysInvoiceFromDebts's lines, a manually-added line here traces
// back to no debt row, so source_type/source_id stay null. A blank or
// zero-quantity draft row is silently skipped rather than erroring - the
// edit panel's "add line" starts blank and she may not fill every row.
export async function addMysInvoiceLine(invoiceId: string, formData: FormData): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const [{ data: invoice }, { count: paymentCount }] = await Promise.all([
    supabase.from("mys_invoices").select("status").eq("id", invoiceId).single(),
    supabase.from("mys_invoice_payments").select("id", { count: "exact", head: true }).eq("invoice_id", invoiceId),
  ]);
  if (!invoice) throw new Error("Invoice not found");
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (invoice.status === "void") return { error: "This invoice is already void" };
  if (invoice.status === "paid") return { error: "This invoice has already been marked paid and can't be edited" };
  if (paymentCount && paymentCount > 0) {
    return { error: "This invoice already has payments recorded against it and can't be changed" };
  }

  const description = String(formData.get("description") ?? "").trim();
  const quantity = Number(formData.get("quantity") ?? 0);
  const unitPrice = Number(formData.get("unit_price") ?? 0);
  const vatPercent = Number(formData.get("vat_percent") ?? 0);
  if (!description || quantity <= 0) return undefined;
  const discountPercent = clampDiscountPercent(formData.get("discount_percent") as string | null);
  const amount = invoiceLineAmount(quantity, unitPrice, discountPercent);
  const vatAmount = round2(amount * (vatPercent / 100));

  const { error: lineError } = await supabase.from("mys_invoice_lines").insert({
    invoice_id: invoiceId,
    description,
    quantity,
    unit_price: unitPrice,
    amount,
    ...(discountPercent > 0 ? { discount_percent: discountPercent } : {}),
    vat_percent: vatPercent,
    vat_amount: vatAmount,
    ...(formData.has("sort_order") ? { sort_order: Number(formData.get("sort_order")) } : {}),
  });
  if (lineError) throw new Error(lineError.message);

  const { data: allLines } = await supabase.from("mys_invoice_lines").select("amount, vat_amount").eq("invoice_id", invoiceId);
  const totalAmount = round2((allLines ?? []).reduce((s, l) => s + l.amount, 0));
  const totalVat = round2((allLines ?? []).reduce((s, l) => s + l.vat_amount, 0));

  const { error: invoiceError } = await supabase
    .from("mys_invoices")
    .update({ amount: totalAmount, vat_amount: totalVat })
    .eq("id", invoiceId);
  if (invoiceError) throw new Error(invoiceError.message);

  revalidateInvoices();
}

// Links a manually-typed invoice line (source_type/source_id null) to an
// existing open debt so that debt stops showing as owed - a pure
// bookkeeping link, it never changes the invoice's totals or payments.
// Deterministic only: the debt must still be open and its amount must equal
// the line's amount to the cent, otherwise nothing is linked (no guessing).
export async function linkMysInvoiceLineToDebt(
  lineId: string,
  debtKind: "charge" | "ad_hoc",
  debtId: string
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: line } = await supabase
    .from("mys_invoice_lines")
    .select("id, invoice_id, amount, vat_amount, source_type, source_id")
    .eq("id", lineId)
    .single();
  if (!line) return { error: "Invoice line not found" };
  const lineAmounts = [round2(line.amount), round2(line.amount + (line.vat_amount ?? 0))];
  if (line.source_type || line.source_id) return { error: "This line is already linked to a debt" };

  const { data: invoice } = await supabase.from("mys_invoices").select("status").eq("id", line.invoice_id).single();
  if (!invoice || invoice.status === "void") return { error: "This invoice is void" };

  if (debtKind === "charge") {
    const { data: expense } = await supabase
      .from("expenses")
      .select("id, amount, paid_by, bill_to_mys, status, is_payment_plan, mys_invoice_id")
      .eq("id", debtId)
      .single();
    if (
      !expense ||
      expense.paid_by !== "management" ||
      !expense.bill_to_mys ||
      expense.status !== "approved" ||
      expense.is_payment_plan ||
      expense.mys_invoice_id
    )
      return { error: "This debt is no longer open" };
    if (!lineAmounts.includes(round2(expense.amount))) return { error: "The debt amount doesn't match the line amount" };
    const { error } = await supabase.from("expenses").update({ mys_invoice_id: line.invoice_id }).eq("id", debtId);
    if (error) {
      console.error("linkMysInvoiceLineToDebt expense update failed:", error.message);
      return { error: error.message };
    }
  } else {
    const { data: charge } = await supabase.from("mys_ad_hoc_charges").select("id, amount, status, invoice_id").eq("id", debtId).single();
    if (!charge || charge.status !== "unpaid" || charge.invoice_id) return { error: "This debt is no longer open" };
    if (!lineAmounts.includes(round2(charge.amount))) return { error: "The debt amount doesn't match the line amount" };
    const { error } = await supabase.from("mys_ad_hoc_charges").update({ invoice_id: line.invoice_id }).eq("id", debtId);
    if (error) {
      console.error("linkMysInvoiceLineToDebt charge update failed:", error.message);
      return { error: error.message };
    }
  }

  const { error: lineError } = await supabase
    .from("mys_invoice_lines")
    .update({ source_type: debtKind, source_id: debtId })
    .eq("id", lineId);
  if (lineError) {
    console.error("linkMysInvoiceLineToDebt line update failed:", lineError.message);
    // Roll the debt back so it isn't half-linked.
    if (debtKind === "charge") await supabase.from("expenses").update({ mys_invoice_id: null }).eq("id", debtId);
    else await supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).eq("id", debtId);
    return { error: lineError.message };
  }

  revalidateInvoices();
  revalidatePath("/mys/debts");
}

// Attaches one or more open supplier payments (debts) to an already-issued
// invoice, for the case where the client paid ONE invoice that is higher than
// the payments MYS made on their behalf, and one invoice can cover several of
// them (so the exact-amount line link above doesn't apply). Deterministic
// rules only: the invoice must be sent/paid, every debt must still be open and
// belong to the invoice's own boat/client, and the attached payments together
// may never exceed what the invoice bills (gross incl. VAT). Nothing is
// guessed about which debt belongs to which line.
export async function linkMysDebtsToInvoice(
  invoiceId: string,
  debts: { kind: "charge" | "ad_hoc"; id: string }[]
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();
  if (debts.length === 0) return { error: "Select at least one payment to attach" };

  const { data: invoice } = await supabase
    .from("mys_invoices")
    .select("id, status, boat_id, client_name, amount, vat_amount")
    .eq("id", invoiceId)
    .single();
  if (!invoice) return { error: "Invoice not found" };
  if (invoice.status !== "sent" && invoice.status !== "paid") {
    return { error: "Only an issued (sent or paid) invoice can have payments attached" };
  }
  const invoiceClient = invoice.client_name.trim().toLowerCase();

  const verified: { kind: "charge" | "ad_hoc"; id: string; amount: number }[] = [];
  for (const d of debts) {
    if (d.kind === "charge") {
      const { data: expense } = await supabase
        .from("expenses")
        .select("id, boat_id, amount, paid_by, bill_to_mys, status, is_payment_plan, mys_invoice_id")
        .eq("id", d.id)
        .single();
      if (
        !expense ||
        expense.paid_by !== "management" ||
        !expense.bill_to_mys ||
        expense.status !== "approved" ||
        expense.is_payment_plan ||
        expense.mys_invoice_id
      )
        return { error: "One of the selected payments is no longer open" };
      if (!invoice.boat_id || expense.boat_id !== invoice.boat_id) return { error: "A selected payment belongs to a different boat than the invoice" };
      // Money already received against this debt (or marked settled) must not
      // be double-counted by also attaching it to an invoice.
      const [{ count: settlementCount }, { data: settledRow }] = await Promise.all([
        supabase.from("mys_debt_settlements").select("id", { count: "exact", head: true }).eq("expense_id", d.id),
        supabase.from("expenses").select("mys_charge_settled_at").eq("id", d.id).single(),
      ]);
      if ((settlementCount ?? 0) > 0 || settledRow?.mys_charge_settled_at) return { error: "A selected payment already has money received against it" };
      verified.push({ kind: "charge", id: d.id, amount: expense.amount });
    } else {
      const { data: charge } = await supabase.from("mys_ad_hoc_charges").select("id, client_name, amount, status, invoice_id").eq("id", d.id).single();
      if (!charge || charge.status !== "unpaid" || charge.invoice_id) return { error: "One of the selected payments is no longer open" };
      if (charge.client_name.trim().toLowerCase() !== invoiceClient) return { error: "A selected payment belongs to a different client than the invoice" };
      const { count: adHocSettlements } = await supabase
        .from("mys_debt_settlements")
        .select("id", { count: "exact", head: true })
        .eq("ad_hoc_charge_id", d.id);
      if ((adHocSettlements ?? 0) > 0) return { error: "A selected payment already has money received against it" };
      verified.push({ kind: "ad_hoc", id: d.id, amount: charge.amount });
    }
  }

  // What's already attached to this invoice (from its lines or an earlier
  // attach) counts against the invoice's total too.
  const [{ data: attachedExpenses }, { data: attachedAdHoc }] = await Promise.all([
    supabase.from("expenses").select("amount").eq("mys_invoice_id", invoiceId),
    supabase.from("mys_ad_hoc_charges").select("amount").eq("invoice_id", invoiceId),
  ]);
  const alreadyAttached = round2(
    (attachedExpenses ?? []).reduce((sum, e) => sum + e.amount, 0) + (attachedAdHoc ?? []).reduce((sum, c) => sum + c.amount, 0)
  );
  const check = checkDebtsFitInvoice({
    invoiceAmount: invoice.amount,
    invoiceVat: invoice.vat_amount ?? 0,
    alreadyAttached,
    selected: round2(verified.reduce((sum, v) => sum + v.amount, 0)),
  });
  if (!check.ok) return { error: "The selected payments together exceed the invoice amount" };

  const done: typeof verified = [];
  for (const v of verified) {
    const { error } =
      v.kind === "charge"
        ? await supabase.from("expenses").update({ mys_invoice_id: invoiceId }).eq("id", v.id).is("mys_invoice_id", null)
        : await supabase.from("mys_ad_hoc_charges").update({ invoice_id: invoiceId }).eq("id", v.id).is("invoice_id", null);
    if (error) {
      console.error("linkMysDebtsToInvoice update failed:", error.message);
      // Roll back what was already attached so nothing is half-linked.
      for (const prev of done) {
        if (prev.kind === "charge") await supabase.from("expenses").update({ mys_invoice_id: null }).eq("id", prev.id);
        else await supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).eq("id", prev.id);
      }
      return { error: error.message };
    }
    done.push(v);
  }

  revalidateInvoices();
  revalidatePath("/mys/debts");
}

// Detaches a payment that was attached with linkMysDebtsToInvoice, reopening
// it as a debt. A payment that is part of an invoice line (built into the
// invoice, or linked to a line) is refused - that one is released by editing
// or voiding the invoice itself.
export async function unlinkMysDebtFromInvoice(debtKind: "charge" | "ad_hoc", debtId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { count: lineCount } = await supabase
    .from("mys_invoice_lines")
    .select("id", { count: "exact", head: true })
    .eq("source_type", debtKind)
    .eq("source_id", debtId);
  if (lineCount && lineCount > 0) return { error: "This payment is part of an invoice line - edit or void the invoice to release it" };

  const { error } =
    debtKind === "charge"
      ? await supabase.from("expenses").update({ mys_invoice_id: null }).eq("id", debtId)
      : await supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).eq("id", debtId);
  if (error) {
    console.error("unlinkMysDebtFromInvoice failed:", error.message);
    return { error: error.message };
  }

  revalidateInvoices();
  revalidatePath("/mys/debts");
}

// Marks/unmarks a manually-typed line on a paid invoice as an advance (money
// received before its cost was recorded as a debt) - while marked and
// unlinked, its gross amount counts as client credit on /mys/debts. Needs
// migration 0130; before it is applied the update fails and an error is
// returned.
export async function setMysInvoiceLineAdvance(lineId: string, isAdvance: boolean): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: line } = await supabase.from("mys_invoice_lines").select("id, invoice_id, source_type, source_id").eq("id", lineId).single();
  if (!line) return { error: "Invoice line not found" };
  if (line.source_type || line.source_id) return { error: "This line is already linked to a debt" };
  const { data: invoice } = await supabase.from("mys_invoices").select("status").eq("id", line.invoice_id).single();
  if (!invoice || invoice.status !== "paid") return { error: "Only a line on a paid invoice can be marked as an advance" };

  const { error } = await supabase.from("mys_invoice_lines").update({ is_advance: isAdvance }).eq("id", lineId);
  if (error) {
    console.error("setMysInvoiceLineAdvance failed:", error.message);
    return { error: error.message };
  }
  revalidateInvoices();
  revalidatePath("/mys/debts");
}

// Combines several still-open MYS debts (a boat's own paid_by='management'
// expense, or an mys_ad_hoc_charges row - see mys-debts-manager.tsx's
// checkbox selection) into one invoice, with an independently chosen VAT%
// per line. Called directly with a typed array rather than through a
// <form action>, since the line list is dynamic - same shape as
// importMysBankStatementLines(lines) in mys-bank-statement.ts.
//
// Every line is re-verified against its real source row here, and amount
// is always recomputed from that row - the client only ever supplies
// vatPercent (a rate she's choosing), never a money figure to trust as-is.
// A source that's no longer open (already settled/invoiced since the page
// loaded) is silently skipped rather than failing the whole invoice - the
// UI's own selection was necessarily built from a slightly stale read.
export async function createMysInvoiceFromDebts({
  clientName,
  boatId,
  description,
  clientEmail,
  dueDate,
  lines,
  asProforma,
}: {
  clientName: string;
  boatId: string | null;
  // Typed by her, never guessed from the line items - see mys-invoice-
  // from-debts-form.tsx. Left blank stays blank (mys_invoices.description
  // is not-null, so "" rather than a joined string is the actual "empty").
  description: string;
  clientEmail: string | null;
  dueDate: string | null;
  lines: { sourceType: "charge" | "ad_hoc"; sourceId: string; vatPercent: number }[];
  // Issues straight to 'proforma' instead of a real invoice ('sent') - same
  // end state as issuing the invoice and then marking it proforma, just in
  // one step from the debts-selection panel. A proforma
  // invoice doesn't actually bill anything yet (see markMysInvoiceProforma's
  // own comment), so the source expenses/ad-hoc charges below are
  // deliberately left unlinked and still open - nothing to "release" later.
  asProforma?: boolean;
}) {
  const profile = await requireManagement();
  const supabase = await createClient();

  const verifiedLines: { description: string; amount: number; vatPercent: number; vatAmount: number; sourceType: "charge" | "ad_hoc"; sourceId: string }[] = [];

  for (const l of lines) {
    const vatPercent = Number(l.vatPercent) || 0;
    if (l.sourceType === "charge") {
      const { data: expense } = await supabase
        .from("expenses")
        .select("id, description, amount, paid_by, bill_to_mys, status, is_payment_plan, mys_invoice_id")
        .eq("id", l.sourceId)
        .single();
      if (
        !expense ||
        expense.paid_by !== "management" ||
        !expense.bill_to_mys ||
        expense.status !== "approved" ||
        expense.is_payment_plan ||
        expense.mys_invoice_id
      )
        continue;
      verifiedLines.push({
        description: expense.description,
        amount: expense.amount,
        vatPercent,
        vatAmount: round2(expense.amount * (vatPercent / 100)),
        sourceType: "charge",
        sourceId: expense.id,
      });
    } else {
      const { data: charge } = await supabase
        .from("mys_ad_hoc_charges")
        .select("id, description, amount, status, invoice_id")
        .eq("id", l.sourceId)
        .single();
      if (!charge || charge.status !== "unpaid" || charge.invoice_id) continue;
      verifiedLines.push({
        description: charge.description,
        amount: charge.amount,
        vatPercent,
        vatAmount: round2(charge.amount * (vatPercent / 100)),
        sourceType: "ad_hoc",
        sourceId: charge.id,
      });
    }
  }

  if (verifiedLines.length === 0) throw new Error("Nothing left to invoice - these debts may already be settled or invoiced elsewhere");

  const amount = round2(verifiedLines.reduce((s, l) => s + l.amount, 0));
  const vatAmount = round2(verifiedLines.reduce((s, l) => s + l.vatAmount, 0));

  const { data: invoice, error: invoiceError } = await supabase
    .from("mys_invoices")
    .insert({
      boat_id: boatId,
      client_name: clientName,
      client_email: clientEmail,
      description,
      amount,
      vat_amount: vatAmount,
      due_date: dueDate,
      created_by: profile.id,
      status: asProforma ? "proforma" : "sent",
    })
    .select("id")
    .single();
  if (invoiceError) throw new Error(invoiceError.message);

  const { error: linesError } = await supabase.from("mys_invoice_lines").insert(
    verifiedLines.map((l) => ({
      invoice_id: invoice.id,
      description: l.description,
      quantity: 1,
      unit_price: l.amount,
      amount: l.amount,
      vat_percent: l.vatPercent,
      vat_amount: l.vatAmount,
      source_type: l.sourceType,
      source_id: l.sourceId,
    }))
  );
  if (linesError) {
    await supabase.from("mys_invoices").delete().eq("id", invoice.id);
    throw new Error(linesError.message);
  }

  // Best-effort: the invoice itself (the primary intent) is already
  // correctly created and financially accurate regardless of whether these
  // source-linking writes all land - a failure here just means one of
  // these debts could still show as open on /mys/debts alongside its new
  // invoice, worth fixing by hand rather than losing the invoice over.
  // Skipped entirely for a proforma - it doesn't actually bill these debts
  // (see markMysInvoiceProforma's own comment), so they stay open rather
  // than getting linked only to be released again the moment someone marks
  // this invoice proforma by hand.
  if (!asProforma) {
    const linkWrites = verifiedLines.map((l) =>
      l.sourceType === "charge"
        ? supabase.from("expenses").update({ mys_invoice_id: invoice.id }).eq("id", l.sourceId)
        : supabase.from("mys_ad_hoc_charges").update({ invoice_id: invoice.id }).eq("id", l.sourceId)
    );
    const linkResults = await Promise.all(linkWrites);
    for (const r of linkResults) {
      if (r.error) console.error("createMysInvoiceFromDebts: failed to link a source row to its invoice", r.error);
    }
  }

  revalidateInvoices();
}

export async function markMysInvoiceSent(invoiceId: string) {
  await requireManagement();
  const supabase = await createClient();

  const { error } = await supabase.from("mys_invoices").update({ status: "sent" }).eq("id", invoiceId);
  if (error) throw new Error(error.message);

  revalidateInvoices();
}

// Reverts a "sent" or already-"paid" invoice back to "draft" - the mirror
// of markMysInvoiceSent, for undoing that step (or a premature "paid") by
// hand. Same payment guard as voidMysInvoice, for the same reason: a
// "paid" invoice only ever reaches that status because its payments sum
// to the full amount (see syncMysInvoicePaidStatus), so this is a no-op
// in practice unless those payments are deleted first - which is exactly
// the point, since silently reverting a status that real recorded money
// backs would make that money untraceable. A "draft" or "proforma"
// invoice is refused too - 'draft' is already a no-op, and a proforma
// already has its own dedicated revert (unmarkMysInvoiceProforma), which
// doesn't carry this payment guard because a proforma can't have payments
// recorded against it in the first place.
export async function revertMysInvoiceToDraft(invoiceId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: invoice } = await supabase.from("mys_invoices").select("status").eq("id", invoiceId).single();
  if (!invoice) return { error: "Invoice not found" };
  if (invoice.status !== "sent" && invoice.status !== "paid") {
    return { error: "Only a sent or paid invoice can be reverted to draft this way" };
  }

  const { count: paymentCount } = await supabase
    .from("mys_invoice_payments")
    .select("id", { count: "exact", head: true })
    .eq("invoice_id", invoiceId);
  if (paymentCount && paymentCount > 0) {
    return { error: "This invoice already has payments recorded against it - delete them first, then reverting to draft becomes available again" };
  }

  const { error } = await supabase.from("mys_invoices").update({ status: "draft", paid_date: null }).eq("id", invoiceId);
  if (error) throw new Error(error.message);

  revalidateInvoices();
}

// Records one payment against an invoice - not necessarily the full
// remaining balance, so an invoice not paid in full still has an accurate
// paid-so-far figure instead of only an all-or-nothing "mark paid".
// Recomputes the running total from every payment on file (never just
// assumes this one completes it) and only flips status to 'paid' once that
// sum actually covers amount + vat_amount; a partial payment leaves status
// as 'sent' with the payment recorded. Every payment - partial or the one
// that completes it - gets its own mys_income row immediately (not just a
// single lump sum once the invoice happens to reach "paid"), so a partial
// payment shows up on /mys/income right away, same as she asked.
// linkedIncomeId is set only by linkMysIncomeToDebt, which already created
// its own income row for this exact payment on the /mys/income side -
// passing it here just stamps that id onto the payment instead of creating
// a second (duplicate) income row.
export async function addMysInvoicePayment(
  invoiceId: string,
  formData: FormData,
  linkedIncomeId?: string
): Promise<{ error: string } | undefined> {
  const profile = await requireManagement();
  const supabase = await createClient();

  const amount = Number(formData.get("amount") ?? 0);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (amount <= 0) return { error: "Payment amount must be greater than zero" };
  const paidDate = emptyToUndefined(formData.get("paid_date"));
  const paymentMethod = emptyToNull(formData.get("payment_method")) as PaymentMethod | null;
  const notes = emptyToNull(formData.get("notes"));
  const incomplete = await paymentIncompleteError({ amount, date: paidDate, method: paymentMethod });
  if (incomplete) return incomplete;

  const { data: payment, error: insertError } = await supabase
    .from("mys_invoice_payments")
    .insert({ invoice_id: invoiceId, amount, paid_date: paidDate, payment_method: paymentMethod, notes, created_by: profile.id })
    .select("id, paid_date")
    .single();
  if (insertError || !payment) throw new Error(insertError?.message ?? "Failed to record payment");

  const [{ data: invoice }, { data: payments }] = await Promise.all([
    supabase
      .from("mys_invoices")
      .select("amount, vat_amount, status, description, client_name, invoice_path")
      .eq("id", invoiceId)
      .single(),
    supabase.from("mys_invoice_payments").select("amount, paid_date").eq("invoice_id", invoiceId),
  ]);
  if (invoice) {
    const totalPaid = round2((payments ?? []).reduce((s, p) => s + p.amount, 0));
    if (totalPaid >= round2(invoice.amount + invoice.vat_amount) && invoice.status !== "paid") {
      const latestPaidDate = (payments ?? []).reduce((max, p) => (p.paid_date > max ? p.paid_date : max), payment.paid_date);
      const { error: statusError } = await supabase
        .from("mys_invoices")
        .update({ status: "paid", paid_date: latestPaidDate })
        .eq("id", invoiceId);
      if (statusError) throw new Error(statusError.message);
      await fillPaidInvoiceExpensePaymentMethod(supabase, invoiceId);
    }

    if (linkedIncomeId) {
      await supabase.from("mys_invoice_payments").update({ mys_income_id: linkedIncomeId }).eq("id", payment.id);
    } else {
      const { data: income, error: incomeError } = await supabase
        .from("mys_income")
        .insert({
          description: invoice.description,
          amount,
          income_date: payment.paid_date,
          // Carried over so the row counts in /mys/income's payment-method
          // summary and filter (both skip rows with no method).
          payment_method: paymentMethod,
          client_name: invoice.client_name,
          invoice_path: invoice.invoice_path,
          invoice_issued: invoice.invoice_path != null,
          mys_invoice_id: invoiceId,
        })
        .select("id")
        .single();
      if (incomeError || !income) console.error("addMysInvoicePayment: failed to auto-record income", incomeError);
      else {
        await supabase.from("mys_invoice_payments").update({ mys_income_id: income.id }).eq("id", payment.id);
        revalidatePath("/mys/income");
      }
    }
  }

  revalidateInvoices();
}

// Voiding an invoice built from debts (createMysInvoiceFromDebts) needs a
// choice about what happens to whatever it billed:
//  - "reopen" (the default, and the only behavior this had before) frees
//    every line's source back to an open debt - otherwise that money would
//    silently vanish from the debts list forever instead of reappearing.
//  - "delete" instead removes those sources outright (a real confirmed
//    delete, not a soft unbill) - for when the charge itself was wrong and
//    she never wants it to reappear as owed. A "charge" source is a real
//    boat expense row, so it's deleted via the same deleteExpense() the
//    boat's own Expenses page uses (attachment/storage cleanup included);
//    an "ad_hoc" source has no attachments, so a plain delete suffices.
// Either way the mys_invoices row itself becomes 'void' (kept as an audit
// trail - see mys_invoice_lines' own comment). Refused outright once any
// payment has been recorded against it - proceeding then would make
// already-received money vanish from tracking instead of just undoing debts
// that were never actually paid.
// When an invoice becomes fully paid, the boat expenses it billed (expenses
// attached to it via mys_invoice_id) get the payment method of the payment that
// settled it - the boat has repaid MYS by that method. Without this such an
// expense stayed in the boat's "pending (incomplete)" list (no payment method)
// even though its invoice was paid, and never counted in the boat's balance.
// Same rule as syncMysDebtSettledStatus for debts paid directly: the latest
// recorded payment's method, and never overwriting a method already set.
async function fillPaidInvoiceExpensePaymentMethod(supabase: Awaited<ReturnType<typeof createClient>>, invoiceId: string) {
  const { data: payments } = await supabase
    .from("mys_invoice_payments")
    .select("payment_method, paid_date")
    .eq("invoice_id", invoiceId)
    .not("payment_method", "is", null);
  const latest = [...(payments ?? [])].sort((a, b) => (a.paid_date < b.paid_date ? 1 : -1))[0];
  if (!latest?.payment_method) return;
  const { error } = await supabase
    .from("expenses")
    .update({ payment_method: latest.payment_method })
    .eq("mys_invoice_id", invoiceId)
    .eq("paid_by", "management")
    .eq("is_payment_plan", false)
    .is("payment_method", null);
  if (error) console.error("fillPaidInvoiceExpensePaymentMethod: failed to fill payment method", invoiceId, error.message);
}

// Recomputes an invoice's paid/sent status from its actual recorded
// payments. addMysInvoicePayment already does the one-way "sum reached the
// total -> mark paid" check inline; this also covers the reverse -
// updateMysInvoicePayment/deleteMysInvoicePayment below can reduce or
// remove a payment that an invoice's "paid" status depended on, and that
// needs to un-pay it just as reliably as the forward direction pays it.
// Never touches a void invoice - voiding is a deliberate end state, not
// something a payment edit should silently reopen.
async function syncMysInvoicePaidStatus(supabase: Awaited<ReturnType<typeof createClient>>, invoiceId: string) {
  const { data: invoice } = await supabase.from("mys_invoices").select("amount, vat_amount, status").eq("id", invoiceId).single();
  if (!invoice || invoice.status === "void") return;

  const { data: payments } = await supabase.from("mys_invoice_payments").select("amount, paid_date").eq("invoice_id", invoiceId);
  const totalPaid = round2((payments ?? []).reduce((s, p) => s + p.amount, 0));
  const total = round2(invoice.amount + invoice.vat_amount);

  if (total > 0 && totalPaid >= total && invoice.status !== "paid") {
    const latestPaidDate = (payments ?? []).reduce((max, p) => (p.paid_date > max ? p.paid_date : max), "");
    await supabase
      .from("mys_invoices")
      .update({ status: "paid", paid_date: latestPaidDate || null })
      .eq("id", invoiceId);
    await fillPaidInvoiceExpensePaymentMethod(supabase, invoiceId);
  } else if (totalPaid < total && invoice.status === "paid") {
    await supabase.from("mys_invoices").update({ status: "sent", paid_date: null }).eq("id", invoiceId);
  }
}

// Edits a previously-recorded invoice payment (amount/date/notes) - keeps
// the invoice's own paid/sent status in sync with the correction (see
// syncMysInvoicePaidStatus above), since changing the amount can change
// whether the invoice is still fully paid, and keeps this payment's
// auto-recorded income entry (see addMysInvoicePayment) in sync too, so
// /mys/income never shows a stale copy of what the payment used to be.
export async function updateMysInvoicePayment(paymentId: string, formData: FormData): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const amount = Number(formData.get("amount") ?? 0);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (amount <= 0) return { error: "Payment amount must be greater than zero" };
  const paidDate = emptyToUndefined(formData.get("paid_date"));
  const paymentMethod = emptyToNull(formData.get("payment_method")) as PaymentMethod | null;
  const notes = emptyToNull(formData.get("notes"));
  const incomplete = await paymentIncompleteError({ amount, date: paidDate, method: paymentMethod });
  if (incomplete) return incomplete;

  const { data: updated, error } = await supabase
    .from("mys_invoice_payments")
    .update({ amount, paid_date: paidDate, payment_method: paymentMethod, notes })
    .eq("id", paymentId)
    .select("invoice_id, mys_income_id")
    .single();
  if (error) throw new Error(error.message);
  if (!updated) return { error: "Payment not found" };

  await syncMysInvoicePaidStatus(supabase, updated.invoice_id);

  if (updated.mys_income_id) {
    await supabase.from("mys_income").update({ amount, income_date: paidDate, payment_method: paymentMethod, notes }).eq("id", updated.mys_income_id);
    revalidatePath("/mys/income");
  }

  revalidateInvoices();
}

// Removes a previously-recorded (possibly mistaken/duplicate) invoice
// payment outright - re-syncs the invoice's paid/sent status afterward
// (deleting the payment that made it "paid" reopens it, which is also how
// voidMysInvoice's "already has payments" refusal gets past: delete every
// payment here first, and the invoice becomes voidable again on its own),
// and deletes this payment's auto-recorded income entry, since that income
// row only ever existed to represent this exact payment - leaving it
// behind would misrepresent income that was never actually received.
export async function deleteMysInvoicePayment(paymentId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: deleted, error } = await supabase
    .from("mys_invoice_payments")
    .delete()
    .eq("id", paymentId)
    .select("invoice_id, mys_income_id")
    .single();
  if (error) throw new Error(error.message);
  if (!deleted) return { error: "Payment not found" };

  await syncMysInvoicePaidStatus(supabase, deleted.invoice_id);

  if (deleted.mys_income_id) {
    await supabase.from("mys_income").delete().eq("id", deleted.mys_income_id);
    revalidatePath("/mys/income");
  }

  revalidateInvoices();
}

export async function voidMysInvoice(
  invoiceId: string,
  mode: "reopen" | "delete" = "reopen"
): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { count: paymentCount } = await supabase
    .from("mys_invoice_payments")
    .select("id", { count: "exact", head: true })
    .eq("invoice_id", invoiceId);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (paymentCount && paymentCount > 0) {
    return { error: "This invoice already has payments recorded against it - delete them first (from the invoice's edit view), then void becomes available again" };
  }

  const { data: lines } = await supabase
    .from("mys_invoice_lines")
    .select("source_type, source_id")
    .eq("invoice_id", invoiceId);
  const expenseIds = (lines ?? []).filter((l) => l.source_type === "charge" && l.source_id).map((l) => l.source_id as string);
  const adHocIds = (lines ?? []).filter((l) => l.source_type === "ad_hoc" && l.source_id).map((l) => l.source_id as string);

  const { error } = await supabase.from("mys_invoices").update({ status: "void" }).eq("id", invoiceId);
  if (error) throw new Error(error.message);

  if (mode === "delete") {
    if (expenseIds.length > 0) {
      const { data: expensesToDelete } = await supabase
        .from("expenses")
        .select("id, boat_id, receipt_path, photo_path")
        .in("id", expenseIds);
      for (const e of expensesToDelete ?? []) {
        await deleteExpenseRow(supabase, e.id, e.receipt_path, e.photo_path);
        await revalidateBoatExpenses(e.boat_id);
      }
    }
    if (adHocIds.length > 0) {
      const { error: deleteAdHocError } = await supabase.from("mys_ad_hoc_charges").delete().in("id", adHocIds);
      if (deleteAdHocError) console.error("voidMysInvoice: failed to delete ad-hoc charge sources", deleteAdHocError);
    }
  } else {
    await Promise.all([
      expenseIds.length > 0 ? supabase.from("expenses").update({ mys_invoice_id: null }).in("id", expenseIds) : Promise.resolve(),
      adHocIds.length > 0 ? supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).in("id", adHocIds) : Promise.resolve(),
    ]);
  }
  // Payments attached straight to the invoice (linkMysDebtsToInvoice, not via
  // a line) are never deleted with it - just released back to open debts.
  await Promise.all([
    supabase.from("expenses").update({ mys_invoice_id: null }).eq("mys_invoice_id", invoiceId),
    supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).eq("invoice_id", invoiceId),
  ]);

  revalidateInvoices();
  revalidatePath("/mys/debts");
}

// Marks a draft OR already-issued ('sent') invoice as proforma - saved for
// the record but never counted as a billable client debt. Every place that
// treats an invoice as open client debt (getOpenMysDebtsForIncomeMatch,
// /mys/debts, the /mys dashboard total) already filters status in ('draft',
// 'sent'), so a 'proforma' row is excluded from all of them automatically -
// nothing further to change there. Refused once any payment has been
// recorded against it - same reasoning as voidMysInvoice's own refusal:
// silently turning an invoice with real received money into "doesn't bill
// anything" would make that money vanish from tracking. A 'paid'/'void'
// invoice already has a settled financial outcome and is refused outright
// (a 'paid' one always has payments anyway, so the guard above already
// covers it in practice). Same as voidMysInvoice's "reopen" mode: any
// source expense/ad-hoc charge this invoice was built from (createMysInvoiceFromDebts)
// is released back to open, since a proforma invoice doesn't actually bill
// for it - it stays billable later through a real invoice instead.
export async function markMysInvoiceProforma(invoiceId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: invoice } = await supabase.from("mys_invoices").select("status").eq("id", invoiceId).single();
  if (!invoice) return { error: "Invoice not found" };
  if (invoice.status !== "draft" && invoice.status !== "sent") {
    return { error: "Only a draft or sent invoice can be marked as proforma" };
  }

  const { count: paymentCount } = await supabase
    .from("mys_invoice_payments")
    .select("id", { count: "exact", head: true })
    .eq("invoice_id", invoiceId);
  if (paymentCount && paymentCount > 0) {
    return { error: "This invoice already has payments recorded against it - delete them first, then marking it proforma becomes available again" };
  }

  const { data: lines } = await supabase.from("mys_invoice_lines").select("source_type, source_id").eq("invoice_id", invoiceId);
  const expenseIds = (lines ?? []).filter((l) => l.source_type === "charge" && l.source_id).map((l) => l.source_id as string);
  const adHocIds = (lines ?? []).filter((l) => l.source_type === "ad_hoc" && l.source_id).map((l) => l.source_id as string);

  const { error } = await supabase.from("mys_invoices").update({ status: "proforma" }).eq("id", invoiceId);
  if (error) throw new Error(error.message);

  await Promise.all([
    expenseIds.length > 0 ? supabase.from("expenses").update({ mys_invoice_id: null }).in("id", expenseIds) : Promise.resolve(),
    adHocIds.length > 0 ? supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).in("id", adHocIds) : Promise.resolve(),
    // Directly attached payments (linkMysDebtsToInvoice) are released too.
    supabase.from("expenses").update({ mys_invoice_id: null }).eq("mys_invoice_id", invoiceId),
    supabase.from("mys_ad_hoc_charges").update({ invoice_id: null }).eq("invoice_id", invoiceId),
  ]);

  revalidateInvoices();
}

// Reverts a proforma invoice back to a normal draft - doesn't try to
// re-link any source expense/ad-hoc charge markMysInvoiceProforma released
// above (it's independently open again by now and may have moved on since,
// e.g. billed into a different invoice), just makes this invoice billable
// again with whatever line items it already has.
export async function unmarkMysInvoiceProforma(invoiceId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { data: invoice } = await supabase.from("mys_invoices").select("status").eq("id", invoiceId).single();
  if (!invoice) return { error: "Invoice not found" };
  if (invoice.status !== "proforma") {
    return { error: "This invoice isn't marked as proforma" };
  }

  const { error } = await supabase.from("mys_invoices").update({ status: "draft" }).eq("id", invoiceId);
  if (error) throw new Error(error.message);

  revalidateInvoices();
}

// Actually removes the mys_invoices row (not just marking it 'void') - for
// clearing out an old draft/void invoice she never wants to see again,
// rather than it sitting in the list forever as an audit trail. Same
// payment guard as voidMysInvoice, for the same reason: deleting an
// invoice with real payments recorded against it would cascade-delete that
// payment history too (mys_invoice_payments.invoice_id is "on delete
// cascade"), making already-received money vanish from tracking. Every
// other reference is "on delete set null" (mys_invoice_lines cascades too,
// but that's just the line-item breakdown, no independent value once the
// invoice itself is gone) - deleting a still-open (draft/sent) invoice
// therefore reopens its source charges/ad-hoc rows automatically, the same
// end state voidMysInvoice's "reopen" mode produces on purpose.
export async function deleteMysInvoicePermanently(invoiceId: string): Promise<{ error: string } | undefined> {
  await requireManagement();
  const supabase = await createClient();

  const { count: paymentCount } = await supabase
    .from("mys_invoice_payments")
    .select("id", { count: "exact", head: true })
    .eq("invoice_id", invoiceId);
  // Returned, not thrown - see deleteMysExpense's comment on why.
  if (paymentCount && paymentCount > 0) {
    return { error: "This invoice already has payments recorded against it and can't be deleted" };
  }

  const { data: existing } = await supabase.from("mys_invoices").select("invoice_path").eq("id", invoiceId).single();

  const { error } = await supabase.from("mys_invoices").delete().eq("id", invoiceId);
  if (error) throw new Error(error.message);

  if (existing?.invoice_path) await supabase.storage.from("receipts").remove([existing.invoice_path]);

  revalidateInvoices();
  revalidateDebts();
}
