// Financial Overview (MYS) - shared types. The report is computed entirely
// from raw rows already stored by the MYS modules (income, expenses,
// supplier commissions, salaries) plus a small set of manager-editable
// assumptions that live in the browser (see settings-store.ts). Nothing here
// touches the database schema.

import type { OpenDebtsTotals } from "@/lib/mys-debts";
import type { MysExpenseCategory, PaymentMethod } from "@/lib/types/database";

// ---------- raw rows (trimmed to what the report reads) ----------

export type FoIncomeRow = {
  id: string;
  description: string;
  category: string | null;
  amount: number;
  income_date: string;
  client_name: string | null;
  payment_method: PaymentMethod | null;
  mys_invoice_id: string | null;
  linked_expense_id: string | null;
  linked_ad_hoc_charge_id: string | null;
  linked_commission_id: string | null;
  notes: string | null;
};

export type FoExpenseRow = {
  id: string;
  category: MysExpenseCategory | null;
  subcategory: string | null;
  description: string;
  amount: number;
  expense_date: string | null;
  payment_method: PaymentMethod | null;
  client_name: string | null;
  markup_percent: number | null;
  client_price: number | null;
  linked_expense_id: string | null;
  linked_ad_hoc_charge_id: string | null;
  invoice_number: string | null;
  notes: string | null;
  recurring_template_id: string | null;
  is_payment_plan: boolean;
};

export type FoCommissionRow = {
  id: string;
  supplier_name: string;
  invoice_date: string | null;
  invoice_amount: number;
  commission_percent: number;
  commission_amount: number;
  vat_percent: number | null;
  vat_amount: number;
  total_amount: number;
  status: "draft" | "unpaid" | "paid";
  paid_date: string | null;
  notes: string | null;
};

export type FoCommissionPayment = {
  commission_id: string;
  amount: number;
  paid_date: string;
  mys_income_id: string | null;
};

export type FoInvoice = {
  id: string;
  invoice_number: string;
  client_name: string;
  description: string;
  amount: number;
  vat_amount: number;
  status: string;
};

export type FoInvoiceLine = {
  invoice_id: string;
  description: string;
  amount: number;
  vat_amount: number;
  source_type: "charge" | "ad_hoc" | null;
  source_id: string | null;
};

export type FoInvoicePayment = { invoice_id: string; amount: number; paid_date: string; mys_income_id: string | null };

export type FoDebtSettlement = {
  expense_id: string | null;
  ad_hoc_charge_id: string | null;
  amount: number;
  paid_date: string;
  mys_income_id: string | null;
};

export type FoSalaryPeriod = {
  mys_staff_id: string | null;
  period_month: string;
  linked_cash_mys_expense_id: string | null;
  linked_bank_mys_expense_id: string | null;
};

export type FoData = {
  // Report generation date, YYYY-MM-DD (Athens calendar day).
  today: string;
  boats: { id: string; name: string; status: string }[];
  clientNames: string[];
  supplierNames: string[];
  income: FoIncomeRow[];
  expenses: FoExpenseRow[];
  commissions: FoCommissionRow[];
  commissionPayments: FoCommissionPayment[];
  invoices: FoInvoice[];
  invoiceLines: FoInvoiceLine[];
  invoicePayments: FoInvoicePayment[];
  debtSettlements: FoDebtSettlement[];
  salaryPeriods: FoSalaryPeriod[];
  mysStaff: { id: string; name: string }[];
  openDebts: OpenDebtsTotals;
};

// ---------- editable assumptions ----------

export type FeeService = "management" | "guarding" | "technical";

export type YachtAssumption = {
  id: string;
  yacht: string;
  service: FeeService;
  // null = no fixed fee (technical-services-only clients).
  monthlyFee: number | null;
};

export type StorageAssumption = { id: string; yacht: string; monthlyFee: number };

// A fee paid ahead of the service period. Accrual reporting spreads
// `receivedAmount` straight-line over `months` starting at `startMonth`
// instead of booking it in the month the cash arrived.
export type AdvanceAssumption = {
  id: string;
  yacht: string;
  receivedAmount: number;
  startMonth: string; // YYYY-MM
  months: number;
  agreedMonthlyFee: number;
};

export type EmployeeAssumption = {
  id: string;
  name: string;
  monthlySalary: number;
  // Other spellings / full names this person's payments are recorded under.
  aliases?: string[];
};

export type PayrollAssumptions = {
  employees: EmployeeAssumption[];
  // How many monthly salaries each bonus pays out.
  christmasMonths: number;
  easterMonths: number;
  augustMonths: number;
  // Eden & Tsafrir - variable, no bonus unless entered manually.
  edenTsafrirMonthly: number;
  edenTsafrirMonthlyBonusProvision: number;
  // Words that identify Eden/Tsafrir's own payments in expense descriptions.
  edenTsafrirAliases: string[];
  // Employer contribution rate applied to bonus provisions (0 = not applied).
  bonusEmployerRatePct: number;
};

export type ManualBalance = { amount: number | null; asOf: string | null };
export type ManualLine = { id: string; label: string; amount: number };

export type PositionAssumptions = {
  bank: ManualBalance;
  cash: ManualBalance;
  assets: ManualLine[];
  liabilities: ManualLine[];
};

export type ScenarioKey = "conservative" | "base" | "growth";

export type ScenarioAssumptions = {
  addedManagementClients: number;
  avgManagementFee: number;
  addedGuardingClients: number;
  avgGuardingFee: number;
  // Added to the historical monthly technical gross profit.
  extraTechnicalGrossProfitMonthly: number;
  // Percentage change applied to the historical monthly commissions.
  commissionChangePct: number;
  addedEmployees: number;
  addedEmployeeMonthlySalary: number;
  // Percentage change applied to operating expenses.
  opexChangePct: number;
  // Percentage change applied to Eden & Tsafrir's remuneration.
  managementRemunerationChangePct: number;
};

export type HistoricalSummary = {
  revenue: number | null;
  directCosts: number | null;
  payroll: number | null;
  operatingExpenses: number | null;
  notes: string;
};

export type ExpenseOverrideKey = OpexKey | "client_project" | "direct_cost" | "excluded";
export type IncomeOverrideKey = IncomeClass | "excluded";

export type FoSettings = {
  yachts: YachtAssumption[];
  storage: StorageAssumption[];
  advances: AdvanceAssumption[];
  payroll: PayrollAssumptions;
  position: PositionAssumptions;
  // First month the recurring-fee assumptions describe real arrangements;
  // earlier months never get a normalised recurring revenue.
  recurringFrom: string;
  // Historical reference period used to derive forecast / normalised averages.
  referenceFrom: string;
  referenceTo: string;
  scenarios: Record<ScenarioKey, ScenarioAssumptions>;
  historical: Record<string, HistoricalSummary>;
  expenseOverrides: Record<string, ExpenseOverrideKey>;
  incomeOverrides: Record<string, IncomeOverrideKey>;
};

// ---------- classification vocabularies ----------

export const OPEX_KEYS = [
  "office_rent",
  "electricity",
  "water",
  "telephone_internet",
  "accounting",
  "legal",
  "vehicles",
  "fuel",
  "toll_roads",
  "office_supplies",
  "cleaning",
  "food_consumables",
  "software_subscriptions",
  "insurance",
  "travel",
  "boat_shows",
  "marketing",
  "tools_equipment",
  "other_opex",
] as const;
export type OpexKey = (typeof OPEX_KEYS)[number];

export type OpexGroup = "office" | "vehicle" | "professional" | "marketing_travel" | "other";
export type OpexNature = "fixed" | "variable" | "one_off";

export const OPEX_GROUP: Record<OpexKey, OpexGroup> = {
  office_rent: "office",
  electricity: "office",
  water: "office",
  telephone_internet: "office",
  office_supplies: "office",
  cleaning: "office",
  food_consumables: "office",
  vehicles: "vehicle",
  fuel: "vehicle",
  toll_roads: "vehicle",
  accounting: "professional",
  legal: "professional",
  marketing: "marketing_travel",
  boat_shows: "marketing_travel",
  travel: "marketing_travel",
  software_subscriptions: "other",
  insurance: "other",
  tools_equipment: "other",
  other_opex: "other",
};

export const OPEX_NATURE: Record<OpexKey, OpexNature> = {
  office_rent: "fixed",
  electricity: "fixed",
  water: "fixed",
  telephone_internet: "fixed",
  accounting: "fixed",
  insurance: "fixed",
  software_subscriptions: "fixed",
  legal: "one_off",
  boat_shows: "one_off",
  tools_equipment: "one_off",
  vehicles: "variable",
  fuel: "variable",
  toll_roads: "variable",
  office_supplies: "variable",
  cleaning: "variable",
  food_consumables: "variable",
  travel: "variable",
  marketing: "variable",
  other_opex: "variable",
};

export const INCOME_CLASSES = [
  "management",
  "guarding",
  "storage",
  "charter_commission",
  "supplier_commission",
  "technical_service",
  "other_revenue",
  "client_funds",
  "unclassified",
] as const;
export type IncomeClass = (typeof INCOME_CLASSES)[number];

// ---------- engine output ----------

export type Flag = {
  code: string;
  severity: "info" | "warning" | "error";
  message: string;
  // Source record (income/expense/commission id) when the flag is about one.
  ref?: string;
  amount?: number;
  date?: string | null;
};
