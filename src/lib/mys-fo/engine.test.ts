import { describe, expect, it } from "vitest";
import { defaultSettings } from "./defaults";
import { buildEvents, buildModel, payrollNormalised, recurringRevenue, referenceMonths } from "./engine";
import { buildCashFlow, buildKpis, buildOpexView, buildPnl, buildPosition } from "./views";
import type { FoCommissionRow, FoData, FoExpenseRow, FoIncomeRow, FoSettings } from "./types";

const emptyDebts = { charges: 0, adHoc: 0, invoices: 0, commissions: 0, credits: 0, total: 0 };

function data(over: Partial<FoData> = {}): FoData {
  return {
    today: "2026-12-15",
    boats: [{ id: "b1", name: "MA BELLE", status: "active" }, { id: "b2", name: "MINTU", status: "active" }, { id: "b3", name: "ECO JOY", status: "active" }],
    clientNames: [],
    supplierNames: ["MCS", "VOLVO", "Bank Sails"],
    income: [],
    expenses: [],
    commissions: [],
    commissionPayments: [],
    invoices: [],
    invoiceLines: [],
    invoicePayments: [],
    debtSettlements: [],
    salaryPeriods: [],
    mysStaff: [],
    openDebts: emptyDebts,
    ...over,
  };
}

let n = 0;
const inc = (o: Partial<FoIncomeRow>): FoIncomeRow => ({
  id: `i${++n}`, description: "x", category: null, amount: 100, income_date: "2026-03-10", client_name: null, payment_method: "bank_transfer",
  mys_invoice_id: null, linked_expense_id: null, linked_ad_hoc_charge_id: null, linked_commission_id: null, notes: null, ...o,
});
const exp = (o: Partial<FoExpenseRow>): FoExpenseRow => ({
  id: `e${++n}`, category: "bills", subcategory: "rent", description: "Rent", amount: 500, expense_date: "2026-03-05", payment_method: "bank_transfer",
  client_name: null, markup_percent: null, client_price: null, linked_expense_id: null, linked_ad_hoc_charge_id: null, invoice_number: null, notes: null,
  recurring_template_id: null, is_payment_plan: false, ...o,
});
const com = (o: Partial<FoCommissionRow>): FoCommissionRow => ({
  id: `c${++n}`, supplier_name: "MCS", invoice_date: "2026-11-02", invoice_amount: 8205, commission_percent: 15, commission_amount: 1230.75,
  vat_percent: 24, vat_amount: 295.38, total_amount: 1526.13, status: "unpaid", paid_date: null, notes: null, ...o,
});
const model = (d: FoData, s: FoSettings = defaultSettings()) => buildModel(d, s);

describe("recurring revenue & payroll assumptions", () => {
  it("matches the confirmed fee schedule", () => {
    const r = recurringRevenue(defaultSettings());
    expect(r).toMatchObject({ managedCount: 9, guardedCount: 2, technicalCount: 2, managementMonthly: 12800, guardingMonthly: 1050, recurringMonthly: 13850, recurringAnnual: 166200, managementAnnual: 153600, guardingAnnual: 12600, storageMonthly: 465 });
  });
  it("matches the payroll tables incl. 14 salaries", () => {
    const p = payrollNormalised(defaultSettings());
    expect(p.baseMonthly).toBe(7600);
    expect(p.baseAnnual).toBe(91200);
    expect(p.bonusAnnual).toBe(15200);
    expect(p.bonusMonthly).toBe(1266.67);
    expect(p.employeesInclBonusAnnual).toBe(106400);
    expect(p.edenTsafrirAnnual).toBe(48000);
    expect(p.perEmployee.find((e) => e.name === "Aristea")).toMatchObject({ christmas: 1700, easter: 850, august: 850, annualInclBonus: 23800 });
  });
});

describe("supplier commissions", () => {
  it("recomputes totals from rows - one outstanding MCS commission", () => {
    const paid = com({ supplier_name: "Bank Sails", invoice_amount: 1000, commission_percent: 10, commission_amount: 100, vat_amount: 24, total_amount: 124, status: "paid", paid_date: "2026-11-20" });
    const m = model(data({ commissions: [paid, com({})], income: [inc({ client_name: "Bank Sails", amount: 124, income_date: "2026-11-20", description: "commission" })] }));
    const t = m.commissions.totals;
    expect(t.records).toBe(2);
    expect(t.outstandingRecords).toBe(1);
    expect(t.outstandingNet).toBe(1230.75);
    expect(t.outstandingGross).toBe(1526.13);
    expect(t.earnedNet).toBe(1330.75);
    expect(t.collectedNet).toBe(100);
    expect(t.collectionRatePct).toBeCloseTo((124 / (124 + 1526.13)) * 100, 1);
  });
  it("counts a commission once even though it is in both databases", () => {
    const c = com({ supplier_name: "Bank Sails", commission_amount: 100, vat_amount: 24, total_amount: 124, status: "paid", paid_date: "2026-11-20" });
    const m = model(data({ commissions: [c], income: [inc({ client_name: "Bank Sails", amount: 124, income_date: "2026-11-20", description: "payment" })] }));
    const revenue = buildEvents(m, "accrual").filter((e) => e.line === "rev_commissions");
    expect(revenue).toHaveLength(1);
    expect(revenue[0].amount).toBe(100);
    expect(m.commissions.lines.some((l) => l.incomeOnly)).toBe(false);
    expect(m.commissions.lines[0].flags.find((f) => f.code === "commission_collected_no_income")).toBeUndefined();
  });
  it("includes a commission recorded only in MYS Income (VOLVO / MA BELLE) and flags it", () => {
    const m = model(data({ income: [inc({ client_name: "VOLVO", amount: 2964.68, description: "VOLVO commission MA BELLE", income_date: "2026-10-12" })] }));
    const lines = m.commissions.lines.filter((l) => l.incomeOnly);
    expect(lines).toHaveLength(1);
    expect(lines[0].net).toBe(2964.68);
    expect(m.flags.some((f) => f.code === "commission_income_only")).toBe(true);
    expect(buildEvents(m, "accrual").filter((e) => e.line === "rev_commissions")).toHaveLength(1);
  });
  it("flags missing invoice date and missing VAT", () => {
    const m = model(data({ commissions: [com({ invoice_date: null, vat_percent: null, vat_amount: 0, total_amount: 1230.75, status: "unpaid" })] }));
    const codes = m.commissions.flags.map((f) => f.code);
    expect(codes).toContain("commission_missing_invoice_date");
    expect(codes).toContain("commission_missing_vat");
  });
});

describe("advance payments", () => {
  it("allocates MINTU EUR 3,000 as 1,000 x 3 in accrual and keeps cash in the receipt month", () => {
    const m = model(data({ income: [inc({ client_name: "MINTU", amount: 3000, income_date: "2026-10-01", description: "Management fees Oct-Dec" })] }));
    const accrual = buildEvents(m, "accrual").filter((e) => e.line === "rev_management" && e.yacht === "MINTU");
    expect(accrual.map((e) => [e.month, e.amount])).toEqual([["2026-10", 1000], ["2026-11", 1000], ["2026-12", 1000]]);
    const cash = buildEvents(m, "cash").filter((e) => e.line === "rev_management");
    expect(cash).toEqual([expect.objectContaining({ month: "2026-10", amount: 3000 })]);
    expect(m.flags.find((f) => f.code === "advance_not_found" && f.message.includes("MINTU"))).toBeUndefined();
  });
  it("flags the EUR 406 ECO JOY difference", () => {
    const m = model(data({ income: [inc({ client_name: "ECO JOY", amount: 15194, income_date: "2026-12-02", description: "Annual management fee" })] }));
    const eco = m.advances.find((a) => a.yacht === "ECO JOY")!;
    expect(eco.shortfall).toBe(406);
    expect(eco.matchedGross).toBe(15194);
    expect(m.flags.some((f) => f.code === "advance_difference" && f.amount === 406)).toBe(true);
    const accrual = buildEvents(m, "accrual").filter((e) => e.yacht === "ECO JOY" && e.line === "rev_management");
    expect(accrual).toHaveLength(12);
    expect(Math.round(accrual.reduce((s, e) => s + e.amount, 0) * 100) / 100).toBe(15194);
  });
});

describe("technical services profitability", () => {
  it("only a marked-up client price creates gross profit; pure reimbursements create none", () => {
    const markedUp = exp({ category: "boat_payment", subcategory: null, client_name: "MA BELLE", description: "Bank Sails new sail", amount: 1000, markup_percent: 20, client_price: 1200, linked_expense_id: "x1" });
    const passThrough = exp({ category: "boat_payment", subcategory: null, client_name: "MA BELLE", description: "Spare parts", amount: 500, client_price: null, markup_percent: null, linked_expense_id: "x2" });
    const m = model(data({
      expenses: [markedUp, passThrough],
      income: [inc({ client_name: "MA BELLE", amount: 1200, linked_expense_id: "x1", description: "payment" }), inc({ client_name: "MA BELLE", amount: 500, linked_expense_id: "x2", description: "payment" })],
    }));
    const a = m.projects.find((p) => p.description === "Bank Sails new sail")!;
    expect(a).toMatchObject({ cost: 1000, price: 1200, grossProfit: 200, marginPct: 16.67, markupPct: 20, received: 1200, outstanding: 0, status: "paid", countsInProfit: true });
    const b = m.projects.find((p) => p.description === "Spare parts")!;
    expect(b).toMatchObject({ grossProfit: 0, countsInProfit: false, isReimbursement: true });
    const ev = buildEvents(m, "accrual");
    const gp = ev.filter((e) => e.line === "rev_project").reduce((s, e) => s + e.amount, 0) - ev.filter((e) => e.line === "dc_project").reduce((s, e) => s + e.amount, 0);
    expect(gp).toBe(200);
    // reimbursement receipts never become company revenue
    expect(ev.filter((e) => (e.line === "rev_other" || e.line === "rev_management") && e.sub !== "advance")).toHaveLength(0);
  });
  it("tracks outstanding client payments and multiple receipts per project", () => {
    const pr = exp({ category: "other", subcategory: null, client_name: "MA BELLE", description: "Engine repair", amount: 1000, markup_percent: 10, client_price: 1100, linked_expense_id: "x9" });
    const m = model(data({ expenses: [pr], income: [inc({ client_name: "MA BELLE", amount: 400, linked_expense_id: "x9" }), inc({ client_name: "MA BELLE", amount: 300, linked_expense_id: "x9", income_date: "2026-04-01" })] }));
    expect(m.projects[0]).toMatchObject({ received: 700, outstanding: 400, status: "partial", kind: "technical" });
  });
  it("never treats unmatched client income as profit", () => {
    const m = model(data({ income: [inc({ client_name: "MA BELLE", amount: 777, description: "transfer" })] }));
    expect(buildEvents(m, "accrual").filter((e) => e.sub !== "advance")).toHaveLength(0);
    expect(m.flags.some((f) => f.code === "income_unmatched_client")).toBe(true);
  });
});

describe("operating expenses & payroll", () => {
  it("keeps behalf payments, payroll, EFKA, tax and VAT out of operating expenses", () => {
    const m = model(data({
      expenses: [
        exp({ amount: 600 }),
        exp({ category: "boat_payment", subcategory: null, client_name: "MA BELLE", amount: 999 }),
        exp({ category: "salaries", subcategory: null, description: "Salary Odelia", amount: 1500 }),
        exp({ category: "taxes", subcategory: "social_insurance", description: "EFKA", amount: 800 }),
        exp({ category: "taxes", subcategory: "vat", description: "VAT", amount: 300 }),
        exp({ category: "taxes", subcategory: "company_tax", description: "tax", amount: 200 }),
      ],
    }));
    const v = buildOpexView(m, 2026);
    expect(v.total).toBe(600);
    expect(v.rows.find((r) => r.key === "office_rent")!.total).toBe(600);
    expect(v.excluded).toMatchObject({ behalfPayments: 999, payroll: 1500, efka: 800, vat: 300, corporateTax: 200 });
  });
  it("lets a manual override reclassify without touching records", () => {
    const e = exp({ category: "other", subcategory: null, description: "Misc thing", amount: 42 });
    const s = defaultSettings();
    s.expenseOverrides[e.id] = "legal";
    const v = buildOpexView(model(data({ expenses: [e] }), s), 2026);
    expect(v.rows.find((r) => r.key === "legal")!.total).toBe(42);
  });
  it("flags Other-category rows it cannot classify", () => {
    const m = model(data({ expenses: [exp({ category: "other", subcategory: null, description: "zzz", amount: 10 })] }));
    expect(m.flags.some((f) => f.code === "expense_review")).toBe(true);
  });
  it("allocates salary to the employment month and separates bonus payments", () => {
    const e1 = exp({ id: "sal1", category: "salaries", subcategory: null, description: "Salary Odelia October", amount: 1500, expense_date: "2026-11-05" });
    const e2 = exp({ category: "salaries", subcategory: null, description: "Christmas bonus Odelia", amount: 1500, expense_date: "2026-12-10" });
    const m = model(data({ expenses: [e1, e2], salaryPeriods: [{ mys_staff_id: null, period_month: "2026-10-01", linked_cash_mys_expense_id: null, linked_bank_mys_expense_id: "sal1" }] }));
    const acc = buildEvents(m, "accrual");
    expect(acc.find((e) => e.ref === "sal1")!.month).toBe("2026-10");
    expect(acc.filter((e) => e.line === "ox_bonus")).toHaveLength(1);
    expect(buildEvents(m, "cash").find((e) => e.ref === "sal1")!.month).toBe("2026-11");
  });
  it("falls back to the month named in a salary description when no salary period is linked", () => {
    const e = exp({ id: "s2", category: "salaries", subcategory: null, description: "Salary-Vasiliki Maria-November- Bank", amount: 847, expense_date: "2026-12-01" });
    const m = model(data({ expenses: [e] }));
    expect(buildEvents(m, "accrual").find((x) => x.ref === "s2")!.month).toBe("2026-11");
    expect(buildEvents(m, "cash").find((x) => x.ref === "s2")!.month).toBe("2026-12");
  });
});

describe("P&L, forecast and KPIs", () => {
  it("normalised P&L never counts actual bonus payments on top of the provision", () => {
    const m = model(data({ expenses: [exp({ category: "salaries", subcategory: null, description: "Christmas bonus Odelia", amount: 1500, expense_date: "2026-05-10" })], income: [inc({ amount: 1, client_name: "MA BELLE", income_date: "2026-05-01" })] }));
    const pnl = buildPnl(m, 2026, "accrual", "normalised");
    const may = pnl.columns.find((c) => c.month === "2026-05")!;
    expect(may.lines.ox_bonus).toBe(1266.67);
  });
  it("2027 base forecast reproduces the recurring revenue and payroll figures", () => {
    const pnl = buildPnl(model(data({ income: [inc({ amount: 1, client_name: "MA BELLE", income_date: "2026-01-05" })] })), 2027, "accrual", "normalised", "base");
    expect(pnl.forecast).toBe(true);
    expect(pnl.total.rev_management).toBe(153600);
    expect(pnl.total.rev_guarding).toBe(12600);
    expect(pnl.total.rev_storage).toBe(5580);
    expect(pnl.total.ox_salaries + pnl.total.ox_bonus).toBeCloseTo(106400, 0);
    expect(pnl.total.ox_et).toBe(48000);
  });
  it("does not annualise incomplete months - December 2026 is excluded from the reference period", () => {
    const m = model(data({ income: [inc({ amount: 1, client_name: "MA BELLE", income_date: "2026-01-05" })] }));
    expect(referenceMonths(m)).not.toContain("2026-12");
    expect(m.currentMonth).toBe("2026-12");
  });
  it("scenario assumptions flow into the forecast", () => {
    const s = defaultSettings();
    s.scenarios.growth.addedManagementClients = 2;
    s.scenarios.growth.avgManagementFee = 1500;
    const d = data({ income: [inc({ amount: 1, client_name: "MA BELLE", income_date: "2026-01-05" })] });
    const base = buildPnl(model(d, s), 2027, "accrual", "normalised", "base");
    const growth = buildPnl(model(d, s), 2027, "accrual", "normalised", "growth");
    expect(growth.total.rev_management - base.total.rev_management).toBe(36000);
  });
  it("KPI run-rate uses the assumptions and labels break-even as running costs", () => {
    const k = buildKpis(model(data({ income: [inc({ amount: 1, client_name: "MA BELLE", income_date: "2026-01-05" })] })));
    expect(k).toMatchObject({ managed: 9, guarded: 2, mrr: 13850, arr: 166200, storageMonthly: 465 });
    expect(k.payrollMonthly).toBe(12866.67);
    expect(k.breakEven).toBe(k.runningCosts);
  });
});

describe("cash flow & financial position", () => {
  it("never reads a missing balance as zero", () => {
    const m = model(data());
    const pos = buildPosition(m);
    expect(pos.bank.amount).toBeNull();
    expect(pos.incomplete).toBe(true);
    const cf = buildCashFlow(m, 2026);
    expect(cf.months[0].closingBank).toBeNull();
  });
  it("rolls a manual balance back and forward over recorded movements", () => {
    const s = defaultSettings();
    s.position.bank = { amount: 10000, asOf: "2026-12-15" };
    const m = model(data({ income: [inc({ amount: 500, income_date: "2026-11-10" })], expenses: [exp({ amount: 200, expense_date: "2026-12-01" })] }), s);
    const cf = buildCashFlow(m, 2026);
    const nov = cf.months.find((x) => x.month === "2026-11")!;
    expect(nov.closingBank).toBe(10200); // minus Dec outflow 200 undone
    const oct = cf.months.find((x) => x.month === "2026-10")!;
    expect(oct.closingBank).toBe(9700); // before the 500 receipt
  });
  it("keeps client funds separate from operating receipts", () => {
    const m = model(data({ income: [inc({ client_name: "MA BELLE", amount: 700, linked_expense_id: "z" }), inc({ client_name: "MA BELLE", amount: 300, description: "Management fees March" })] }));
    const mar = buildCashFlow(m, 2026).months[2];
    expect(mar.clientFundsReceived).toBe(700);
    expect(mar.operatingReceipts).toBe(300);
  });
});
