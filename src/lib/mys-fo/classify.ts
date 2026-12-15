import { round2 } from "@/lib/money";
import type {
  ExpenseOverrideKey,
  FoCommissionPayment,
  FoCommissionRow,
  FoData,
  FoExpenseRow,
  FoIncomeRow,
  FoSettings,
  IncomeClass,
  OpexKey,
} from "./types";
import { OPEX_KEYS } from "./types";
import { buildNameIndex, findName, normName, parseServiceMonth, ym, type NameIndex } from "./util";

// =====================================================================
// INCOME
// =====================================================================

export type IncomePart = {
  id: string;
  incomeId: string;
  cls: IncomeClass;
  yacht: string | null;
  clientName: string | null;
  description: string;
  gross: number;
  net: number;
  vat: number;
  cashDate: string;
  // Month the revenue belongs to under accrual reporting.
  accrualMonth: string;
  servicePeriodStated: boolean;
  method: FoIncomeRow["payment_method"];
  commissionId?: string;
  incomeOnlyCommission?: boolean;
  // Client-ledger target this receipt settles: "ex:<boat expense id>" or "ah:<ad hoc charge id>".
  projectKey?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  // Why it got this class - shown in the internal ledger.
  source:
    | "override"
    | "commission_link"
    | "commission_match"
    | "supplier_name"
    | "commission_keyword"
    | "debt_link"
    | "invoice_line"
    | "keyword"
    | "client_unmatched"
    | "none";
  // Free-text invoice line with no supplier cost behind it.
  serviceWithoutCost?: boolean;
};

const RE_CHARTER_COMMISSION = /(charter.*commission|commission.*charter|עמלת\s*(צ'?רטר|השכרה)|ναύλωσ.*προμήθεια)/i;
const RE_COMMISSION = /(commission|עמלה|עמלת|προμήθεια)/i;
const RE_MANAGEMENT = /(management|manage\b|mgmt|ניהול|διαχείριση)/i;
const RE_GUARDING = /(guard|שמירה|שמירת|φύλαξη)/i;
const RE_STORAGE = /(storage|אחסון|αποθήκευση)/i;

function keywordClass(text: string): IncomeClass | null {
  if (RE_CHARTER_COMMISSION.test(text)) return "charter_commission";
  if (RE_GUARDING.test(text)) return "guarding";
  if (RE_STORAGE.test(text)) return "storage";
  if (RE_MANAGEMENT.test(text)) return "management";
  return null;
}

export type ClassifyContext = {
  yachtIndex: NameIndex;
  supplierIndex: NameIndex;
  commissions: FoCommissionRow[];
  // income id -> commission id, from explicit links
  commissionByIncomeId: Map<string, string>;
  invoicesById: Map<string, FoData["invoices"][number]>;
  linesByInvoice: Map<string, FoData["invoiceLines"]>;
};

export function buildClassifyContext(data: FoData, settings: FoSettings): ClassifyContext {
  const yachtIndex = buildNameIndex([...data.boats.map((b) => b.name), ...settings.yachts.map((y) => y.yacht), ...data.clientNames]);
  const supplierIndex = buildNameIndex([...data.supplierNames, ...data.commissions.map((c) => c.supplier_name)]);
  const commissionByIncomeId = new Map<string, string>();
  for (const i of data.income) if (i.linked_commission_id) commissionByIncomeId.set(i.id, i.linked_commission_id);
  for (const p of data.commissionPayments) if (p.mys_income_id) commissionByIncomeId.set(p.mys_income_id, p.commission_id);
  const linesByInvoice = new Map<string, FoData["invoiceLines"]>();
  for (const l of data.invoiceLines) {
    const arr = linesByInvoice.get(l.invoice_id);
    if (arr) arr.push(l);
    else linesByInvoice.set(l.invoice_id, [l]);
  }
  return {
    yachtIndex,
    supplierIndex,
    commissions: data.commissions,
    commissionByIncomeId,
    invoicesById: new Map(data.invoices.map((i) => [i.id, i])),
    linesByInvoice,
  };
}

// One (or, for a multi-line invoice, several) classified part(s) per income
// row. Deterministic rules only - anything the rules cannot place stays
// "unclassified" / unmatched client funds and is surfaced for review rather
// than guessed into revenue.
export function classifyIncome(data: FoData, settings: FoSettings, ctx: ClassifyContext): IncomePart[] {
  const parts: IncomePart[] = [];
  const claimedCommissions = new Set<string>(ctx.commissionByIncomeId.values());
  const rows = [...data.income].sort((a, b) => a.income_date.localeCompare(b.income_date) || a.id.localeCompare(b.id));

  for (const row of rows) {
    const text = `${row.description} ${row.notes ?? ""}`;
    const yacht = findName(row.client_name, ctx.yachtIndex) ?? findName(row.description, ctx.yachtIndex);
    const stated = parseServiceMonth(row.description, row.income_date);
    const base = {
      incomeId: row.id,
      yacht,
      clientName: row.client_name,
      description: row.description,
      cashDate: row.income_date,
      method: row.payment_method,
      servicePeriodStated: stated !== null,
      accrualMonth: stated ?? ym(row.income_date),
    };
    const single = (cls: IncomeClass, source: IncomePart["source"], extra: Partial<IncomePart> = {}): void => {
      parts.push({ ...base, id: row.id, cls, gross: row.amount, net: row.amount, vat: 0, source, ...extra });
    };

    const override = settings.incomeOverrides[row.id];
    if (override === "excluded") continue;
    if (override) {
      single(override, "override");
      continue;
    }

    // a) explicit commission link
    const linkedCommission = ctx.commissionByIncomeId.get(row.id);
    if (linkedCommission) {
      single("supplier_commission", "commission_link", { commissionId: linkedCommission, accrualMonth: ym(row.income_date) });
      continue;
    }

    // b) supplier receipt / commission wording
    const supplier = findName(row.client_name, ctx.supplierIndex);
    const hasCommissionWord = RE_COMMISSION.test(text) && !RE_CHARTER_COMMISSION.test(text);
    if (supplier || hasCommissionWord) {
      const match = matchCommission(row, supplier ?? findName(row.description, ctx.supplierIndex), ctx.commissions, claimedCommissions);
      if (match) {
        claimedCommissions.add(match.id);
        single("supplier_commission", "commission_match", { commissionId: match.id, accrualMonth: ym(row.income_date) });
      } else {
        // Commission money MYS received that has no Supplier Commissions record.
        single("supplier_commission", supplier ? "supplier_name" : "commission_keyword", {
          incomeOnlyCommission: true,
          accrualMonth: ym(row.income_date),
        });
      }
      continue;
    }

    // c) settles a specific client charge
    if (row.linked_expense_id || row.linked_ad_hoc_charge_id) {
      single("client_funds", "debt_link", {
        projectKey: row.linked_expense_id ? `ex:${row.linked_expense_id}` : `ah:${row.linked_ad_hoc_charge_id}`,
        accrualMonth: ym(row.income_date),
      });
      continue;
    }

    // d) payment of an MYS invoice - split over its lines
    if (row.mys_invoice_id) {
      const invoice = ctx.invoicesById.get(row.mys_invoice_id);
      const lines = ctx.linesByInvoice.get(row.mys_invoice_id) ?? [];
      const invoiceBase = { invoiceId: row.mys_invoice_id, invoiceNumber: invoice?.invoice_number };
      const denom = lines.reduce((s, l) => s + l.amount + l.vat_amount, 0);
      if (lines.length > 0 && denom > 0) {
        lines.forEach((l, idx) => {
          const share = (l.amount + l.vat_amount) / denom;
          const gross = round2(row.amount * share);
          const net = round2(row.amount * (l.amount / denom));
          const lineText = `${l.description} ${invoice?.client_name ?? ""}`;
          const common = { ...base, ...invoiceBase, id: `${row.id}#${idx}`, gross, net, vat: round2(gross - net), source: "invoice_line" as const };
          if (l.source_type && l.source_id) {
            parts.push({
              ...common,
              cls: "client_funds",
              projectKey: `${l.source_type === "charge" ? "ex" : "ah"}:${l.source_id}`,
              // client-ledger receipts are not service revenue - month of receipt
              accrualMonth: ym(row.income_date),
            });
            return;
          }
          const kw = keywordClass(lineText);
          if (kw) parts.push({ ...common, cls: kw });
          else parts.push({ ...common, cls: "technical_service", serviceWithoutCost: true });
        });
        continue;
      }
      const kw = keywordClass(`${invoice?.description ?? ""} ${text}`);
      single(kw ?? "client_funds", "invoice_line", invoiceBase);
      continue;
    }

    // e) wording on the row itself
    const kw = keywordClass(text);
    if (kw) {
      single(kw, "keyword");
      continue;
    }

    // f) a client paid something we cannot place
    if (row.client_name?.trim()) {
      single("client_funds", "client_unmatched", { accrualMonth: ym(row.income_date) });
      continue;
    }
    single("unclassified", "none", { accrualMonth: ym(row.income_date) });
  }
  return parts;
}

function matchCommission(
  row: FoIncomeRow,
  supplier: string | null,
  commissions: FoCommissionRow[],
  claimed: Set<string>
): FoCommissionRow | null {
  const key = normName(supplier);
  const candidates = commissions.filter((c) => {
    if (claimed.has(c.id) || c.status === "draft") return false;
    if (key && normName(c.supplier_name) !== key) return false;
    if (!key) return false;
    return Math.abs(c.total_amount - row.amount) <= 0.01 || Math.abs(c.commission_amount - row.amount) <= 0.01;
  });
  if (candidates.length === 0) return null;
  const dist = (c: FoCommissionRow) => Math.abs(Date.parse(c.paid_date ?? c.invoice_date ?? row.income_date) - Date.parse(row.income_date));
  return candidates.sort((a, b) => dist(a) - dist(b))[0];
}

// =====================================================================
// EXPENSES
// =====================================================================

export type ExpenseKind =
  | "opex"
  | "payroll"
  | "efka"
  | "corporate_tax"
  | "vat"
  | "client_cost"
  | "direct_cost"
  | "excluded";

export type ClassifiedExpense = {
  row: FoExpenseRow;
  kind: ExpenseKind;
  opexKey?: OpexKey;
  // Overridden by the manager in the report.
  overridden: boolean;
  // Rule could not place it with confidence.
  needsReview: boolean;
  reviewReason?: string;
  // payroll only
  person?: "employee" | "eden_tsafrir";
  personName?: string | null;
  isBonus?: boolean;
  employmentMonth?: string | null;
};

const KEYWORDS: [RegExp, OpexKey][] = [
  [/(accountant|accounting|λογιστ|רואה\s*חשבון|הנהלת\s*חשבונות|חשבונאי)/i, "accounting"],
  [/(lawyer|legal|attorney|notary|δικηγόρ|συμβολαιογρ|עורך\s*דין|משפטי|נוטריון)/i, "legal"],
  [/(insurance|ασφάλ|ביטוח)/i, "insurance"],
  [/(software|subscription|saas|licen[cs]e|google\s*(workspace|ads)?|microsoft|adobe|zoom|dropbox|apple|icloud|domain|hosting|אפליקצ|מנוי|רישיון\s*תוכנה|λογισμικ|συνδρομ)/i, "software_subscriptions"],
  [/(marketing|advert|promotion|facebook|instagram|linkedin|פרסום|שיווק|διαφήμιση)/i, "marketing"],
  [/(coffee|food|snack|grocery|supermarket|קפה|מזון|סופר|καφ[έε]|τρόφιμα)/i, "food_consumables"],
  [/(internet|wifi|vodafone|cosmote|nova|telephone|phone|mobile|טלפון|אינטרנט|סלולר|τηλέφων)/i, "telephone_internet"],
  [/(rent\b|rental of office|שכירות|שכר\s*דירה|ενοίκιο)/i, "office_rent"],
  [/(electric|\bdei\b|ρεύμα|חשמל)/i, "electricity"],
  [/(water|eydap|מים|νερό)/i, "water"],
  [/(toll|אגרת\s*כביש|διόδια|kentriki|attiki)/i, "toll_roads"],
  [/(fuel|diesel|petrol|gasoline|דלק|καύσιμ|βενζίν)/i, "fuel"],
  [/(vehicle|car\b|truck|van\b|tyres?|tires?|רכב|αυτοκίνητ|service\s*car)/i, "vehicles"],
  [/(cleaning|ניקיון|καθαρισ)/i, "cleaning"],
  [/(tools?|equipment|כלי\s*עבודה|ציוד|εργαλεί|εξοπλισμ)/i, "tools_equipment"],
  [/(office\s*suppl|stationery|printer|paper|משרדי|γραφικ)/i, "office_supplies"],
  [/(flight|hotel|airbnb|ticket|ferry|travel|טיסה|מלון|ταξίδι)/i, "travel"],
  [/(boat\s*show|exhibition|תערוכ|έκθεση)/i, "boat_shows"],
];

const RE_BONUS = /(bonus|בונוס|מענק|δώρο|christmas|easter|פסח|חג\s*המולד|כריסמס|holiday\s*pay|13th|14th|15th|επίδομα)/i;

export function isOpexKey(v: string): v is OpexKey {
  return (OPEX_KEYS as readonly string[]).includes(v);
}

const MYS_SUBCATEGORY_TO_OPEX: Record<string, OpexKey> = {
  rent: "office_rent",
  electricity: "electricity",
  water: "water",
  phone: "telephone_internet",
  fuel: "fuel",
  car: "vehicles",
  cleaning: "cleaning",
  tools: "tools_equipment",
  office_supplies: "office_supplies",
  toll_roads: "toll_roads",
};

export type PayrollIndex = {
  periodMonthByExpenseId: Map<string, string>;
  staffNameByExpenseId: Map<string, string>;
};

export function buildPayrollIndex(data: FoData): PayrollIndex {
  const staff = new Map(data.mysStaff.map((s) => [s.id, s.name]));
  const periodMonthByExpenseId = new Map<string, string>();
  const staffNameByExpenseId = new Map<string, string>();
  for (const p of data.salaryPeriods) {
    for (const id of [p.linked_cash_mys_expense_id, p.linked_bank_mys_expense_id]) {
      if (!id) continue;
      periodMonthByExpenseId.set(id, p.period_month.slice(0, 7));
      const name = p.mys_staff_id ? staff.get(p.mys_staff_id) : undefined;
      if (name) staffNameByExpenseId.set(id, name);
    }
  }
  return { periodMonthByExpenseId, staffNameByExpenseId };
}

export function classifyExpense(row: FoExpenseRow, settings: FoSettings, payroll: PayrollIndex): ClassifiedExpense {
  const base = { row, overridden: false, needsReview: false };
  if (row.is_payment_plan) return { ...base, kind: "excluded" };

  const override: ExpenseOverrideKey | undefined = settings.expenseOverrides[row.id];
  if (override === "excluded") return { ...base, kind: "excluded", overridden: true };
  if (override === "client_project") return { ...base, kind: "client_cost", overridden: true };
  if (override === "direct_cost") return { ...base, kind: "direct_cost", overridden: true };
  if (override && isOpexKey(override)) return { ...base, kind: "opex", opexKey: override, overridden: true };

  const text = `${row.description} ${row.notes ?? ""}`;

  if (row.category === "salaries") {
    const staffName = payroll.staffNameByExpenseId.get(row.id) ?? null;
    const aliases = settings.payroll.edenTsafrirAliases.map(normName).filter(Boolean);
    const hay = normName(`${text} ${staffName ?? ""}`);
    const isET = aliases.some((a) => hay.includes(a));
    const known = settings.payroll.employees.find((e) => [e.name, ...(e.aliases ?? [])].some((n) => normName(n) && hay.includes(normName(n))));
    const person = isET ? "eden_tsafrir" : "employee";
    return {
      ...base,
      kind: "payroll",
      person,
      personName: isET ? null : (known?.name ?? staffName),
      isBonus: RE_BONUS.test(text),
      // Linked salary period first; else the month the description names ("Salary ... -October").
      employmentMonth: payroll.periodMonthByExpenseId.get(row.id) ?? (row.expense_date ? parseServiceMonth(text, row.expense_date) : null),
      needsReview: !isET && !known && !staffName,
      reviewReason: "Salary payment could not be attributed to a named employee",
    };
  }

  if (row.category === "taxes") {
    if (row.subcategory === "social_insurance") return { ...base, kind: "efka" };
    if (row.subcategory === "vat") return { ...base, kind: "vat" };
    if (row.subcategory === "company_tax" || row.subcategory === "income_tax") return { ...base, kind: "corporate_tax" };
    return { ...base, kind: "excluded", needsReview: true, reviewReason: "Tax payment without a tax type - excluded from operating expenses" };
  }

  if (row.category === "boat_payment") {
    if (!row.client_name?.trim()) {
      return { ...base, kind: "client_cost", needsReview: true, reviewReason: "Behalf payment without a client name" };
    }
    return { ...base, kind: "client_cost" };
  }

  // Client-related expense recorded under any other category.
  if (row.client_name?.trim()) return { ...base, kind: "client_cost" };

  if (row.category === "bills" || row.category === "operational_supplies") {
    const mapped = row.subcategory ? MYS_SUBCATEGORY_TO_OPEX[row.subcategory] : undefined;
    if (mapped) return { ...base, kind: "opex", opexKey: mapped };
  }
  if (row.category === "boat_shows") return { ...base, kind: "opex", opexKey: "boat_shows" };
  if (row.category === "travel") return { ...base, kind: "opex", opexKey: "travel" };

  const hit = KEYWORDS.find(([re]) => re.test(text));
  if (hit) {
    // A keyword guess on an uncategorised/"other" row is a classification the
    // manager should be able to see, but it is a stable deterministic rule.
    return { ...base, kind: "opex", opexKey: hit[1], needsReview: row.category === null, reviewReason: "Category not set - classified from the description" };
  }
  return {
    ...base,
    kind: "opex",
    opexKey: "other_opex",
    needsReview: true,
    reviewReason: row.category === null ? "No category - cannot be classified reliably" : "Recorded under Other - may be a client project cost",
  };
}

export function classifyExpenses(data: FoData, settings: FoSettings): ClassifiedExpense[] {
  const payroll = buildPayrollIndex(data);
  return data.expenses.map((e) => classifyExpense(e, settings, payroll));
}

export type { FoCommissionPayment };
