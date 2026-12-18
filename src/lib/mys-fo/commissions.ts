import { round2 } from "@/lib/money";
import type { IncomePart } from "./classify";
import type { FoCommissionPayment, FoCommissionRow, Flag } from "./types";
import { pct, ym } from "./util";

// Supplier commission maths - always recomputed from the commission rows and
// their payments, never from stored summaries.

export type CommissionLine = {
  id: string;
  supplier: string;
  invoiceDate: string | null;
  invoiceAmount: number;
  percent: number;
  net: number;
  vat: number;
  gross: number;
  status: FoCommissionRow["status"];
  collectedGross: number;
  collectedNet: number;
  outstandingGross: number;
  outstandingNet: number;
  firstCollectionDate: string | null;
  // Month the commission was earned (invoice date); falls back to the
  // collection date when the invoice date is missing.
  earnedMonth: string | null;
  collections: { date: string; netAmount: number }[];
  // Matching MYS Income rows (cash received).
  incomeIds: string[];
  notes: string | null;
  // Recorded only in MYS Income - no Supplier Commissions record behind it.
  incomeOnly: boolean;
  flags: Flag[];
};

export type CommissionTotals = {
  records: number;
  collectedRecords: number;
  outstandingRecords: number;
  earnedNet: number;
  earnedVat: number;
  earnedGross: number;
  collectedNet: number;
  collectedGross: number;
  outstandingNet: number;
  outstandingVat: number;
  outstandingGross: number;
  collectionRatePct: number | null;
  weightedPercent: number | null;
  simpleAveragePercent: number | null;
};

export type CommissionSet = {
  lines: CommissionLine[];
  totals: CommissionTotals;
  flags: Flag[];
};

const TOL = 0.015;

export function buildCommissions(
  commissions: FoCommissionRow[],
  payments: FoCommissionPayment[],
  incomeParts: IncomePart[]
): CommissionSet {
  const paymentsBy = new Map<string, FoCommissionPayment[]>();
  for (const p of payments) {
    const arr = paymentsBy.get(p.commission_id);
    if (arr) arr.push(p);
    else paymentsBy.set(p.commission_id, [p]);
  }
  const incomeByCommission = new Map<string, IncomePart[]>();
  for (const part of incomeParts) {
    if (!part.commissionId) continue;
    const arr = incomeByCommission.get(part.commissionId);
    if (arr) arr.push(part);
    else incomeByCommission.set(part.commissionId, [part]);
  }

  const flags: Flag[] = [];
  const lines: CommissionLine[] = commissions.map((c) => {
    const f: Flag[] = [];
    const pays = (paymentsBy.get(c.id) ?? []).slice().sort((a, b) => a.paid_date.localeCompare(b.paid_date));
    const ratioNet = c.total_amount > 0 ? c.commission_amount / c.total_amount : 1;
    let collections: { date: string; gross: number }[] = pays.map((p) => ({ date: p.paid_date, gross: p.amount }));
    // A commission marked paid before payment history existed has no payment
    // rows - the whole total counts as collected on its paid date.
    if (collections.length === 0 && c.status === "paid") {
      if (c.paid_date) collections = [{ date: c.paid_date, gross: c.total_amount }];
      else f.push({ code: "commission_paid_no_date", severity: "warning", message: `${c.supplier_name}: marked collected but no collection date`, ref: c.id });
    }
    const collectedGross = c.status === "draft" ? 0 : round2(Math.min(collections.reduce((s, x) => s + x.gross, 0), c.total_amount));
    const collectedNet = round2(collectedGross * ratioNet);
    const earnsRevenue = c.status !== "draft";
    const outstandingGross = earnsRevenue ? Math.max(0, round2(c.total_amount - collectedGross)) : 0;
    const outstandingNet = round2(outstandingGross * ratioNet);
    const firstCollection = collections[0]?.date ?? null;

    if (c.status === "draft") f.push({ code: "commission_draft", severity: "info", message: `${c.supplier_name}: draft commission - not counted as earned`, ref: c.id });
    if (!c.invoice_date) f.push({ code: "commission_missing_invoice_date", severity: "warning", message: `${c.supplier_name}: invoice date missing - earned month taken from the collection date`, ref: c.id });
    if (c.vat_percent === null && c.vat_amount === 0) f.push({ code: "commission_missing_vat", severity: "warning", message: `${c.supplier_name}: VAT information missing`, ref: c.id });
    const expected = round2(c.invoice_amount * (c.commission_percent / 100));
    if (Math.abs(expected - c.commission_amount) > 0.02) {
      f.push({ code: "commission_amount_mismatch", severity: "warning", message: `${c.supplier_name}: commission ${c.commission_amount} differs from ${c.commission_percent}% of ${c.invoice_amount} (${expected})`, ref: c.id });
    }
    if (Math.abs(round2(c.commission_amount + c.vat_amount) - c.total_amount) > 0.02) {
      f.push({ code: "commission_total_mismatch", severity: "warning", message: `${c.supplier_name}: commission + VAT does not equal the stored total`, ref: c.id });
    }
    const matched = incomeByCommission.get(c.id) ?? [];
    if (collectedGross > 0 && matched.length === 0) {
      f.push({ code: "commission_collected_no_income", severity: "warning", message: `${c.supplier_name}: collected commission has no matching MYS Income record`, ref: c.id, amount: collectedGross });
    }
    if (matched.length > 0 && collectedGross > 0) {
      const incomeTotal = round2(matched.reduce((s, p) => s + p.gross, 0));
      if (Math.abs(incomeTotal - collectedGross) > 0.02) {
        f.push({ code: "commission_income_mismatch", severity: "warning", message: `${c.supplier_name}: MYS Income shows ${incomeTotal} but ${collectedGross} is recorded as collected`, ref: c.id, amount: round2(incomeTotal - collectedGross) });
      }
    }
    const earnedDate = c.invoice_date ?? firstCollection;
    return {
      id: c.id,
      supplier: c.supplier_name,
      invoiceDate: c.invoice_date,
      invoiceAmount: c.invoice_amount,
      percent: c.commission_percent,
      net: earnsRevenue ? c.commission_amount : 0,
      vat: earnsRevenue ? c.vat_amount : 0,
      gross: earnsRevenue ? c.total_amount : 0,
      status: c.status,
      collectedGross,
      collectedNet,
      outstandingGross,
      outstandingNet,
      firstCollectionDate: firstCollection,
      earnedMonth: earnsRevenue && earnedDate ? ym(earnedDate) : null,
      collections: collections.map((x) => ({ date: x.date, netAmount: round2(x.gross * ratioNet) })),
      incomeIds: matched.map((p) => p.incomeId),
      notes: c.notes,
      incomeOnly: false,
      flags: f,
    };
  });

  // Commission money recorded only in MYS Income.
  for (const part of incomeParts) {
    if (!part.incomeOnlyCommission) continue;
    lines.push({
      id: `income:${part.id}`,
      supplier: part.clientName ?? part.description,
      invoiceDate: part.cashDate,
      invoiceAmount: 0,
      percent: 0,
      net: part.net,
      vat: 0,
      gross: part.gross,
      status: "paid",
      collectedGross: part.gross,
      collectedNet: part.net,
      outstandingGross: 0,
      outstandingNet: 0,
      firstCollectionDate: part.cashDate,
      earnedMonth: ym(part.cashDate),
      collections: [{ date: part.cashDate, netAmount: part.net }],
      incomeIds: [part.incomeId],
      notes: part.description,
      incomeOnly: true,
      flags: [
        {
          code: "commission_income_only",
          severity: "warning",
          message: `${part.description}: commission recorded in MYS Income but missing from Supplier Commissions - counted once here; VAT status unknown, review`,
          ref: part.incomeId,
          amount: part.gross,
          date: part.cashDate,
        },
      ],
    });
  }

  for (const l of lines) flags.push(...l.flags);

  const dbLines = lines.filter((l) => !l.incomeOnly);
  const earnedLines = dbLines.filter((l) => l.status !== "draft");
  const sumOf = (xs: CommissionLine[], k: keyof CommissionLine) => round2(xs.reduce((s, l) => s + (l[k] as number), 0));
  const collectedLines = earnedLines.filter((l) => l.collectedGross > 0);
  const outstandingLines = earnedLines.filter((l) => l.outstandingGross > TOL);
  const totals: CommissionTotals = {
    records: dbLines.length,
    collectedRecords: earnedLines.filter((l) => l.outstandingGross <= TOL && l.collectedGross > 0).length,
    outstandingRecords: outstandingLines.length,
    earnedNet: sumOf(earnedLines, "net"),
    earnedVat: sumOf(earnedLines, "vat"),
    earnedGross: sumOf(earnedLines, "gross"),
    collectedNet: sumOf(collectedLines, "collectedNet"),
    collectedGross: sumOf(collectedLines, "collectedGross"),
    outstandingNet: sumOf(outstandingLines, "outstandingNet"),
    outstandingVat: round2(sumOf(outstandingLines, "outstandingGross") - sumOf(outstandingLines, "outstandingNet")),
    outstandingGross: sumOf(outstandingLines, "outstandingGross"),
    collectionRatePct: pct(sumOf(collectedLines, "collectedGross"), sumOf(earnedLines, "gross")),
    weightedPercent: pct(sumOf(earnedLines, "net"), sumOf(earnedLines, "invoiceAmount")),
    simpleAveragePercent: earnedLines.length ? round2(earnedLines.reduce((s, l) => s + l.percent, 0) / earnedLines.length) : null,
  };
  return { lines, totals, flags };
}
