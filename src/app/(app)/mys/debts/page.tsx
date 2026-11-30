import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCachedSignedUrls } from "@/lib/storage-cache";
import { MysDebtsManager } from "@/components/mys-debts-manager";
import { MysBackLink } from "@/components/mys-back-link";
import { getTranslator } from "@/lib/i18n/locale";
import { round2 } from "@/lib/money";
import { fetchRowsForIds } from "@/lib/supabase/fetch-all";
import { invoicesWithDirectDebts } from "@/lib/mys-invoice-debt-link";
import { adHocRemaining, chargeRemaining, commissionRemaining, excludeSupplierReceipts, invoiceRemaining, isExcludedLegacySamaraCharge } from "@/lib/mys-debts";
import type { MysInvoiceLine, MysInvoicePayment, MysDebtSettlement, MysCommissionPayment } from "@/lib/types/database";

export default async function MysDebtsPage({ searchParams }: { searchParams: Promise<{ add?: string }> }) {
  const { add } = await searchParams;
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { t, locale } = await getTranslator();
  const supabase = await createClient();

  const [
    { data: boats },
    { data: charges },
    { data: adHocCharges },
    { data: invoices },
    { data: clients },
    { data: commissions },
    { data: unlinkedIncomeAll },
    { data: technicians },
    { data: advanceLines, error: advanceLinesError },
  ] = await Promise.all([
    supabase.from("boats").select("id, name, boat_type").order("name"),
    supabase
      .from("expenses")
      .select("id, boat_id, description, amount, expense_date, category, receipt_path, photo_path, mys_charge_settled_at")
      .eq("paid_by", "management")
      // Only rows explicitly marked as a real client debt - most
      // paid_by='management' rows are just a routine cost MYS happened to
      // cover, never meant to be billed back (see Expense.bill_to_mys /
      // 0099_expense_bill_to_mys.sql).
      .eq("bill_to_mys", true)
      .eq("is_payment_plan", false)
      .eq("status", "approved")
      // Fetched here regardless of settled status (a partially-paid row still
      // needs to show up with its remaining balance) - fully-settled ones are
      // filtered out below, once remainingAmount is known, instead of at the
      // SQL level. SAMARA's rows are excluded separately below regardless of
      // settled status. Already combined into an invoice
      // (createMysInvoiceFromDebts) - that invoice is what represents this
      // money owed now, not this row too.
      .is("mys_invoice_id", null)
      .order("expense_date", { ascending: false }),
    supabase
      .from("mys_ad_hoc_charges")
      .select("*")
      .is("invoice_id", null)
      .order("charge_date", { ascending: false }),
    supabase
      .from("mys_invoices")
      .select(
        "id, boat_id, invoice_number, client_name, client_email, client_company_details, description, status, amount, vat_amount, issued_date, due_date"
      )
      // Stays an open debt through the whole not-yet-fully-paid lifecycle -
      // a 'draft' invoice hasn't lost the money it's for just because it
      // hasn't been sent yet, and a 'sent' one drops off the list below
      // only once addMysInvoicePayment actually flips it to 'paid'.
      .in("status", ["draft", "sent"])
      .order("issued_date", { ascending: false }),
    supabase.from("mys_clients").select("id, name, email").order("name"),
    supabase
      .from("mys_supplier_commissions")
      .select(
        "id, supplier_name, invoice_date, invoice_amount, commission_percent, commission_amount, vat_percent, total_amount, notes, commission_invoice_path, status"
      )
      // A partial payment (addMysSupplierCommissionPayment) keeps this at
      // 'unpaid' with a shrunk remaining balance below - only once fully
      // paid does status flip to 'paid', at which point it drops off this
      // list entirely (per her call), same as a fully-paid invoice already
      // does below.
      .eq("status", "unpaid")
      .order("invoice_date", { ascending: false }),
    // An income row with a client but no link to any specific debt
    // (linkMysIncomeToDebt wasn't used) already counts as a credit for that
    // client on the printed Statement of Account (matched by client_name),
    // but this page's per-client totals never reflected it - a client tile
    // showed the full gross amount owed even after she'd actually received
    // money against it, confirmed live via screenshot (HAVEN's tile matched
    // its Statement's "Total Expenses" exactly, ignoring €4,820 already
    // received). Netted into each client's tile total below rather than
    // shown as its own row (per her explicit call on an earlier version of
    // this) - a per-charge allocation isn't knowable, but the aggregate
    // per-client total is. Doesn't depend on any of the queries above, so
    // it's batched into this same round-trip instead of its own sequential
    // await afterwards.
    supabase
      .from("mys_income")
      .select("id, client_name, amount, income_date, description")
      .is("mys_invoice_id", null)
      .is("linked_expense_id", null)
      .is("linked_ad_hoc_charge_id", null)
      .is("linked_commission_id", null)
      .not("client_name", "is", null),
    supabase.from("technicians").select("name"),
    // Manually-typed lines on PAID invoices marked as an advance (see
    // 0130_mys_invoice_line_is_advance.sql) - money already received for a
    // cost not yet recorded as a debt, so it counts as client credit until
    // linked to one (a linked line has a source_id and drops out here).
    supabase
      .from("mys_invoice_lines")
      .select("amount, vat_amount, invoice_id, invoice:mys_invoices!inner(client_name, status)")
      .eq("is_advance", true)
      .is("source_id", null)
      .eq("invoice.status", "paid"),
  ]);
  // Before migration 0130 is applied the column doesn't exist and this query
  // errors - treated as "no advances" rather than breaking the whole page.
  if (advanceLinesError) console.error("advance lines query failed (migration 0130 applied?):", advanceLinesError.message);
  const clientEmailByName = Object.fromEntries((clients ?? []).flatMap((c) => (c.email ? [[c.name, c.email]] : [])));

  // Money received from a supplier as commission isn't a client credit.
  const unlinkedIncome = excludeSupplierReceipts(unlinkedIncomeAll ?? [], (technicians ?? []).map((t) => t.name));
  const creditsByClient: Record<string, number> = {};
  for (const i of unlinkedIncome ?? []) {
    if (!i.client_name) continue;
    creditsByClient[i.client_name] = round2((creditsByClient[i.client_name] ?? 0) + i.amount);
  }

  // An invoice with supplier payments attached directly (see
  // linkMysDebtsToInvoice) is already accounted for by them - the rest of its
  // amount is MYS's markup, not client credit - so its advance lines don't
  // count here.
  const advanceInvoiceIds = [...new Set((advanceLines ?? []).map((l) => l.invoice_id))];
  const [attachedExpenseRows, attachedAdHocRows, advanceInvoiceLines] =
    advanceInvoiceIds.length > 0
      ? await Promise.all([
          fetchRowsForIds<{ id: string; mys_invoice_id: string | null }>(advanceInvoiceIds, (chunk) =>
            supabase.from("expenses").select("id, mys_invoice_id").in("mys_invoice_id", chunk)
          ),
          fetchRowsForIds<{ id: string; invoice_id: string | null }>(advanceInvoiceIds, (chunk) =>
            supabase.from("mys_ad_hoc_charges").select("id, invoice_id").in("invoice_id", chunk)
          ),
          fetchRowsForIds<{ invoice_id: string; source_id: string | null }>(advanceInvoiceIds, (chunk) =>
            supabase.from("mys_invoice_lines").select("invoice_id, source_id").in("invoice_id", chunk)
          ),
        ])
      : [[], [], []];
  const coveredInvoiceIds = invoicesWithDirectDebts(
    [
      ...attachedExpenseRows.flatMap((r) => (r.mys_invoice_id ? [{ invoiceId: r.mys_invoice_id, debtId: r.id }] : [])),
      ...attachedAdHocRows.flatMap((r) => (r.invoice_id ? [{ invoiceId: r.invoice_id, debtId: r.id }] : [])),
    ],
    new Set(advanceInvoiceLines.flatMap((l) => (l.source_id ? [l.source_id] : [])))
  );

  for (const l of advanceLines ?? []) {
    if (coveredInvoiceIds.has(l.invoice_id)) continue;
    const inv = Array.isArray(l.invoice) ? l.invoice[0] : l.invoice;
    if (!inv?.client_name) continue;
    creditsByClient[inv.client_name] = round2((creditsByClient[inv.client_name] ?? 0) + l.amount + (l.vat_amount ?? 0));
  }

  const boatNameById = new Map((boats ?? []).map((b) => [b.id, b.name]));

  // Partial-payment history for the "charge"/"ad_hoc" debt kinds (see
  // addMysDebtSettlement, src/lib/actions/mys.ts) - each row's own amount
  // stays its original full cost; what actually still shows as owed on
  // /mys/debts is that minus whatever's already been paid against it.
  const chargeIds = (charges ?? []).map((c) => c.id);
  const adHocIds = (adHocCharges ?? []).map((c) => c.id);
  // Chunked (see fetchRowsForIds): chargeIds includes every legacy charge
  // too, and a long .in() list silently fails past a proxy's URL limit.
  const [chargeSettlements, adHocSettlements] = await Promise.all([
    fetchRowsForIds<MysDebtSettlement>(chargeIds, (chunk) =>
      supabase.from("mys_debt_settlements").select("*").in("expense_id", chunk).order("paid_date")
    ),
    fetchRowsForIds<MysDebtSettlement>(adHocIds, (chunk) =>
      supabase.from("mys_debt_settlements").select("*").in("ad_hoc_charge_id", chunk).order("paid_date")
    ),
  ]);
  const settlementsByExpenseId = new Map<string, MysDebtSettlement[]>();
  for (const s of chargeSettlements ?? []) {
    const arr = settlementsByExpenseId.get(s.expense_id!);
    if (arr) arr.push(s);
    else settlementsByExpenseId.set(s.expense_id!, [s]);
  }
  const settlementsByAdHocId = new Map<string, MysDebtSettlement[]>();
  for (const s of adHocSettlements ?? []) {
    const arr = settlementsByAdHocId.get(s.ad_hoc_charge_id!);
    if (arr) arr.push(s);
    else settlementsByAdHocId.set(s.ad_hoc_charge_id!, [s]);
  }

  // SAMARA's legacy pre-cutoff charges aren't real debts - the rule (and
  // its cutoff date) lives in src/lib/mys-debts.ts, shared with the
  // dashboard KPI so both always agree.
  const samaraBoatId = (boats ?? []).find((b) => b.name === "SAMARA")?.id;
  const chargesExcludingSamara = (charges ?? []).filter((c) => !isExcludedLegacySamaraCharge(c, samaraBoatId));

  // A row settled before the mys_debt_settlements history table existed
  // (see 0093_mys_debt_settlements.sql) only ever recorded that fact via
  // mys_charge_settled_at/status='paid' directly - it has no settlement rows
  // to sum. Treat that legacy shape as fully paid too (not $0 paid so far),
  // or every such old, already-closed charge would wrongly compute as a
  // brand-new full-amount debt below.
  //
  // A fully-settled row drops off this list entirely (per her call) - what
  // was paid already shows on /mys/income instead (each settlement
  // auto-records its own income row, see createLinkedIncomeForSettlement),
  // and what's still unpaid keeps showing here with its remaining balance,
  // same as a partially-paid invoice already does below.
  const chargesWithBoat = chargesExcludingSamara
    .map((c) => {
      const settlements = settlementsByExpenseId.get(c.id) ?? [];
      const remainingAmount = chargeRemaining(c, settlements);
      const paidSoFar = round2(c.amount - remainingAmount);
      // boat_id can be null here even though this column is normally always
      // set when an expense is created - it happens only via the boats
      // table's own on-delete-set-null (0001_init.sql): the boat this
      // expense belonged to was deleted while the expense itself, still
      // billable to MYS and still unpaid, survived. Left silently blank
      // before, this tile/row was literally unlabeled and unfindable -
      // confirmed live via screenshot. Labeled instead of hidden, so she
      // can actually locate and resolve it.
      const boatName = c.boat_id ? (boatNameById.get(c.boat_id) ?? t("mys_deleted_boat_label")) : t("mys_deleted_boat_label");
      return { ...c, boatName, remainingAmount, paidSoFar, settlements };
    })
    .filter((c) => c.remainingAmount > 0);
  // The invoice(s) she issued the client for each ad-hoc charge - same
  // one-to-many attachment pattern as supplier commissions below.
  const { data: adHocAttachments } =
    adHocIds.length > 0
      ? await supabase.from("mys_ad_hoc_charge_attachments").select("id, ad_hoc_charge_id, file_path").in("ad_hoc_charge_id", adHocIds)
      : { data: [] as { id: string; ad_hoc_charge_id: string; file_path: string }[] };
  const adHocSignedUrlByPath = await getCachedSignedUrls("receipts", (adHocAttachments ?? []).map((a) => a.file_path));
  const attachmentsByAdHocChargeId = new Map<string, { id: string; url: string; path: string }[]>();
  for (const a of adHocAttachments ?? []) {
    const url = adHocSignedUrlByPath.get(a.file_path);
    if (!url) continue;
    const entry = { id: a.id, url, path: a.file_path };
    const arr = attachmentsByAdHocChargeId.get(a.ad_hoc_charge_id);
    if (arr) arr.push(entry);
    else attachmentsByAdHocChargeId.set(a.ad_hoc_charge_id, [entry]);
  }

  const adHocChargesWithBalance = (adHocCharges ?? [])
    .map((c) => {
      const settlements = settlementsByAdHocId.get(c.id) ?? [];
      const remainingAmount = adHocRemaining(c, settlements);
      return {
        ...c,
        remainingAmount,
        paidSoFar: round2(c.amount - remainingAmount),
        settlements,
        attachments: attachmentsByAdHocChargeId.get(c.id) ?? [],
      };
    })
    .filter((c) => c.remainingAmount > 0);

  const invoiceIds = (invoices ?? []).map((i) => i.id);
  // Edit/mark-paid/void of an invoice-kind debt row (MysDebtsManager) needs
  // each invoice's own lines (for the invoice-style line editor) and full
  // payment records (for the payment-history read-out and the running
  // paid-so-far sum below) - the same two queries the Invoices page runs.
  let invoiceLines: MysInvoiceLine[] = [];
  let invoicePayments: MysInvoicePayment[] = [];
  if (invoiceIds.length > 0) {
    const [{ data: linesData }, { data: paymentsData }] = await Promise.all([
      supabase
        .from("mys_invoice_lines")
        .select("*")
        .in("invoice_id", invoiceIds)
        .order("sort_order", { ascending: true, nullsFirst: false })
        .order("created_at"),
      supabase.from("mys_invoice_payments").select("*").in("invoice_id", invoiceIds).order("paid_date"),
    ]);
    invoiceLines = linesData ?? [];
    invoicePayments = paymentsData ?? [];
  }
  const linesByInvoiceId = new Map<string, MysInvoiceLine[]>();
  for (const l of invoiceLines) {
    const arr = linesByInvoiceId.get(l.invoice_id);
    if (arr) arr.push(l);
    else linesByInvoiceId.set(l.invoice_id, [l]);
  }
  const paymentsByInvoiceId = new Map<string, MysInvoicePayment[]>();
  for (const p of invoicePayments) {
    const arr = paymentsByInvoiceId.get(p.invoice_id);
    if (arr) arr.push(p);
    else paymentsByInvoiceId.set(p.invoice_id, [p]);
  }
  const paidByInvoiceId = new Map<string, number>();
  for (const p of invoicePayments) paidByInvoiceId.set(p.invoice_id, round2((paidByInvoiceId.get(p.invoice_id) ?? 0) + p.amount));

  // The debt this invoice still represents is what's actually left unpaid,
  // not its original total - a partial payment (addMysInvoicePayment)
  // shrinks what shows here without needing its own status transition.
  // round2 both sides before subtracting (matching syncMysInvoicePaidStatus's
  // own comparison) - without it, a fully-paid invoice can show a phantom
  // near-zero remaining balance from float drift and never drop off this list.
  const invoicesWithBoat = (invoices ?? [])
    .map((i) => ({
      ...i,
      boatName: i.boat_id ? (boatNameById.get(i.boat_id) ?? "") : null,
      remainingAmount: invoiceRemaining(i, paidByInvoiceId.get(i.id) ?? 0),
      lines: linesByInvoiceId.get(i.id) ?? [],
      payments: paymentsByInvoiceId.get(i.id) ?? [],
    }))
    .filter((i) => i.remainingAmount > 0);
  // Fleet boats and ad-hoc mys_clients entries share one alphabetical
  // picker list, deduped against any boat name so the same word never
  // appears twice in the dropdown.
  const boatNames = new Set((boats ?? []).map((b) => b.name));
  const clientNames = [...(boats ?? []).map((b) => b.name), ...(clients ?? []).map((c) => c.name).filter((n) => !boatNames.has(n))].sort((a, b) =>
    a.localeCompare(b)
  );

  const commissionIds = (commissions ?? []).map((c) => c.id);
  const { data: commissionAttachments } =
    commissionIds.length > 0
      ? await supabase
          .from("mys_supplier_commission_attachments")
          .select("id, commission_id, file_path, kind")
          .in("commission_id", commissionIds)
      : { data: [] as { id: string; commission_id: string; file_path: string; kind: "supplier" | "issued" }[] };
  const commissionSignedUrlByPath = await getCachedSignedUrls("receipts", (commissionAttachments ?? []).map((a) => a.file_path));
  // Split by kind the same way /mys/commissions does (see its own page.tsx)
  // - the supplier's own invoice(s) vs. the one(s) she issues to them.
  const attachmentsByCommissionId = new Map<string, { id: string; url: string }[]>();
  const issuedInvoicesByCommissionId = new Map<string, { id: string; url: string }[]>();
  for (const a of commissionAttachments ?? []) {
    const url = commissionSignedUrlByPath.get(a.file_path);
    if (!url) continue;
    const map = a.kind === "issued" ? issuedInvoicesByCommissionId : attachmentsByCommissionId;
    const arr = map.get(a.commission_id);
    if (arr) arr.push({ id: a.id, url });
    else map.set(a.commission_id, [{ id: a.id, url }]);
  }
  // Partial-payment history for commissions (see
  // addMysSupplierCommissionPayment, src/lib/actions/mys-commissions.ts) -
  // same shape/role as the charge/ad_hoc settlements above: each row's own
  // total_amount stays fixed, what actually still shows as owed here is
  // that minus whatever's already been paid against it.
  const { data: commissionPayments } =
    commissionIds.length > 0
      ? await supabase.from("mys_commission_payments").select("*").in("commission_id", commissionIds).order("paid_date")
      : { data: [] as MysCommissionPayment[] };
  const paymentsByCommissionId = new Map<string, MysCommissionPayment[]>();
  for (const p of commissionPayments ?? []) {
    const arr = paymentsByCommissionId.get(p.commission_id);
    if (arr) arr.push(p);
    else paymentsByCommissionId.set(p.commission_id, [p]);
  }

  const commissionsWithAttachments = (commissions ?? []).map((c) => {
    const payments = paymentsByCommissionId.get(c.id) ?? [];
    const remainingAmount = commissionRemaining(c, payments);
    return {
      ...c,
      attachments: attachmentsByCommissionId.get(c.id) ?? [],
      issuedInvoices: issuedInvoicesByCommissionId.get(c.id) ?? [],
      payments,
      paidSoFar: round2(c.total_amount - remainingAmount),
      remainingAmount,
    };
  });

  return (
    <div className="flex flex-col gap-3">
      <MysBackLink locale={locale} />
      <MysDebtsManager
        openAddCharge={add === "1"}
        boats={boats ?? []}
        charges={chargesWithBoat}
        adHocCharges={adHocChargesWithBalance}
        commissions={commissionsWithAttachments}
        invoices={invoicesWithBoat}
        creditsByClient={creditsByClient}
        unlinkedIncomeRows={(unlinkedIncome ?? []).flatMap((i) =>
          i.client_name ? [{ id: i.id, client_name: i.client_name, amount: i.amount, income_date: i.income_date, description: i.description }] : []
        )}
        clientNames={clientNames}
        clientEmailByName={clientEmailByName}
        locale={locale}
      />
    </div>
  );
}
