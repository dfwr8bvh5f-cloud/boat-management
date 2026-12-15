import { round2 } from "@/lib/money";
import type { ClassifiedExpense, ClassifyContext, IncomePart } from "./classify";
import type { FoData, Flag } from "./types";
import { findName, pct } from "./util";

// Technical services & client-project profitability.
//
//   Gross profit  = client price - supplier cost
//   Margin %      = gross profit / client price x 100
//   Markup %      = gross profit / supplier cost x 100
//
// Every client-related MYS expense (behalf payments, and client expenses
// recorded under any other category) is one row. A row only produces profit
// when the client price exceeds the supplier cost; a pure reimbursement at
// cost is pass-through client money, shown but never counted as revenue.

export type PaymentStatus = "paid" | "partial" | "unpaid" | "overpaid" | "not_linked";

export type Project = {
  id: string;
  date: string | null;
  yacht: string;
  clientName: string;
  description: string;
  kind: "project" | "technical";
  supplier: string | null;
  supplierRef: string | null;
  clientInvoice: string | null;
  cost: number;
  price: number;
  priced: boolean;
  markupRecorded: boolean;
  grossProfit: number;
  marginPct: number | null;
  markupPct: number | null;
  received: number;
  outstanding: number;
  status: PaymentStatus;
  receipts: { date: string; amount: number }[];
  isReimbursement: boolean;
  // Included in revenue / direct cost / gross profit totals.
  countsInProfit: boolean;
  flags: Flag[];
};

export function buildProjects(data: FoData, expenses: ClassifiedExpense[], parts: IncomePart[], ctx: ClassifyContext): Project[] {
  const receiptsByKey = new Map<string, { date: string; amount: number }[]>();
  const push = (key: string, date: string, amount: number) => {
    const arr = receiptsByKey.get(key);
    if (arr) arr.push({ date, amount });
    else receiptsByKey.set(key, [{ date, amount }]);
  };

  // Receipts recorded in MYS Income (direct debt links and invoice lines).
  const incomeByInvoice = new Set<string>();
  const incomeIdsSeen = new Set<string>();
  for (const p of parts) {
    incomeIdsSeen.add(p.incomeId);
    if (p.invoiceId) incomeByInvoice.add(p.invoiceId);
    if (p.cls === "client_funds" && p.projectKey) push(p.projectKey, p.cashDate, p.net);
  }
  // Legacy settlements / invoice payments that never produced an income row.
  for (const s of data.debtSettlements) {
    if (s.mys_income_id && incomeIdsSeen.has(s.mys_income_id)) continue;
    const key = s.expense_id ? `ex:${s.expense_id}` : s.ad_hoc_charge_id ? `ah:${s.ad_hoc_charge_id}` : null;
    if (key) push(key, s.paid_date, s.amount);
  }
  for (const pay of data.invoicePayments) {
    if ((pay.mys_income_id && incomeIdsSeen.has(pay.mys_income_id)) || incomeByInvoice.has(pay.invoice_id)) continue;
    const lines = ctx.linesByInvoice.get(pay.invoice_id) ?? [];
    const denom = lines.reduce((s, l) => s + l.amount + l.vat_amount, 0);
    if (denom <= 0) continue;
    for (const l of lines) {
      if (!l.source_type || !l.source_id) continue;
      push(`${l.source_type === "charge" ? "ex" : "ah"}:${l.source_id}`, pay.paid_date, round2(pay.amount * (l.amount / denom)));
    }
  }

  const invoiceNumberByKey = new Map<string, string>();
  for (const l of data.invoiceLines) {
    if (!l.source_type || !l.source_id) continue;
    const inv = ctx.invoicesById.get(l.invoice_id);
    if (inv) invoiceNumberByKey.set(`${l.source_type === "charge" ? "ex" : "ah"}:${l.source_id}`, inv.invoice_number);
  }

  const out: Project[] = [];
  for (const e of expenses) {
    if (e.kind !== "client_cost") continue;
    const r = e.row;
    const clientName = r.client_name?.trim() ?? "";
    const yacht = findName(clientName, ctx.yachtIndex) ?? (clientName || "-");
    const cost = round2(r.amount);
    let price = r.client_price ?? (r.markup_percent !== null ? round2(cost * (1 + r.markup_percent / 100)) : null);
    const priced = price !== null && price > 0;
    const markupRecorded = priced && Math.abs((price as number) - cost) > 0.005;
    if (!priced) price = cost;
    const clientPrice = round2(price as number);
    const grossProfit = round2(clientPrice - cost);
    const key = r.linked_expense_id ? `ex:${r.linked_expense_id}` : r.linked_ad_hoc_charge_id ? `ah:${r.linked_ad_hoc_charge_id}` : null;
    const receipts = (key ? (receiptsByKey.get(key) ?? []) : []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const received = round2(receipts.reduce((s, x) => s + x.amount, 0));
    const outstanding = Math.max(0, round2(clientPrice - received));
    const status: PaymentStatus = !key
      ? "not_linked"
      : received > clientPrice + 0.01
        ? "overpaid"
        : received >= clientPrice - 0.01 && clientPrice > 0
          ? "paid"
          : received > 0
            ? "partial"
            : "unpaid";

    const flags: Flag[] = [];
    const base = { ref: r.id, date: r.expense_date };
    if (!r.expense_date) flags.push({ code: "project_no_date", severity: "warning", message: `Client cost without a date is left out of the monthly figures: ${r.description}`, ...base, amount: cost });
    if (!clientName) flags.push({ code: "project_no_client", severity: "warning", message: `Client cost without a client: ${r.description}`, ...base, amount: cost });
    if (!markupRecorded && !priced) flags.push({ code: "project_no_price", severity: "info", message: `No client price or markup recorded - treated as a reimbursement at cost (no profit): ${r.description}`, ...base, amount: cost });
    if (!key) flags.push({ code: "project_not_linked", severity: "warning", message: `Not linked to a client charge, so payments cannot be matched: ${r.description}`, ...base, amount: cost });
    if (status === "overpaid") flags.push({ code: "project_overpaid", severity: "warning", message: `Client paid more than the recorded price for: ${r.description}`, ...base, amount: round2(received - clientPrice) });
    if (clientPrice < cost - 0.005) flags.push({ code: "project_negative_margin", severity: "warning", message: `Client price is below supplier cost: ${r.description}`, ...base, amount: grossProfit });

    out.push({
      id: r.id,
      date: r.expense_date,
      yacht,
      clientName,
      description: r.description,
      kind: r.category === "boat_payment" ? "project" : "technical",
      supplier: findName(r.description, ctx.supplierIndex),
      supplierRef: r.invoice_number,
      clientInvoice: key ? (invoiceNumberByKey.get(key) ?? null) : null,
      cost,
      price: clientPrice,
      priced,
      markupRecorded,
      grossProfit,
      marginPct: clientPrice > 0 ? pct(grossProfit, clientPrice) : null,
      markupPct: cost > 0 ? pct(grossProfit, cost) : null,
      received,
      outstanding,
      status,
      receipts,
      isReimbursement: !markupRecorded,
      countsInProfit: markupRecorded && cost > 0 && clientPrice > 0,
      flags,
    });
  }
  return out.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

export type YachtProfitability = {
  yacht: string;
  projects: number;
  cost: number;
  price: number;
  grossProfit: number;
  marginPct: number | null;
  received: number;
  outstanding: number;
  reimbursementOnly: number;
};

export function profitabilityByYacht(projects: Project[]): YachtProfitability[] {
  const by = new Map<string, YachtProfitability>();
  for (const p of projects) {
    const row = by.get(p.yacht) ?? { yacht: p.yacht, projects: 0, cost: 0, price: 0, grossProfit: 0, marginPct: null, received: 0, outstanding: 0, reimbursementOnly: 0 };
    row.projects += 1;
    row.received = round2(row.received + p.received);
    row.outstanding = round2(row.outstanding + p.outstanding);
    if (p.countsInProfit) {
      row.cost = round2(row.cost + p.cost);
      row.price = round2(row.price + p.price);
      row.grossProfit = round2(row.grossProfit + p.grossProfit);
    } else row.reimbursementOnly = round2(row.reimbursementOnly + p.cost);
    by.set(p.yacht, row);
  }
  return [...by.values()].map((r) => ({ ...r, marginPct: pct(r.grossProfit, r.price) })).sort((a, b) => b.grossProfit - a.grossProfit);
}
