import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCachedSignedUrls } from "@/lib/storage-cache";
import { fetchAllRows, fetchRowsForIds } from "@/lib/supabase/fetch-all";
import { getOpenMysDebtsForIncomeMatch } from "@/lib/actions/mys";
import type { MysIncome, MysIncomeAttachment } from "@/lib/types/database";
import { MysIncomeManager, type MysIncomeType } from "@/components/mys-income-manager";
import { MysBackLink } from "@/components/mys-back-link";
import { MysPaymentMethodSummary } from "@/components/mys-payment-method-summary";
import { getTranslator } from "@/lib/i18n/locale";
import { thisMonthYearBounds } from "@/lib/date-format";
import { paymentMethodBreakdown } from "@/lib/labels";

export default async function MysIncomePage() {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { t, locale } = await getTranslator();
  const supabase = await createClient();
  const [income, { data: boats }, { data: clients }, openDebts] = await Promise.all([
    fetchAllRows<MysIncome>((from, to) =>
      supabase.from("mys_income").select("*").order("income_date", { ascending: false }).range(from, to)
    ),
    supabase.from("boats").select("id, name").order("name"),
    supabase.from("mys_clients").select("id, name").order("name"),
    getOpenMysDebtsForIncomeMatch(),
  ]);

  const { thisMonth, thisYear, firstOfNextMonth } = thisMonthYearBounds();
  const incomeThisYear = income.filter((i) => i.income_date >= `${thisYear}-01-01` && i.income_date <= `${thisYear}-12-31`);
  const incomeThisMonth = incomeThisYear.filter((i) => i.income_date >= thisMonth && i.income_date < firstOfNextMonth);
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);

  // Same combined list as the debts page's client picker: boats and ad-hoc
  // mys_clients entries together, alphabetical, deduped against any boat name.
  const boatNames = new Set((boats ?? []).map((b) => b.name));
  const clientNames = [...(boats ?? []).map((b) => b.name), ...(clients ?? []).map((c) => c.name).filter((n) => !boatNames.has(n))].sort((a, b) =>
    a.localeCompare(b)
  );

  // An income row auto-recorded from a paid invoice (addMysInvoicePayment)
  // stores a snapshot of that invoice's own description - for an invoice
  // combined from several debts, that's the full joined line-item text,
  // which reads as clutter in this list. Show the linked invoice's number
  // instead for any such row - a clean, stable identifier instead of a
  // wall of text she can already see in full on the invoice itself.
  const linkedInvoiceIds = [...new Set(income.flatMap((i) => (i.mys_invoice_id ? [i.mys_invoice_id] : [])))];
  const { data: linkedInvoices } =
    linkedInvoiceIds.length > 0
      ? await supabase.from("mys_invoices").select("id, invoice_number, invoice_path").in("id", linkedInvoiceIds)
      : { data: [] as { id: string; invoice_number: string; invoice_path: string | null }[] };
  const invoiceNumberById = new Map((linkedInvoices ?? []).map((inv) => [inv.id, inv.invoice_number]));
  // addMysInvoicePayment only snapshots the invoice's file path onto the
  // income row at the moment the payment is recorded - if she uploads/
  // replaces the invoice file afterward, that snapshot stays stale. Reading
  // the linked invoice's own path live (falling back to it below) means the
  // file always shows once it exists, regardless of when it was attached.
  const linkedInvoicePathById = new Map((linkedInvoices ?? []).map((inv) => [inv.id, inv.invoice_path]));

  // Same staleness problem as mys_invoice_id above, but for a commission
  // payment's income row - addMysSupplierCommissionPayment used to snapshot
  // one invoice path onto the income row at payment time, so an invoice she
  // attached to the commission afterward (or a second one, now that a
  // commission can hold more than one - see
  // 0105_mys_commission_invoice_attachments.sql) never showed here.
  // Resolved live instead: every "issued" attachment currently on the
  // linked commission, not a frozen copy.
  const linkedCommissionIds = [...new Set(income.flatMap((i) => (i.linked_commission_id ? [i.linked_commission_id] : [])))];
  const { data: commissionInvoices } =
    linkedCommissionIds.length > 0
      ? await supabase
          .from("mys_supplier_commission_attachments")
          .select("id, commission_id, file_path")
          .in("commission_id", linkedCommissionIds)
          .eq("kind", "issued")
          .order("created_at")
      : { data: [] as { id: string; commission_id: string; file_path: string }[] };
  const issuedByCommissionId = new Map<string, { id: string; path: string }[]>();
  for (const a of commissionInvoices ?? []) {
    const arr = issuedByCommissionId.get(a.commission_id);
    const entry = { id: a.id, path: a.file_path };
    if (arr) arr.push(entry);
    else issuedByCommissionId.set(a.commission_id, [entry]);
  }

  // More than one invoice can attach to the same plain (not debt-linked)
  // income row - see 0113_mys_income_attachments.sql. Chunked (see
  // fetchRowsForIds) - the same URL-length risk confirmed live on the
  // expenses pages applies here too once enough income rows exist.
  const incomeIds = income.map((i) => i.id);
  const incomeAttachments = await fetchRowsForIds<MysIncomeAttachment>(incomeIds, (chunk) =>
    supabase.from("mys_income_attachments").select("*").in("mys_income_id", chunk).order("created_at")
  );

  const invoicePaths = [
    ...new Set([
      ...income.flatMap((i) => (i.invoice_path ? [i.invoice_path] : [])),
      ...(linkedInvoices ?? []).flatMap((inv) => (inv.invoice_path ? [inv.invoice_path] : [])),
      ...(commissionInvoices ?? []).map((a) => a.file_path),
      ...incomeAttachments.map((a) => a.file_path),
    ]),
  ];
  const signedUrlByPath = await getCachedSignedUrls("receipts", invoicePaths);

  // Informational only: the real margin on behalf payments ("boat_payment"
  // mys_expenses rows, cost = amount, billed = client_price) once the debt is
  // fully paid. Resolved from the income row's own debt link, or - for a row
  // auto-recorded from a paid invoice - from that invoice's source-linked
  // lines. A row with any behalf line lacking a client_price gets no figure
  // at all (never a guessed or partial one). Never touches `amount`.
  const { data: invoiceSourceLines } =
    linkedInvoiceIds.length > 0
      ? await supabase
          .from("mys_invoice_lines")
          .select("invoice_id, source_type, source_id")
          .in("invoice_id", linkedInvoiceIds)
      : { data: [] as { invoice_id: string; source_type: "charge" | "ad_hoc" | null; source_id: string | null }[] };
  const sourceLines = (invoiceSourceLines ?? []).filter(
    (l): l is { invoice_id: string; source_type: "charge" | "ad_hoc"; source_id: string } => Boolean(l.source_type && l.source_id)
  );
  const chargeIds = [
    ...new Set([
      ...income.flatMap((i) => (i.linked_expense_id ? [i.linked_expense_id] : [])),
      ...sourceLines.filter((l) => l.source_type === "charge").map((l) => l.source_id as string),
    ]),
  ];
  const adHocIds = [
    ...new Set([
      ...income.flatMap((i) => (i.linked_ad_hoc_charge_id ? [i.linked_ad_hoc_charge_id] : [])),
      ...sourceLines.filter((l) => l.source_type === "ad_hoc").map((l) => l.source_id as string),
    ]),
  ];
  type BehalfRow = { amount: number; client_price: number | null; linked_expense_id: string | null; linked_ad_hoc_charge_id: string | null };
  const [behalfByCharge, behalfByAdHoc, settledCharges, paidAdHoc] = await Promise.all([
    fetchRowsForIds<BehalfRow>(chargeIds, (chunk) =>
      supabase.from("mys_expenses").select("amount, client_price, linked_expense_id, linked_ad_hoc_charge_id").eq("category", "boat_payment").in("linked_expense_id", chunk)
    ),
    fetchRowsForIds<BehalfRow>(adHocIds, (chunk) =>
      supabase.from("mys_expenses").select("amount, client_price, linked_expense_id, linked_ad_hoc_charge_id").eq("category", "boat_payment").in("linked_ad_hoc_charge_id", chunk)
    ),
    fetchRowsForIds<{ id: string; mys_charge_settled_at: string | null; mys_management_fee_template_id: string | null }>(chargeIds, (chunk) =>
      supabase.from("expenses").select("id, mys_charge_settled_at, mys_management_fee_template_id").in("id", chunk)
    ),
    fetchRowsForIds<{ id: string; status: string }>(adHocIds, (chunk) =>
      supabase.from("mys_ad_hoc_charges").select("id, status").in("id", chunk)
    ),
  ]);
  const behalfOf = (kind: "charge" | "ad_hoc", id: string) =>
    (kind === "charge" ? behalfByCharge : behalfByAdHoc).filter((r) =>
      kind === "charge" ? r.linked_expense_id === id : r.linked_ad_hoc_charge_id === id
    );
  const settledCharge = new Set(settledCharges.filter((c) => c.mys_charge_settled_at).map((c) => c.id));
  const paidAdHocSet = new Set(paidAdHoc.filter((c) => c.status === "paid").map((c) => c.id));
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const behalfMarginFor = (i: MysIncome): { cost: number; billed: number; margin: number } | null => {
    const debts: { kind: "charge" | "ad_hoc"; id: string; paid: boolean }[] = [];
    if (i.linked_expense_id) debts.push({ kind: "charge", id: i.linked_expense_id, paid: settledCharge.has(i.linked_expense_id) });
    if (i.linked_ad_hoc_charge_id) debts.push({ kind: "ad_hoc", id: i.linked_ad_hoc_charge_id, paid: paidAdHocSet.has(i.linked_ad_hoc_charge_id) });
    if (i.mys_invoice_id) {
      // An income row exists for an invoice only once it is fully paid.
      for (const l of sourceLines.filter((x) => x.invoice_id === i.mys_invoice_id)) {
        debts.push({ kind: l.source_type, id: l.source_id as string, paid: true });
      }
    }
    let cost = 0;
    let billed = 0;
    let found = false;
    for (const d of debts) {
      const rows = behalfOf(d.kind, d.id);
      if (rows.length === 0) continue;
      if (!d.paid || rows.some((r) => r.client_price == null)) return null;
      found = true;
      for (const r of rows) {
        cost += r.amount;
        billed += r.client_price as number;
      }
    }
    return found ? { cost: round2(cost), billed: round2(billed), margin: round2(billed - cost) } : null;
  };

  // Income type for the list's type filter - deterministic, from the row's
  // own links only; a row that matches none of these is simply left
  // untyped (never guessed). A row can carry more than one type (an invoice
  // combining a management fee and a sale).
  const managementCharge = new Set(settledCharges.filter((c) => c.mys_management_fee_template_id).map((c) => c.id));
  const incomeTypesFor = (i: MysIncome): MysIncomeType[] => {
    const types = new Set<MysIncomeType>();
    if (i.linked_commission_id) types.add("commission");
    const debts: { kind: "charge" | "ad_hoc"; id: string }[] = [];
    if (i.linked_expense_id) debts.push({ kind: "charge", id: i.linked_expense_id });
    if (i.linked_ad_hoc_charge_id) debts.push({ kind: "ad_hoc", id: i.linked_ad_hoc_charge_id });
    if (i.mys_invoice_id) {
      const lines = (invoiceSourceLines ?? []).filter((l) => l.invoice_id === i.mys_invoice_id);
      if (lines.some((l) => !l.source_type || !l.source_id)) types.add("sales");
      for (const l of sourceLines.filter((x) => x.invoice_id === i.mys_invoice_id)) debts.push({ kind: l.source_type, id: l.source_id });
    }
    for (const d of debts) {
      if (behalfOf(d.kind, d.id).length > 0) types.add("behalf");
      else if (d.kind === "charge" && managementCharge.has(d.id)) types.add("management");
    }
    return [...types];
  };

  const withUrls = income.map((i) => {
    const linkedPath = i.mys_invoice_id ? (linkedInvoicePathById.get(i.mys_invoice_id) ?? null) : null;
    const ownPath = i.invoice_path ?? linkedPath;
    const issuedInvoices = (i.linked_commission_id ? (issuedByCommissionId.get(i.linked_commission_id) ?? []) : [])
      .map((a) => ({ id: a.id, url: signedUrlByPath.get(a.path) ?? null }))
      .filter((a): a is { id: string; url: string } => a.url !== null);
    const attachments = incomeAttachments
      .filter((a) => a.mys_income_id === i.id && signedUrlByPath.has(a.file_path))
      .map((a) => ({ id: a.id, path: a.file_path, url: signedUrlByPath.get(a.file_path)! }));
    return {
      ...i,
      invoiceUrl: (ownPath && signedUrlByPath.get(ownPath)) ?? null,
      issuedInvoices,
      attachments,
      behalfMargin: behalfMarginFor(i),
      incomeTypes: incomeTypesFor(i),
      displayDescription: (i.mys_invoice_id && invoiceNumberById.get(i.mys_invoice_id)) || i.description,
    };
  });

  return (
    <div className="flex flex-col gap-3">
      <MysBackLink locale={locale} />
      <MysPaymentMethodSummary
        monthLabel={t("mys_income_month")}
        monthTotal={sum(incomeThisMonth)}
        monthBreakdown={paymentMethodBreakdown(incomeThisMonth)}
        yearLabel={t("mys_income_year")}
        yearTotal={sum(incomeThisYear)}
        yearBreakdown={paymentMethodBreakdown(incomeThisYear)}
        tone="positive"
        locale={locale}
      />
      <MysIncomeManager income={withUrls} clientNames={clientNames} openDebts={openDebts} locale={locale} />
    </div>
  );
}
