import type { Locale } from "@/lib/i18n/dictionaries";

export type UserRole = "management" | "captain" | "owner";
export type BoatStatus = "active" | "maintenance" | "inactive";
export type DocumentType =
  | "insurance"
  | "license"
  | "registration"
  | "safety"
  | "myba_contract"
  | "invoice"
  | "company_docs"
  | "bank"
  | "charter_license"
  | "vessel"
  | "contract"
  | "crew"
  | "other";
export type UsageType = "owner" | "charter" | "exhibition" | "other";
export type ApprovalStatus = "pending" | "approved";
export type IssueClassification = "capital" | "maintenance" | "repair" | "service" | "warranty";
export type IssueArea = "interior" | "exterior" | "technical" | "equipment";
export type IssueOpStatus = "not_started" | "pending" | "awaiting_owner_approval" | "shipyard" | "in_progress" | "completed" | "cancelled";
export type TechnicalSpecCategory = "engine" | "watermaker" | "air_conditioner" | "safety" | "machine" | "other";
export type ExpenseCategory =
  | "diesel"
  | "docking_out"
  | "base_docking"
  | "electricity_water"
  | "capital_expenses"
  | "formalities"
  | "laundry_cleaning"
  | "provisions"
  | "repairs"
  | "services"
  | "crew"
  | "management"
  | "lpg"
  | "wifi_phone"
  | "underway_expenses"
  | "owner_trip"
  | "company"
  | "crew_food"
  | "boat_show"
  | "project_boat_cost"
  | "project_2027"
  | "project"
  | "bank_fees"
  | "other"
  | "blue_water";
export type PaymentMethod = "bank_transfer" | "card" | "cash" | "other";
export type PaidByType = "crew" | "management";
// Shared by both recurring-template tables (expense_recurring_templates and
// mys_expense_recurring_templates) - see 0098_recurring_expense_frequency_end_date.sql.
export type RecurrenceFrequency = "weekly" | "monthly" | "quarterly" | "yearly";
export type IncomeType = "actual" | "future";
export type CashTxType = "withdrawal" | "received";
export type BoatType = "commercial" | "private" | "for_sale";
export type ShoppingUnit = "pcs" | "kg" | "g" | "l" | "ml" | "pack";
export type TransferVehicle = "van" | "taxi";
export type ReportType = "financial" | "technical";

// NOTE: these must stay `type` aliases (not `interface`). Supabase's query
// builder does deep conditional-type inference on the Database type below,
// and interfaces break that inference (every query result collapses to
// `never`) in a way plain object type literals don't.
export type Profile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: UserRole;
  boat_id: string | null;
  phone: string | null;
  locale: Locale;
  created_at: string;
};

export type Boat = {
  id: string;
  name: string;
  model: string | null;
  registration_number: string | null;
  year_built: number | null;
  length_meters: number | null;
  beam_meters: number | null;
  draft_meters: number | null;
  flag: string | null;
  berth: string | null;
  mmsi: string | null;
  home_port: string | null;
  status: BoatStatus;
  boat_type: BoatType;
  sale_price: number | null;
  logo_path: string | null;
  logo_position_x: number;
  logo_position_y: number;
  logo_scale: number;
  image_path: string | null;
  parent_boat_id: string | null;
  notes: string | null;
  charter_vat_rate: number;
  created_at: string;
  updated_at: string;
};

export type CatalogPhoto = {
  id: string;
  boat_id: string;
  photo_path: string;
  created_by: string | null;
  created_at: string;
};

export type BoatGalleryPhoto = {
  id: string;
  boat_id: string;
  photo_path: string;
  created_by: string | null;
  created_at: string;
};

export type ShoppingList = {
  id: string;
  boat_id: string;
  title: string;
  booking_id: string | null;
  created_by: string | null;
  created_at: string;
};

export type ShoppingListItem = {
  id: string;
  list_id: string;
  boat_id: string;
  name: string;
  quantity: number;
  unit: ShoppingUnit;
  photo_path: string | null;
  checked: boolean;
  created_at: string;
};

export type TransferRequest = {
  id: string;
  boat_id: string;
  people_count: number;
  flight_number: string | null;
  transfer_date: string;
  landing_time: string | null;
  vehicle: TransferVehicle;
  pickup: string;
  dropoff: string;
  notes: string | null;
  arranged: boolean;
  created_by: string | null;
  created_at: string;
};

export type Issue = {
  id: string;
  boat_id: string;
  title: string;
  // Free text - "capital"/"maintenance"/"repair"/"service" are the preset
  // options (see CLASSIFICATIONS in labels.ts), but choosing "Other" in the
  // form stores whatever custom text the user typed instead.
  classification: string;
  is_warranty: boolean;
  // Free text - "interior"/"exterior"/"technical"/"equipment" are the preset
  // options (see AREAS in labels.ts), but choosing "Other" stores custom text.
  area: string;
  location: string | null;
  supplier: string | null;
  supplier_labour: string | null;
  estimated_cost: number | null;
  payment_method: PaymentMethod | null;
  due_date: string | null;
  issue_date: string | null;
  assigned_to: string | null;
  notes: string | null;
  photo_path: string | null;
  quote_path: string | null;
  op_status: IssueOpStatus;
  status: ApprovalStatus;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type IssueAttachmentKind = "photo" | "quote";

export type IssueAttachment = {
  id: string;
  issue_id: string;
  boat_id: string;
  kind: IssueAttachmentKind;
  file_path: string;
  created_by: string | null;
  created_at: string;
};

export type TechnicalSpec = {
  id: string;
  boat_id: string;
  category: TechnicalSpecCategory;
  name: string;
  quantity: number | null;
  model: string | null;
  serial_number: string | null;
  next_service_date: string | null;
  details: string | null;
  photo_path: string | null;
  status: ApprovalStatus;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BoatInventoryCategory = "storage" | "galley" | "deck" | "water_toys" | "interior" | "engine_room" | "spare_parts" | "other";

// See 0116_boat_inventory.sql - a plain equipment count per boat, no
// approval workflow and no photo (unlike TechnicalSpec above).
export type BoatInventoryItem = {
  id: string;
  boat_id: string;
  description: string;
  category: BoatInventoryCategory;
  quantity: number;
  // Defaults to today on entry (see createInventoryItem) but is editable -
  // not auto-reset on every edit, same as every other date field in this
  // app (expense_date, etc.). See 0117_boat_inventory_date_photo.sql.
  entry_date: string;
  photo_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// A photo beyond an item's first (see BoatInventoryItem.photo_path) - see
// 0120_boat_inventory_item_photos.sql.
export type BoatInventoryItemPhoto = {
  id: string;
  item_id: string;
  boat_id: string;
  file_path: string;
  created_by: string | null;
  created_at: string;
};

// One row per page the public demo account views, grouped into a visit by
// visit_id - see 0121_demo_page_views.sql.
export type DemoPageView = {
  id: string;
  visit_id: string;
  path: string;
  viewed_at: string;
};

export type WeeklyEngineReport = {
  id: string;
  boat_id: string;
  week_of: string;
  main_engine_hours: number | null;
  generator_main_hours: number | null;
  generator_secondary_hours: number | null;
  watermaker_hours: number | null;
  fuel_status: string | null;
  notes: string | null;
  submitted_by: string | null;
  created_at: string;
  updated_at: string;
};

export type WeeklyEngineReportEntry = {
  id: string;
  report_id: string;
  technical_spec_id: string;
  hours: number | null;
};

export type Booking = {
  id: string;
  boat_id: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  start_date: string;
  end_date: string;
  status: ApprovalStatus;
  usage_type: UsageType;
  usage_type_other: string | null;
  guests_count: number | null;
  sailing_area: string | null;
  departure_port: string | null;
  arrival_port: string | null;
  departure_time: string | null;
  arrival_time: string | null;
  price: number | null;
  notes: string | null;
  booking_reference: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type AppSettings = {
  id: boolean;
  company_logo_path: string | null;
  company_logo_position_x: number;
  company_logo_position_y: number;
  updated_at: string;
};

export type BoatEvent = {
  id: string;
  boat_id: string;
  title: string;
  event_date: string;
  created_by: string | null;
  created_at: string;
};

export type BookingLeg = {
  id: string;
  booking_id: string;
  boat_id: string;
  leg_number: number;
  destination: string | null;
  departure_port: string | null;
  arrival_port: string | null;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  created_at: string;
};

export type BookingGuest = {
  id: string;
  booking_id: string;
  boat_id: string;
  leg_id: string | null;
  name: string;
  passport_number: string | null;
  nationality: string | null;
  date_of_birth: string | null;
  photo_path: string | null;
  created_at: string;
};

export type FavoriteGuest = {
  id: string;
  boat_id: string;
  name: string;
  passport_number: string | null;
  nationality: string | null;
  date_of_birth: string | null;
  photo_path: string | null;
  created_at: string;
};

export type Expense = {
  id: string;
  boat_id: string;
  description: string;
  invoice_number: string | null;
  amount: number;
  category: ExpenseCategory | null;
  // Free text, only meaningful for a category with a picklist (currently
  // just "owner_trip" - see EXPENSE_SUBCATEGORIES_BY_CATEGORY, src/lib/labels.ts)
  // and null on every other category's row. See 0115_expense_subcategory.sql.
  subcategory: string | null;
  payment_method: PaymentMethod | null;
  paid_by: PaidByType;
  expense_date: string | null;
  receipt_path: string | null;
  photo_path: string | null;
  notes: string | null;
  is_warranty: boolean;
  status: ApprovalStatus;
  bank_statement_line_id: string | null;
  archived_at: string | null;
  // Payment plans: `is_payment_plan` marks the one top-level row that
  // represents a multi-payment plan (in progress or finished) - always
  // false on a normal expense and on every individual payment row.
  // `parent_expense_id` marks a payment row, pointing back at its plan's
  // top-level row - null on a normal expense and on the top-level row
  // itself. See supabase/migrations/0072_expense_payment_plans.sql.
  is_payment_plan: boolean;
  parent_expense_id: string | null;
  // Set once management marks a paid_by='management' expense as repaid -
  // see supabase/migrations/0073_mys_module.sql and src/lib/actions/mys.ts
  // (settleMysCharge). Null on every expense that isn't a MYS charge, and
  // on one that is but hasn't been repaid yet.
  mys_charge_settled_at: string | null;
  // Set once this expense has been combined into an invoice (see
  // createMysInvoiceFromDebts, 0081_mys_invoice_lines_and_vat.sql) -
  // excluded from the open-debts list on /mys/debts while set, cleared
  // back to null if that invoice is voided.
  mys_invoice_id: string | null;
  // Links this expense back to the recurring template it was confirmed
  // from (including the first occurrence that created the template) - null
  // on any expense that isn't part of a recurring series. See
  // supabase/migrations/0075_recurring_expenses.sql.
  recurring_template_id: string | null;
  // Only meaningful when paid_by='management' - whether this specific
  // charge should actually appear as a debt owed to MYS on /mys/debts, as
  // opposed to a routine operational cost MYS happened to cover that was
  // never meant to be billed back. See 0099_expense_bill_to_mys.sql.
  bill_to_mys: boolean;
  // Links this expense back to the recurring management-fee template it
  // was created from (see MysManagementFeeTemplate below) - null on every
  // expense that isn't one of these auto-generated fee charges.
  // See 0102_mys_management_fee_templates.sql.
  mys_management_fee_template_id: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

// A monthly-recurring "expense to suggest adding" - never auto-inserts a
// real expense on its own. See supabase/migrations/0075_recurring_expenses.sql
// and src/lib/actions/recurring-expenses.ts.
export type RecurringExpenseTemplate = {
  id: string;
  boat_id: string;
  description: string;
  invoice_number: string | null;
  amount: number;
  category: ExpenseCategory | null;
  payment_method: PaymentMethod | null;
  paid_by: PaidByType;
  is_warranty: boolean;
  notes: string | null;
  frequency: RecurrenceFrequency;
  day_of_month: number;
  next_due_date: string;
  // Optional - open-ended (recurs forever) when null. See
  // 0098_recurring_expense_frequency_end_date.sql.
  end_date: string | null;
  // Carried onto every expense confirmed from this template - see
  // Expense.bill_to_mys above. 0099_expense_bill_to_mys.sql.
  bill_to_mys: boolean;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ExpenseAttachmentKind = "receipt" | "photo";

export type ExpenseAttachment = {
  id: string;
  expense_id: string;
  boat_id: string;
  kind: ExpenseAttachmentKind;
  file_path: string;
  created_by: string | null;
  created_at: string;
};

export type BankStmtLineType = "expense" | "cash_withdrawal" | "income";

export type BankStatementLine = {
  id: string;
  boat_id: string;
  tx_date: string;
  description: string;
  amount: number;
  statement_order: number;
  line_type: BankStmtLineType;
  created_by: string | null;
  created_at: string;
};

export type BankStatementFile = {
  id: string;
  boat_id: string;
  file_path: string;
  file_name: string;
  uploaded_by: string | null;
  uploaded_at: string;
};

export type BudgetCategory = {
  boat_id: string;
  category: ExpenseCategory;
  amount: number;
  // Budget year; 0 = not tied to a year (separate budgets, see labels.ts).
  year: number;
  updated_at: string;
};

export type BudgetSubcategory = {
  id: string;
  boat_id: string;
  category: ExpenseCategory;
  name: string;
  amount: number;
  rate: number | null;
  duration: number | null;
  duration_unit: string | null;
  year: number;
  created_at: string;
};

export type BoatDocument = {
  id: string;
  boat_id: string;
  name: string;
  doc_type: DocumentType;
  file_path: string;
  expiry_date: string | null;
  last_checked_date: string | null;
  booking_id: string | null;
  income_id: string | null;
  notes: string | null;
  uploaded_by: string | null;
  status: ApprovalStatus;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  // The expiry_date she acknowledged as already being handled (not a plain
  // boolean) - the fleet-wide "Expiring soon" tile only suppresses this
  // document while expiry_ack_date still matches expiry_date above; editing
  // the document with a renewed date makes it reappear on its own. See
  // 0110_document_expiry_acknowledge.sql.
  expiry_ack_date: string | null;
  expiry_acknowledged_at: string | null;
};

export type Staff = {
  id: string;
  boat_id: string;
  name: string;
  position: string | null;
  date_of_birth: string | null;
  nationality: string | null;
  phone: string | null;
  start_date: string;
  salary: number | null;
  payment_method: PaymentMethod | null;
  resume_path: string | null;
  photo_path: string | null;
  id_number: string | null;
  id_document_path: string | null;
  status: ApprovalStatus;
  active: boolean;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

// Read-only, salary-masking view over `staff` - see migration 0005 for why
// this exists. Always read staff data through this, never the base table.
// Same shape as Staff; salary is simply null when the caller may not see it.
export type StaffVisible = Staff;

export type StaffIdDocument = {
  id: string;
  staff_id: string;
  boat_id: string;
  file_path: string;
  created_at: string;
};

// MYS office/management staff - not tied to any boat, so they don't fit
// `staff` (boat_id not null). See 0122_salaries.sql.
export type MysStaff = {
  id: string;
  name: string;
  position: string | null;
  nationality: string | null;
  phone: string | null;
  salary: number | null;
  payment_method: PaymentMethod | null;
  // See 0124_mys_staff_start_date.sql - boat crew already had this
  // (staff.start_date); office staff didn't.
  start_date: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// One row per staff member per worked month - "Salary stew- October" means
// October's work. Exactly one of staff_id/mys_staff_id is set. See
// 0122_salaries.sql for the full design (prorating, paid -> expense
// creation, cash/bank split).
export type SalaryPeriod = {
  id: string;
  staff_id: string | null;
  mys_staff_id: string | null;
  period_month: string;
  base_amount: number;
  full_month: boolean;
  days_worked: number | null;
  // The actual last working day she picked for a partial month - days_worked
  // is derived from this (its day-of-month number) rather than typed
  // directly. Null on a full month. See 0123_salary_period_left_date.sql.
  left_date: string | null;
  days_in_month: number | null;
  prorated_amount: number | null;
  bonus_amount: number | null;
  // What the "Extra" payment (bonus_amount) is for - a short reason she
  // types in alongside the amount. See 0127_salary_period_bonus_description.sql.
  bonus_description: string | null;
  cash_amount: number | null;
  bank_amount: number | null;
  notes: string | null;
  paid: boolean;
  paid_at: string | null;
  // Independent paid tracking for a split (cash + bank) period - null on
  // any non-split period, where `paid`/`paid_at` alone drive everything.
  // See 0128_salary_period_split_paid.sql.
  cash_paid_at: string | null;
  bank_paid_at: string | null;
  linked_cash_boat_expense_id: string | null;
  linked_bank_boat_expense_id: string | null;
  linked_cash_mys_expense_id: string | null;
  linked_bank_mys_expense_id: string | null;
  // What to deduct this month against the person's active loan (prefilled
  // in the UI from that loan's monthly_repayment, but editable per month).
  // linked_loan_repayment_id records which staff_loan_repayments row
  // marking this period paid created, mirroring linked_*_expense_id, so
  // unmarking paid can reverse it. See 0125_staff_loan_monthly_repayment.sql.
  loan_repayment_amount: number | null;
  linked_loan_repayment_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type StaffLoan = {
  id: string;
  staff_id: string | null;
  mys_staff_id: string | null;
  amount: number;
  loan_date: string;
  // The agreed fixed monthly deduction - null means no standing plan (e.g.
  // an older loan created before this existed, or one she's handling
  // manually). See 0125_staff_loan_monthly_repayment.sql.
  monthly_repayment: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type StaffLoanRepayment = {
  id: string;
  loan_id: string;
  amount: number;
  repaid_on: string;
  // Set only for a repayment auto-created by marking a salary period paid
  // (see markSalaryPeriodPaid) - null for one added manually from the
  // Loans panel. See 0125_staff_loan_monthly_repayment.sql.
  salary_period_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type Income = {
  id: string;
  boat_id: string;
  source: string;
  amount: number;
  income_date: string;
  type: IncomeType;
  status: ApprovalStatus;
  booking_id: string | null;
  bank_statement_line_id: string | null;
  archived_at: string | null;
  charter_code: string | null;
  embarkation_port: string | null;
  disembarkation_port: string | null;
  charter_end_date: string | null;
  gross_price: number | null;
  delivery_fee: number | null;
  redelivery_fee: number | null;
  apa: number | null;
  contract_document_id: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type CashTransaction = {
  id: string;
  boat_id: string;
  type: CashTxType;
  amount: number;
  tx_date: string;
  notes: string | null;
  status: ApprovalStatus;
  bank_statement_line_id: string | null;
  archived_at: string | null;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type BankBalance = {
  boat_id: string;
  balance: number;
  updated_at: string;
};

export type PushSubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
};

export type FinancialSnapshot = {
  totalExpenses: number;
  // Sum of expenseList's rows only - unpaidExpenseList (no payment method
  // set yet, so no money has actually moved) is kept out of it entirely,
  // since mixing it in only ever produces an unexplainable gap against the
  // bank/cash balances below. Optional - absent on a report issued before
  // this field existed, where every expense (paid or not) was still
  // lumped into totalExpenses/expenseList together; undefined reads as 0
  // there, same as an empty list.
  totalUnpaid?: number;
  totalIncome: number;
  net: number;
  cashWithdrawals: number;
  cashUsage: number;
  byCategory: { category: ExpenseCategory; sum: number }[];
  bankBalance: number;
  cashBalance: number;
  expenseList: {
    date: string;
    description: string;
    category: ExpenseCategory | null;
    paymentMethod: PaymentMethod | null;
    amount: number;
    // Raw storage paths, not signed URLs - a signed URL would go stale by
    // the time an issued report's stored snapshot is read back later, so
    // the URL itself is only ever resolved where the snapshot is rendered
    // (see report/page.tsx). Absent on a report issued before this field
    // existed - undefined reads the same as null there.
    receiptPath?: string | null;
    photoPath?: string | null;
  }[];
  // Same row shape as expenseList, for expenses with no payment method set
  // yet (see totalUnpaid above) - rendered as its own "Awaiting Payment"
  // section (finance/report/page.tsx), not mixed into the main Transactions
  // table. Optional for the same backward-compat reason as totalUnpaid.
  unpaidExpenseList?: {
    date: string;
    description: string;
    category: ExpenseCategory | null;
    paymentMethod: PaymentMethod | null;
    amount: number;
    receiptPath?: string | null;
    photoPath?: string | null;
  }[];
  budgetVsActual: { category: ExpenseCategory; budget: number; spentYtd: number }[];
  totalAnnualBudget: number;
  totalSpentYtd: number;
  transactionCount: number;
  monthly: { month: string; income: number; expenses: number }[];
  // Active recurring-expense templates whose next scheduled occurrence
  // falls after the report's own `to` date - planned spend that hasn't
  // happened yet, shown in its own "Upcoming / Planned Expenses" section,
  // never mixed into totalExpenses/expenseList (those are only ever money
  // already spent). A template due ON OR BEFORE `to` is deliberately
  // excluded here even if it hasn't been confirmed into a real expense yet
  // - from this report's point of view that occurrence belongs to the
  // period that already passed, not to "upcoming". Optional for the same
  // backward-compat reason as unpaidExpenseList - absent on a report
  // issued before this field existed.
  upcomingExpenseList?: {
    description: string;
    category: ExpenseCategory | null;
    date: string;
    amount: number;
  }[];
  totalUpcoming?: number;
  // The categories this snapshot was narrowed to, if any (empty/absent
  // means every category, same as no filter) - every expense-derived
  // figure above (totalExpenses, byCategory, budgetVsActual, the expense
  // lists, cashUsage) only ever reflects these categories once set; income
  // and the bank/cash balances stay the true, unfiltered account totals
  // regardless, since a category only ever describes an expense. Recorded
  // here (not just a transient page filter) so an issued/saved report
  // still shows what it was scoped to when read back later.
  categoryFilter?: ExpenseCategory[];
};

export type TechnicalSnapshot = {
  newIssues: number;
  resolvedThisMonth: number;
  stillOpen: number;
  issueList: { title: string; status: IssueOpStatus }[];
  docAlerts: { name: string; docType: DocumentType; expiryDate: string }[];
};

export type MichaliProvisionsBucket = "shopping" | "meat" | "drinks" | "fish";

// The frozen result of one MichaliPeriodReport calculator run (see
// src/lib/michali-period-report.ts for the pure computation) - stored as-is
// so a saved report never changes even if the underlying expenses it was
// built from are later edited. Deliberately its own table/type rather than
// a third ReportType variant - the shape has nothing in common with
// FinancialSnapshot/TechnicalSnapshot and this feature is MICHALI-only.
export type MichaliPeriodReportSnapshot = {
  cabinCount: number;
  fuel: { liters: number; pricePerLiter: number; total: number };
  boatService: { laundry: number; service: number; transfers: number; toiletries: number; total: number };
  provisions: {
    total: number;
    buckets: Record<MichaliProvisionsBucket, number>;
    unassigned: number;
    lines: { description: string; amount: number; bucket: MichaliProvisionsBucket | null }[];
  };
  docking: { total: number; lines: { description: string; amount: number }[] };
  grandTotal: number;
  perCabin: number | null;
};

export type MichaliPeriodReport = {
  id: string;
  boat_id: string;
  period_start: string | null;
  period_end: string | null;
  snapshot: MichaliPeriodReportSnapshot;
  created_by: string | null;
  created_at: string;
};

export type Report = {
  id: string;
  boat_id: string;
  type: ReportType;
  month: string | null;
  period_start: string | null;
  period_end: string | null;
  snapshot: FinancialSnapshot | TechnicalSnapshot;
  issued_by: string | null;
  issued_at: string;
};

export type Technician = {
  id: string;
  name: string;
  contact_name: string | null;
  contact: string | null;
  phone: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

// A scheduled technician visit, shown on the fleet-wide /technical calendar
// and - filtered to the relevant boat(s), in gray - on each boat's own
// booking calendar. See supabase/migrations/0114_technician_visits.sql.
export type TechnicianVisitKind = "visit" | "shipyard";

export type TechnicianVisit = {
  id: string;
  technician_name: string;
  start_date: string;
  end_date: string;
  start_time: string | null;
  location: string | null;
  // See 0118_technician_visit_kind.sql - optional so a row read before that
  // migration is applied (where the column doesn't exist yet) is still valid.
  kind?: TechnicianVisitKind;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type TechnicianVisitBoat = {
  id: string;
  visit_id: string;
  boat_id: string;
};

// MYS module: the management company's own financials, separate from any
// single boat's own expenses/income/budget. See
// supabase/migrations/0073_mys_module.sql.
export type MysExpenseCategory = "salaries" | "taxes" | "bills" | "operational_supplies" | "boat_payment" | "boat_shows" | "travel" | "other";
export type MysInvoiceStatus = "draft" | "sent" | "paid" | "void" | "proforma";
export type MysAdHocChargeStatus = "unpaid" | "paid";

export type MysExpense = {
  id: string;
  // Nullable ("not decided yet") - same reasoning as the boat side
  // (0058_expense_category_optional.sql): a category isn't always obvious
  // right when a receipt is logged. See 0088_mys_expense_category_date_optional.sql.
  category: MysExpenseCategory | null;
  // Free-text picklist value, fixed per top-level category (taxes/bills) -
  // see MYS_SUBCATEGORIES_BY_CATEGORY in src/lib/labels.ts. Null for
  // salaries/boat_payment/other, which have no subcategory.
  subcategory: string | null;
  description: string;
  amount: number;
  // Nullable ("not decided yet"), same as category above and matching the
  // boat side's own expense_date (0021_expense_draft_warranty.sql).
  expense_date: string | null;
  payment_method: PaymentMethod | null;
  // "boat_payment" category only: which boat/client this was bought for
  // (same combined boats+mys_clients picker as MysIncome.client_name), the
  // markup percentage applied, and the resulting client_price - both
  // amount-derived, always computed server-side (never trusted from the
  // client). Null for every other category.
  client_name: string | null;
  markup_percent: number | null;
  client_price: number | null;
  // Set only when client_name matched a real fleet boat at creation time -
  // the mirrored expenses row on that boat's own ledger (final marked-up
  // amount, no payment_method, receipt withheld once a markup is applied).
  // See 0087_mys_expense_linked_boat_expense.sql.
  linked_expense_id: string | null;
  // The other half of that same match: set when client_name matched no
  // real fleet boat (a genuinely outside client) - the mirrored
  // mys_ad_hoc_charges row that put it on /mys/debts instead. Mutually
  // exclusive with linked_expense_id. See
  // 0090_mys_expense_linked_ad_hoc_charge.sql.
  linked_ad_hoc_charge_id: string | null;
  receipt_path: string | null;
  invoice_number: string | null;
  notes: string | null;
  // Bank reconciliation (see supabase/migrations/0078_mys_bank_reconciliation.sql
  // and src/lib/actions/mys-bank-statement.ts) - mirrors expenses.bank_statement_line_id
  // / expenses.archived_at, scoped to MysBankStatementLine instead of
  // BankStatementLine since MYS has no boat_id.
  bank_statement_line_id: string | null;
  archived_at: string | null;
  // Set once this row was confirmed from a due recurring template
  // suggestion (confirmMysRecurringExpense) rather than typed fresh - null
  // for every other row. See 0097_mys_expense_recurring_templates.sql.
  recurring_template_id: string | null;
  // Payment plan (installments) - see 0135_mys_expense_payment_plans.sql.
  // is_payment_plan marks the dateless header row that groups a plan;
  // parent_expense_id marks each individual payment row under it.
  is_payment_plan: boolean;
  parent_expense_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// A boat-side expense's own monthly-recurring suggestion (0075_recurring_expenses.sql),
// mirrored here for MYS's own expenses - same "suggest, never auto-insert"
// mechanism, just scoped to mys_expenses instead of a boat's expenses. See
// confirmMysRecurringExpense (src/lib/actions/mys-recurring-expenses.ts) and
// 0097_mys_expense_recurring_templates.sql.
export type MysExpenseRecurringTemplate = {
  id: string;
  category: MysExpenseCategory | null;
  subcategory: string | null;
  description: string;
  invoice_number: string | null;
  amount: number;
  payment_method: PaymentMethod | null;
  client_name: string | null;
  markup_percent: number | null;
  notes: string | null;
  frequency: RecurrenceFrequency;
  day_of_month: number;
  next_due_date: string;
  // Optional - open-ended (recurs forever) when null. See
  // 0098_recurring_expense_frequency_end_date.sql.
  end_date: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// One planned line of the MYS company budget (/mys/budget) - see
// 0143_mys_budget.sql. Annual total = amount x months.length.
export type MysBudgetLine = {
  id: string;
  year: number;
  category: MysExpenseCategory;
  subcategory: string | null;
  name: string;
  amount: number;
  months: number[];
  // boat_payment only: planned billing to the client per occurrence.
  client_amount: number | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// One expected-income line of the MYS company budget (/mys/budget) - see
// 0144_mys_budget_income.sql. Amounts exclude VAT; annual = amount x months.length.
export type MysBudgetIncomeKind = "management_fee" | "storage" | "commission" | "other" | "casual_client";
export type MysBudgetIncomeLine = {
  id: string;
  year: number;
  kind: MysBudgetIncomeKind;
  name: string;
  amount: number;
  months: number[];
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// Mirrors BankStatementLine/BankStatementFile (above) minus boat_id - MYS's
// own bank statement reconciliation, matched only against mys_expenses (see
// supabase/migrations/0078_mys_bank_reconciliation.sql).
export type MysBankStatementLine = {
  id: string;
  tx_date: string;
  description: string;
  amount: number;
  statement_order: number;
  line_type: BankStmtLineType;
  created_by: string | null;
  created_at: string;
};

export type MysBankStatementFile = {
  id: string;
  file_path: string;
  file_name: string;
  uploaded_by: string | null;
  uploaded_at: string;
};

export type MysIncome = {
  id: string;
  description: string;
  category: string | null;
  amount: number;
  income_date: string;
  client_name: string | null;
  payment_method: PaymentMethod | null;
  // invoice_issued is now derived server-side from invoice_path (see
  // createMysIncome/updateMysIncome) rather than a manually-checked box -
  // kept as its own column for rows marked issued before invoice_path
  // existed (0079_mys_income_invoice_upload.sql).
  invoice_issued: boolean;
  invoice_path: string | null;
  notes: string | null;
  // Set only when this row was auto-recorded by addMysInvoicePayment the
  // moment an mys_invoices row was fully paid - null for a manually-typed
  // row (the existing flow, untouched). See 0089_mys_income_from_invoice.sql.
  mys_invoice_id: string | null;
  // The other three /mys/debts row kinds she can link a manually-entered
  // income row to via linkMysIncomeToDebt - exactly one of these three (or
  // mys_invoice_id above) is ever set, never more than one.
  // See 0095_mys_income_linked_debt.sql.
  linked_expense_id: string | null;
  linked_ad_hoc_charge_id: string | null;
  linked_commission_id: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MysClient = {
  id: string;
  name: string;
  // Optional contact/billing reference (0092_mys_client_contact_details.sql) -
  // used to auto-fill an invoice's client_email/client_company_details when
  // this client is picked, and editable from /mys/clients. Renaming a client
  // there (updateMysClient) also propagates onto every existing
  // mys_expenses/mys_income/mys_ad_hoc_charges/mys_invoices row that used
  // the old name.
  email: string | null;
  phone: string | null;
  company_details: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type MysInvoice = {
  id: string;
  invoice_number: string;
  boat_id: string | null;
  client_name: string;
  client_email: string | null;
  // Free-text billing/company details for the invoice's recipient (name/
  // address/tax id/whatever's relevant, typed as-is - not structured
  // columns), shown on the generated invoice document alongside
  // client_name/client_email. See 0085_mys_invoice_client_company_details.sql.
  client_company_details: string | null;
  description: string;
  amount: number;
  // Sum of every mys_invoice_lines row's own vat_amount - 0 (its default)
  // for an invoice created by the plain single-line form, which never
  // writes any lines. See 0081_mys_invoice_lines_and_vat.sql.
  vat_amount: number;
  currency: string;
  status: MysInvoiceStatus;
  issued_date: string;
  due_date: string | null;
  paid_date: string | null;
  // The real invoice document she issues through her external accounting
  // software, uploaded so it can be viewed/downloaded here - same naming/
  // semantics as mys_income.invoice_path. See
  // 0083_mys_invoice_file_and_edit.sql.
  invoice_path: string | null;
  stripe_payment_link_id: string | null;
  stripe_payment_link_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// A single payment recorded against an invoice - an invoice can take
// several of these before it's paid in full (see addMysInvoicePayment,
// src/lib/actions/mys.ts, which flips the invoice's own status to 'paid'
// once they sum to its total). See 0084_mys_invoice_payments.sql.
export type MysInvoicePayment = {
  id: string;
  invoice_id: string;
  amount: number;
  paid_date: string;
  // See 0112_mys_invoice_payment_method.sql - matches the column
  // mys_debt_settlements already had. Optional for backward compat with a
  // payment row recorded before this column existed, where it reads
  // undefined the same as null.
  payment_method?: PaymentMethod | null;
  notes: string | null;
  // Set once this payment auto-records its own mys_income row (every
  // payment does now, partial or full) - lets an edit/delete of this
  // payment later keep that income row in sync. See
  // 0096_mys_settlement_income_link.sql.
  mys_income_id: string | null;
  created_by: string | null;
  created_at: string;
};

// One item billed on an invoice - only present for an invoice created by
// combining open MYS debts (createMysInvoiceFromDebts); the plain
// single-line invoice form never writes any of these. source_type/
// source_id trace a line back to the real expenses/mys_ad_hoc_charges row
// it was billed from - both null for a line with no such source.
export type MysInvoiceLineSourceType = "charge" | "ad_hoc";
export type MysInvoiceLine = {
  id: string;
  invoice_id: string;
  description: string;
  // quantity * unit_price = amount - always recomputed server-side from
  // these two, never trusted directly. A debt-combined line (source_type
  // set) always has quantity 1. See 0100_mys_invoice_line_quantity_price.sql.
  quantity: number;
  unit_price: number;
  // Discount (0-100) given on this line; `amount` is already the net figure after
  // it. Absent until 0141_mys_invoice_line_discount.sql is applied.
  discount_percent?: number;
  amount: number;
  vat_percent: number;
  vat_amount: number;
  source_type: MysInvoiceLineSourceType | null;
  source_id: string | null;
  // Null until she explicitly reorders (see mys-invoices-manager.tsx's edit
  // panel) - sorts after every explicit value, falling back to created_at.
  // See 0129_mys_invoice_line_sort_order.sql.
  sort_order: number | null;
  // A manually-typed line on a paid invoice that bills money received before
  // its cost exists yet - counts as client credit until linked to a debt.
  // See 0130_mys_invoice_line_is_advance.sql. Absent until that is applied.
  is_advance?: boolean;
  created_at: string;
};

export type MysAdHocCharge = {
  id: string;
  client_name: string;
  description: string;
  amount: number;
  charge_date: string;
  status: MysAdHocChargeStatus;
  paid_date: string | null;
  // Set once this charge has been combined into an invoice (see
  // createMysInvoiceFromDebts) - excluded from the open-debts list on
  // /mys/debts while set, cleared back to null if that invoice is voided.
  invoice_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// A single (possibly partial) payment recorded against a boat charge or
// ad-hoc charge debt row - mirrors MysInvoicePayment, but for the other two
// debt kinds on /mys/debts. Exactly one of expense_id/ad_hoc_charge_id is
// set. See addMysDebtSettlement (src/lib/actions/mys.ts), which flips the
// same settled markers (expenses.mys_charge_settled_at /
// mys_ad_hoc_charges.status) once these sum to the debt's full amount. See
// 0093_mys_debt_settlements.sql.
export type MysDebtSettlement = {
  id: string;
  expense_id: string | null;
  ad_hoc_charge_id: string | null;
  amount: number;
  paid_date: string;
  payment_method: PaymentMethod | null;
  notes: string | null;
  // Set once this settlement auto-records its own mys_income row (every
  // settlement does now, partial or full) - lets an edit/delete of this
  // settlement later keep that income row in sync. See
  // 0096_mys_settlement_income_link.sql.
  mys_income_id: string | null;
  created_by: string | null;
  created_at: string;
};

// A small, name-only pick list for the supplier field on the commission
// form - same shape/role as MysClient. See 0091_mys_supplier_commissions.sql.
export type MysSupplier = {
  id: string;
  name: string;
  created_by: string | null;
  created_at: string;
};

export type MysSupplierCommissionStatus = "draft" | "unpaid" | "paid";

// Commission she's owed from a supplier on an invoice they issued - see
// 0091_mys_supplier_commissions.sql for the draft->unpaid->paid lifecycle.
// commission_percent/commission_amount are always both stored, computed
// server-side from whichever one she actually typed (percent or a final
// amount) - never trusted as an already-agreeing pair from the client.
export type MysSupplierCommission = {
  id: string;
  supplier_name: string;
  invoice_date: string | null;
  invoice_amount: number;
  commission_percent: number;
  commission_amount: number;
  vat_percent: number | null;
  vat_amount: number;
  total_amount: number;
  status: MysSupplierCommissionStatus;
  paid_date: string | null;
  notes: string | null;
  // Legacy single-file slot for the invoice/receipt SHE issues to the
  // supplier - superseded by mys_supplier_commission_attachments' own
  // kind: "issued" rows (0105_mys_commission_invoice_attachments.sql),
  // which support more than one file. No longer written to; kept only so
  // any pre-migration row's original column value isn't lost. See
  // 0094_mys_commission_invoice_path.sql.
  commission_invoice_path: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// A single (possibly partial) payment recorded against a commission -
// mirrors MysInvoicePayment/MysDebtSettlement. See
// addMysSupplierCommissionPayment (src/lib/actions/mys-commissions.ts),
// which flips the commission's own status to 'paid' once these sum to its
// total_amount. See 0101_mys_commission_payments.sql.
export type MysCommissionPayment = {
  id: string;
  commission_id: string;
  amount: number;
  paid_date: string;
  payment_method: PaymentMethod | null;
  mys_income_id: string | null;
  created_by: string | null;
  created_at: string;
};

export type MysManagementFeeFrequency = "monthly" | "quarterly" | "yearly";

// One row per boat she bills a recurring management fee to - drives the
// due-today reminder popup on /mys (see src/lib/mys-management-fees.ts for
// the pure "is this due" date logic). See
// 0102_mys_management_fee_templates.sql for the full frequency/trigger_day/
// last_handled_period semantics.
export type MysManagementFeeTemplate = {
  id: string;
  boat_id: string;
  amount: number;
  // What this recurring charge is for ("Management fees", "Storage fees",
  // ...) - prefixed onto the generated description (see
  // computeDueManagementFee). A boat can have more than one template, one
  // per distinct charge_label (see 0107_mys_management_fee_charge_label.sql).
  charge_label: string;
  frequency: MysManagementFeeFrequency;
  // Fixed day-of-month trigger (e.g. MA BELLE's 10th) - null means "the
  // last calendar day of the month" instead. For 'quarterly' it is the day
  // of the month before the quarter starts (null = that month's last day,
  // i.e. Mar/Jun/Sep/Dec 31st/30th); for 'yearly' it goes with trigger_month.
  trigger_day: number | null;
  // Month (1-12) a 'yearly' template fires in, together with trigger_day.
  // Null for monthly/quarterly. See 0139_mys_management_fee_yearly.sql.
  trigger_month: number | null;
  // Earliest date a new charge of this rule can be scheduled ('YYYY-MM-DD');
  // null = no restriction. See 0140_mys_management_fee_start_date.sql.
  start_date: string | null;
  // 'YYYY-MM' (monthly), 'YYYY-Q#' (quarterly) or 'YYYY' (yearly) - the most recent period
  // this template's charge was created or explicitly skipped for. Null
  // until the first time it's ever handled.
  last_handled_period: string | null;
  active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

// Every uploaded file for one commission - the supplier's own invoice(s)
// ("supplier") and the invoice she herself issues to the supplier
// ("issued") share this same one-to-many table, distinguished by kind,
// rather than "issued" living in its own single-path column. See
// 0105_mys_commission_invoice_attachments.sql.
export type MysSupplierCommissionAttachment = {
  id: string;
  commission_id: string;
  file_path: string;
  kind: "supplier" | "issued";
  created_by: string | null;
  created_at: string;
};

// The invoice(s) she issued the client for an ad-hoc (non-fleet-boat) debt
// charge - same one-to-many shape as MysSupplierCommissionAttachment above.
export type MysAdHocChargeAttachment = {
  id: string;
  ad_hoc_charge_id: string;
  file_path: string;
  created_by: string | null;
  created_at: string;
};

// The receipt(s)/invoice(s) attached to a MYS expense - same one-to-many
// shape as MysAdHocChargeAttachment above. mys_expenses.receipt_path stays
// as the legacy single-file column (see 0109_mys_expense_attachments.sql).
export type MysExpenseAttachment = {
  id: string;
  mys_expense_id: string;
  file_path: string;
  created_by: string | null;
  created_at: string;
};

// The invoice(s) attached to a MYS income row - same one-to-many shape as
// MysExpenseAttachment above. mys_income.invoice_path stays as the legacy
// single-file column. See 0113_mys_income_attachments.sql.
export type MysIncomeAttachment = {
  id: string;
  mys_income_id: string;
  file_path: string;
  created_by: string | null;
  created_at: string;
};

type NoRelationships = { Relationships: [] };

export type Database = {
  public: {
    Tables: {
      profiles: { Row: Profile; Insert: Partial<Profile>; Update: Partial<Profile> } & NoRelationships;
      boats: { Row: Boat; Insert: Partial<Boat>; Update: Partial<Boat> } & NoRelationships;
      technicians: { Row: Technician; Insert: Partial<Technician>; Update: Partial<Technician> } & NoRelationships;
      technician_visits: {
        Row: TechnicianVisit;
        Insert: Partial<TechnicianVisit>;
        Update: Partial<TechnicianVisit>;
      } & NoRelationships;
      technician_visit_boats: {
        Row: TechnicianVisitBoat;
        Insert: Partial<TechnicianVisitBoat>;
        Update: Partial<TechnicianVisitBoat>;
      } & NoRelationships;
      issues: { Row: Issue; Insert: Partial<Issue>; Update: Partial<Issue> } & NoRelationships;
      issue_attachments: {
        Row: IssueAttachment;
        Insert: Partial<IssueAttachment>;
        Update: Partial<IssueAttachment>;
      } & NoRelationships;
      technical_specs: {
        Row: TechnicalSpec;
        Insert: Partial<TechnicalSpec>;
        Update: Partial<TechnicalSpec>;
      } & NoRelationships;
      boat_inventory_items: {
        Row: BoatInventoryItem;
        Insert: Partial<BoatInventoryItem>;
        Update: Partial<BoatInventoryItem>;
      } & NoRelationships;
      boat_inventory_item_photos: {
        Row: BoatInventoryItemPhoto;
        Insert: Partial<BoatInventoryItemPhoto>;
        Update: Partial<BoatInventoryItemPhoto>;
      } & NoRelationships;
      demo_page_views: {
        Row: DemoPageView;
        Insert: Partial<DemoPageView>;
        Update: Partial<DemoPageView>;
      } & NoRelationships;
      weekly_engine_reports: {
        Row: WeeklyEngineReport;
        Insert: Partial<WeeklyEngineReport>;
        Update: Partial<WeeklyEngineReport>;
      } & NoRelationships;
      weekly_engine_report_entries: {
        Row: WeeklyEngineReportEntry;
        Insert: Partial<WeeklyEngineReportEntry>;
        Update: Partial<WeeklyEngineReportEntry>;
      } & NoRelationships;
      bookings: { Row: Booking; Insert: Partial<Booking>; Update: Partial<Booking> } & NoRelationships;
      boat_events: { Row: BoatEvent; Insert: Partial<BoatEvent>; Update: Partial<BoatEvent> } & NoRelationships;
      app_settings: { Row: AppSettings; Insert: Partial<AppSettings>; Update: Partial<AppSettings> } & NoRelationships;
      booking_guests: {
        Row: BookingGuest;
        Insert: Partial<BookingGuest>;
        Update: Partial<BookingGuest>;
      } & NoRelationships;
      booking_legs: {
        Row: BookingLeg;
        Insert: Partial<BookingLeg>;
        Update: Partial<BookingLeg>;
      } & NoRelationships;
      favorite_guests: {
        Row: FavoriteGuest;
        Insert: Partial<FavoriteGuest>;
        Update: Partial<FavoriteGuest>;
      } & NoRelationships;
      expenses: { Row: Expense; Insert: Partial<Expense>; Update: Partial<Expense> } & NoRelationships;
      expense_attachments: {
        Row: ExpenseAttachment;
        Insert: Partial<ExpenseAttachment>;
        Update: Partial<ExpenseAttachment>;
      } & NoRelationships;
      expense_recurring_templates: {
        Row: RecurringExpenseTemplate;
        Insert: Partial<RecurringExpenseTemplate>;
        Update: Partial<RecurringExpenseTemplate>;
      } & NoRelationships;
      bank_statement_lines: {
        Row: BankStatementLine;
        Insert: Partial<BankStatementLine>;
        Update: Partial<BankStatementLine>;
      } & NoRelationships;
      bank_statement_files: {
        Row: BankStatementFile;
        Insert: Partial<BankStatementFile>;
        Update: Partial<BankStatementFile>;
      } & NoRelationships;
      mys_bank_statement_lines: {
        Row: MysBankStatementLine;
        Insert: Partial<MysBankStatementLine>;
        Update: Partial<MysBankStatementLine>;
      } & NoRelationships;
      mys_bank_statement_files: {
        Row: MysBankStatementFile;
        Insert: Partial<MysBankStatementFile>;
        Update: Partial<MysBankStatementFile>;
      } & NoRelationships;
      budget_categories: {
        Row: BudgetCategory;
        Insert: Partial<BudgetCategory>;
        Update: Partial<BudgetCategory>;
      } & NoRelationships;
      budget_subcategories: {
        Row: BudgetSubcategory;
        Insert: Partial<BudgetSubcategory>;
        Update: Partial<BudgetSubcategory>;
      } & NoRelationships;
      documents: {
        Row: BoatDocument;
        Insert: Partial<BoatDocument>;
        Update: Partial<BoatDocument>;
      } & NoRelationships;
      staff: { Row: Staff; Insert: Partial<Staff>; Update: Partial<Staff> } & NoRelationships;
      mys_staff: { Row: MysStaff; Insert: Partial<MysStaff>; Update: Partial<MysStaff> } & NoRelationships;
      salary_periods: { Row: SalaryPeriod; Insert: Partial<SalaryPeriod>; Update: Partial<SalaryPeriod> } & NoRelationships;
      staff_loans: { Row: StaffLoan; Insert: Partial<StaffLoan>; Update: Partial<StaffLoan> } & NoRelationships;
      staff_loan_repayments: {
        Row: StaffLoanRepayment;
        Insert: Partial<StaffLoanRepayment>;
        Update: Partial<StaffLoanRepayment>;
      } & NoRelationships;
      staff_id_documents: {
        Row: StaffIdDocument;
        Insert: Partial<StaffIdDocument>;
        Update: Partial<StaffIdDocument>;
      } & NoRelationships;
      incomes: { Row: Income; Insert: Partial<Income>; Update: Partial<Income> } & NoRelationships;
      cash_transactions: {
        Row: CashTransaction;
        Insert: Partial<CashTransaction>;
        Update: Partial<CashTransaction>;
      } & NoRelationships;
      bank_balances: { Row: BankBalance; Insert: Partial<BankBalance>; Update: Partial<BankBalance> } & NoRelationships;
      push_subscriptions: {
        Row: PushSubscriptionRow;
        Insert: Partial<PushSubscriptionRow>;
        Update: Partial<PushSubscriptionRow>;
      } & NoRelationships;
      catalog_photos: {
        Row: CatalogPhoto;
        Insert: Partial<CatalogPhoto>;
        Update: Partial<CatalogPhoto>;
      } & NoRelationships;
      boat_gallery_photos: {
        Row: BoatGalleryPhoto;
        Insert: Partial<BoatGalleryPhoto>;
        Update: Partial<BoatGalleryPhoto>;
      } & NoRelationships;
      shopping_lists: {
        Row: ShoppingList;
        Insert: Partial<ShoppingList>;
        Update: Partial<ShoppingList>;
      } & NoRelationships;
      shopping_list_items: {
        Row: ShoppingListItem;
        Insert: Partial<ShoppingListItem>;
        Update: Partial<ShoppingListItem>;
      } & NoRelationships;
      transfer_requests: {
        Row: TransferRequest;
        Insert: Partial<TransferRequest>;
        Update: Partial<TransferRequest>;
      } & NoRelationships;
      reports: { Row: Report; Insert: Partial<Report>; Update: Partial<Report> } & NoRelationships;
      michali_period_reports: {
        Row: MichaliPeriodReport;
        Insert: Partial<MichaliPeriodReport>;
        Update: Partial<MichaliPeriodReport>;
      } & NoRelationships;
      mys_expenses: { Row: MysExpense; Insert: Partial<MysExpense>; Update: Partial<MysExpense> } & NoRelationships;
      mys_expense_recurring_templates: {
        Row: MysExpenseRecurringTemplate;
        Insert: Partial<MysExpenseRecurringTemplate>;
        Update: Partial<MysExpenseRecurringTemplate>;
      } & NoRelationships;
      mys_budget_income_lines: { Row: MysBudgetIncomeLine; Insert: Partial<MysBudgetIncomeLine>; Update: Partial<MysBudgetIncomeLine> } & NoRelationships;
      mys_budget_lines: { Row: MysBudgetLine; Insert: Partial<MysBudgetLine>; Update: Partial<MysBudgetLine> } & NoRelationships;
      mys_income: { Row: MysIncome; Insert: Partial<MysIncome>; Update: Partial<MysIncome> } & NoRelationships;
      mys_clients: { Row: MysClient; Insert: Partial<MysClient>; Update: Partial<MysClient> } & NoRelationships;
      mys_invoices: { Row: MysInvoice; Insert: Partial<MysInvoice>; Update: Partial<MysInvoice> } & NoRelationships;
      mys_invoice_lines: {
        Row: MysInvoiceLine;
        Insert: Partial<MysInvoiceLine>;
        Update: Partial<MysInvoiceLine>;
      } & NoRelationships;
      mys_invoice_payments: {
        Row: MysInvoicePayment;
        Insert: Partial<MysInvoicePayment>;
        Update: Partial<MysInvoicePayment>;
      } & NoRelationships;
      mys_ad_hoc_charges: {
        Row: MysAdHocCharge;
        Insert: Partial<MysAdHocCharge>;
        Update: Partial<MysAdHocCharge>;
      } & NoRelationships;
      mys_debt_settlements: {
        Row: MysDebtSettlement;
        Insert: Partial<MysDebtSettlement>;
        Update: Partial<MysDebtSettlement>;
      } & NoRelationships;
      mys_suppliers: { Row: MysSupplier; Insert: Partial<MysSupplier>; Update: Partial<MysSupplier> } & NoRelationships;
      mys_supplier_commissions: {
        Row: MysSupplierCommission;
        Insert: Partial<MysSupplierCommission>;
        Update: Partial<MysSupplierCommission>;
      } & NoRelationships;
      mys_commission_payments: {
        Row: MysCommissionPayment;
        Insert: Partial<MysCommissionPayment>;
        Update: Partial<MysCommissionPayment>;
      } & NoRelationships;
      mys_management_fee_templates: {
        Row: MysManagementFeeTemplate;
        Insert: Partial<MysManagementFeeTemplate>;
        Update: Partial<MysManagementFeeTemplate>;
      } & NoRelationships;
      mys_supplier_commission_attachments: {
        Row: MysSupplierCommissionAttachment;
        Insert: Partial<MysSupplierCommissionAttachment>;
        Update: Partial<MysSupplierCommissionAttachment>;
      } & NoRelationships;
      mys_ad_hoc_charge_attachments: {
        Row: MysAdHocChargeAttachment;
        Insert: Partial<MysAdHocChargeAttachment>;
        Update: Partial<MysAdHocChargeAttachment>;
      } & NoRelationships;
      mys_expense_attachments: {
        Row: MysExpenseAttachment;
        Insert: Partial<MysExpenseAttachment>;
        Update: Partial<MysExpenseAttachment>;
      } & NoRelationships;
      mys_income_attachments: {
        Row: MysIncomeAttachment;
        Insert: Partial<MysIncomeAttachment>;
        Update: Partial<MysIncomeAttachment>;
      } & NoRelationships;
    };
    Views: {
      staff_visible: { Row: StaffVisible } & NoRelationships;
    };
    Functions: {
      apply_cash_withdrawal: {
        Args: { p_boat_id: string; p_amount: number };
        Returns: undefined;
      };
    };
    Enums: {
      user_role: UserRole;
      boat_status: BoatStatus;
      document_type: DocumentType;
      approval_status: ApprovalStatus;
      expense_category: ExpenseCategory;
      payment_method: PaymentMethod;
      paid_by_type: PaidByType;
      issue_classification: IssueClassification;
      issue_area: IssueArea;
      issue_op_status: IssueOpStatus;
      technical_spec_category: TechnicalSpecCategory;
      boat_inventory_category: BoatInventoryCategory;
      usage_type: UsageType;
      income_type: IncomeType;
      cash_tx_type: CashTxType;
      boat_type: BoatType;
      shopping_unit: ShoppingUnit;
      transfer_vehicle: TransferVehicle;
      report_type: ReportType;
      mys_expense_category: MysExpenseCategory;
      mys_invoice_status: MysInvoiceStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};
