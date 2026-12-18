import type {
  BoatInventoryCategory,
  BoatType,
  CashTxType,
  ExpenseCategory,
  IssueArea,
  IssueClassification,
  IssueOpStatus,
  MysExpenseCategory,
  PaidByType,
  PaymentMethod,
  ShoppingUnit,
  TechnicalSpecCategory,
  TransferVehicle,
  UsageType,
} from "@/lib/types/database";
import type { Locale } from "@/lib/i18n/dictionaries";
import { translate } from "@/lib/i18n/translate";

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "diesel",
  "docking_out",
  "base_docking",
  "electricity_water",
  "capital_expenses",
  "formalities",
  "laundry_cleaning",
  "provisions",
  "repairs",
  "services",
  "crew",
  "management",
  "lpg",
  "wifi_phone",
  "underway_expenses",
  "owner_trip",
  "company",
  "crew_food",
  "boat_show",
  "project_boat_cost",
  "project",
  "project_2027",
  "bank_fees",
  "other",
  "blue_water",
];

// Categories that carry their OWN budget, kept out of the boat's annual
// budget everywhere it is totalled (the budget page, the boat dashboard, the
// reports) - the expenses themselves still count as real spend.
export const SEPARATE_BUDGET_CATEGORIES: ExpenseCategory[] = ["project_2027"];
// Budget rows (budget_categories / budget_subcategories) carry a `year`; a
// separate-budget category isn't tied to one, so its rows use this sentinel.
export const SEPARATE_BUDGET_YEAR = 0;
export const isSeparateBudgetCategory = (c: string | null | undefined) => SEPARATE_BUDGET_CATEGORIES.some((x) => x === c);

// Boat shows are a commercial/charter-marketing expense, not something a
// privately owned boat incurs - hide the category for private boats.
// The two "project" categories only make sense for Lulu, so they're hidden
// everywhere else. "blue_water" (Nea Peramos "Blue Water" marina mooring
// fees) only makes sense for Stephanie.
//
// When a locale is given, the result is sorted alphabetically by that
// locale's own label text (not by the fixed English key order above) - every
// category dropdown/list in the app reads off this same function, so this is
// the one place that needs to sort for all of them to show categories in a
// findable, alphabetical order instead of the arbitrary grouping the keys
// happen to be declared in. Omit locale only for a context with no viewer to
// sort for (e.g. generating an immutable report snapshot).
export function getExpenseCategories(boatType?: BoatType, boatName?: string, locale?: Locale): ExpenseCategory[] {
  const filtered = EXPENSE_CATEGORIES.filter((c) => {
    if (c === "boat_show" && boatType === "private") return false;
    if (c === "owner_trip" && boatType === "private") return false;
    if ((c === "project_boat_cost" || c === "project") && boatName !== "לולו") return false;
    if (c === "project_2027" && boatName?.trim().toLowerCase() !== "mintu") return false;
    // MINTU does not use the "company" and "bank fees" categories...
    if ((c === "company" || c === "bank_fees") && boatName?.trim().toLowerCase() === "mintu") return false;
    // ...nor "electricity & water" and "LPG".
    if ((c === "electricity_water" || c === "lpg") && boatName?.trim().toLowerCase() === "mintu") return false;
    if (c === "blue_water" && boatName?.trim().toLowerCase() !== "stephanie") return false;
    return true;
  });
  if (!locale) return filtered;
  const labels = getCategoryLabels(locale);
  return [...filtered].sort((a, b) => labels[a].localeCompare(labels[b], locale));
}

// Stable per-category colors for charts (pie/donut, bar comparisons) so a
// given category always renders the same color regardless of sort order.
// A pastel palette in a single fixed hue order (never cycled) - generated in
// OKLCH (even hue spacing, alternating lightness/chroma for adjacent
// contrast) and validated for lightness band, chroma floor, and CVD
// separation so no two categories read as the same shade.
export const EXPENSE_CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  diesel: "#D86E67",
  docking_out: "#EC9475",
  base_docking: "#CF7A34",
  electricity_water: "#DBA156",
  capital_expenses: "#B58C00",
  formalities: "#BBB155",
  laundry_cleaning: "#8A9D2F",
  provisions: "#8FBE72",
  repairs: "#4BA965",
  services: "#5CC59D",
  crew: "#00AC98",
  management: "#38C4C7",
  lpg: "#00A6C3",
  wifi_phone: "#52BCE7",
  underway_expenses: "#3B99DE",
  owner_trip: "#82AFF7",
  company: "#7B89E4",
  crew_food: "#AEA1F1",
  boat_show: "#A87AD2",
  project_boat_cost: "#D195D9",
  project: "#C66FAF",
  project_2027: "#9C5FB5",
  bank_fees: "#E78FB3",
  other: "#D66C80",
  blue_water: "#60AAF3",
};

export function getCategoryColors(): Record<ExpenseCategory, string> {
  return EXPENSE_CATEGORY_COLORS;
}

// Moss under 30% used, brass up to 70%, amber up to (not including) 100% -
// approaching the budget but not over it yet - coral only once actually at
// or over 100%. Shared by budget cards, the budget health bars, the budget
// status table, and the period report's annual budget-vs-actual table, per
// her explicit call: "approaching full" was previously lumped in with
// "over budget" under the same red, which read as more alarming than it
// actually was. Literal hex, matching the --color-fleet-* tokens in
// globals.css, since these feed inline backgroundColor styles for
// percentage-width bars rather than a Tailwind class.
export function budgetColor(pctUsed: number) {
  if (pctUsed <= 30) return "#78bb7a";
  if (pctUsed <= 70) return "#4c6585";
  if (pctUsed < 100) return "#b9b750";
  return "#c98787";
}

export function getCategoryLabels(locale: Locale): Record<ExpenseCategory, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    diesel: t("cat_diesel"),
    docking_out: t("cat_docking_out"),
    base_docking: t("cat_base_docking"),
    electricity_water: t("cat_electricity_water"),
    capital_expenses: t("cat_capital_expenses"),
    formalities: t("cat_formalities"),
    laundry_cleaning: t("cat_laundry_cleaning"),
    provisions: t("cat_provisions"),
    repairs: t("cat_repairs"),
    services: t("cat_services"),
    crew: t("cat_crew"),
    management: t("cat_management"),
    lpg: t("cat_lpg"),
    wifi_phone: t("cat_wifi_phone"),
    underway_expenses: t("cat_underway_expenses"),
    owner_trip: t("cat_owner_trip"),
    company: t("cat_company"),
    crew_food: t("cat_crew_food"),
    boat_show: t("cat_boat_show"),
    project_boat_cost: t("cat_project_boat_cost"),
    project: t("cat_project"),
    project_2027: t("cat_project_2027"),
    bank_fees: t("cat_bank_fees"),
    other: t("cat_other"),
    blue_water: t("cat_blue_water"),
  };
}

// Same shape as MYS_SUBCATEGORIES_BY_CATEGORY below (free text, stored in
// expenses.subcategory - see 0115_expense_subcategory.sql - no enum/FK),
// just for a boat's own expenses instead of MYS's. Only "owner_trip" has a
// picklist so far, taken directly from a Seazone APA report's own expense
// subcategories (requested so an owner-trip expense can be classified the
// same granular way a charter APA one already is) - every other category
// has none, same as most MYS categories having none.
export const EXPENSE_SUBCATEGORIES_BY_CATEGORY: Partial<Record<ExpenseCategory, string[]>> = {
  owner_trip: ["guest_f_and_b", "fuel", "marina_berth", "guest_transportation", "guest_other"],
};

export function getExpenseSubcategoryLabels(locale: Locale): Record<string, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    guest_f_and_b: t("expense_subcat_guest_f_and_b"),
    fuel: t("expense_subcat_fuel"),
    marina_berth: t("expense_subcat_marina_berth"),
    guest_transportation: t("expense_subcat_guest_transportation"),
    guest_other: t("expense_subcat_guest_other"),
  };
}

// For the Owner Trip report's subcategory pie (owner-trip-report-document.tsx) -
// 5 values picked from the same app-wide EXPENSE_CATEGORY_COLORS palette
// above (not a new color system), re-validated as a standalone 5-color set
// (scripts/validate_palette.js from the dataviz skill - CVD separation,
// normal-vision floor, lightness band all pass together as a group, which
// isn't guaranteed just by each value being a valid color elsewhere).
export const OWNER_TRIP_SUBCATEGORY_COLORS: Record<string, string> = {
  guest_f_and_b: "#D86E67",
  fuel: "#BBB155",
  marina_berth: "#00AC98",
  guest_transportation: "#82AFF7",
  guest_other: "#E78FB3",
};

export const PAYMENT_METHODS: PaymentMethod[] = ["bank_transfer", "card", "cash", "other"];

// Sums a list of rows into a fixed-order breakdown by payment method - used
// by the MYS income/expenses pages' month/year summary tiles (moved here
// from the MYS dashboard, which now shows plain totals only). A row with no
// payment method set at all is skipped here rather than folded into
// "other" - "other" is its own distinct, explicitly-chosen value (see
// PaymentMethod/PAYMENT_METHODS), and both pages' own payment-method filter
// only ever matches a set value (never null) - folding null into "other"
// here made the breakdown bar show an "Other" segment that filtering by
// "Other" could never actually find, confirmed live via screenshot.
export function paymentMethodBreakdown<T extends { amount: number; payment_method: PaymentMethod | null }>(
  rows: T[]
): { method: PaymentMethod; amount: number }[] {
  const totals = new Map<PaymentMethod, number>();
  for (const r of rows) {
    if (!r.payment_method) continue;
    totals.set(r.payment_method, (totals.get(r.payment_method) ?? 0) + r.amount);
  }
  return PAYMENT_METHODS.map((method) => ({ method, amount: totals.get(method) ?? 0 }));
}

export function getPaymentLabels(locale: Locale): Record<PaymentMethod, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    bank_transfer: t("pay_bank_transfer"),
    card: t("pay_card"),
    cash: t("pay_cash"),
    other: t("pay_other"),
  };
}

// Fixed hue order matching PAYMENT_METHODS above, for the cash-vs-bank
// breakdown bar on the MYS dashboard (src/components/payment-method-breakdown-bar.tsx).
// Referenced as CSS custom properties (not hardcoded hex) so this stays
// exactly the app's own approved palette (see globals.css) rather than a
// separate color set invented just for this one breakdown.
export const PAYMENT_METHOD_COLORS: Record<PaymentMethod, string> = {
  bank_transfer: "var(--color-fleet-navy)",
  card: "var(--color-fleet-brass)",
  cash: "var(--color-fleet-moss)",
  other: "var(--color-fleet-amber)",
};

export function getPaidByLabels(locale: Locale): Record<PaidByType, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    crew: t("paid_by_crew"),
    management: t("paid_by_management"),
  };
}

export const MYS_EXPENSE_CATEGORIES: MysExpenseCategory[] = [
  "salaries",
  "taxes",
  "bills",
  "operational_supplies",
  "boat_payment",
  "boat_shows",
  "travel",
  "other",
];

export function getMysExpenseCategoryLabels(locale: Locale): Record<MysExpenseCategory, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    salaries: t("mys_cat_salaries"),
    taxes: t("mys_cat_taxes"),
    bills: t("mys_cat_bills"),
    operational_supplies: t("mys_cat_operational_supplies"),
    boat_payment: t("mys_cat_boat_payment"),
    boat_shows: t("mys_cat_boat_shows"),
    travel: t("mys_cat_travel"),
    other: t("mys_cat_other"),
  };
}

// Same fixed-hue-order pastel approach as EXPENSE_CATEGORY_COLORS, just a
// shorter palette for the module's own small category list.
// Referenced as CSS custom properties (the approved palette - see
// globals.css) rather than ad-hoc hex, same reasoning as
// PAYMENT_METHOD_COLORS above. 8 categories need more distinct swatches
// than the core 4 tokens provide, so each of navy/coral/moss/amber pairs
// with its own already-defined darker "-text" variant (also part of the
// approved palette, used elsewhere for WCAG-legible text-on-tint) to reach
// 8 without introducing any new color.
export const MYS_EXPENSE_CATEGORY_COLORS: Record<MysExpenseCategory, string> = {
  salaries: "var(--color-fleet-navy)",
  taxes: "var(--color-fleet-brass)",
  bills: "var(--color-fleet-coral)",
  operational_supplies: "var(--color-fleet-coral-text)",
  boat_payment: "var(--color-fleet-moss)",
  boat_shows: "var(--color-fleet-moss-text)",
  travel: "var(--color-fleet-amber)",
  other: "var(--color-fleet-amber-text)",
};

// Fixed picklist per top-level category, stored as free text in
// mys_expenses.subcategory (see 0076_mys_expense_categories_and_boat_payment.sql)
// rather than its own enum - salaries/boat_payment/other have no subcategory.
// Bills stays the recurring fixed-cost utilities; operational_supplies is
// general operational purchases (some, like cleaning supplies, happen to be
// used on boats too, but this is still an MYS-level purchase, not a
// specific boat's own expense).
export const MYS_SUBCATEGORIES_BY_CATEGORY: Partial<Record<MysExpenseCategory, string[]>> = {
  taxes: ["social_insurance", "vat", "company_tax", "income_tax"],
  bills: ["electricity", "water", "rent", "phone", "it_digital"],
  operational_supplies: ["fuel", "car", "cleaning", "tools", "office_supplies", "toll_roads"],
};

export function getMysSubcategoryLabels(locale: Locale): Record<string, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    social_insurance: t("mys_subcat_social_insurance"),
    vat: t("mys_subcat_vat"),
    company_tax: t("mys_subcat_company_tax"),
    income_tax: t("mys_subcat_income_tax"),
    electricity: t("mys_subcat_electricity"),
    water: t("mys_subcat_water"),
    rent: t("mys_subcat_rent"),
    phone: t("mys_subcat_phone"),
    it_digital: t("mys_subcat_it_digital"),
    fuel: t("mys_subcat_fuel"),
    car: t("mys_subcat_car"),
    cleaning: t("mys_subcat_cleaning"),
    tools: t("mys_subcat_tools"),
    office_supplies: t("mys_subcat_office_supplies"),
    toll_roads: t("mys_subcat_toll_roads"),
  };
}

// Preset markup percentages offered as quick-pick chips on the "boat
// payment" category's client-price calculator - alongside a free-typed
// custom percentage, per the exact behavior requested.
export const MYS_MARKUP_PRESET_PERCENTAGES = [5, 10, 15, 20, 25, 30];

export function getCashTxLabels(locale: Locale): Record<CashTxType, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    withdrawal: t("withdrawal"),
    received: t("cash_received_label"),
  };
}

// Both remaining cash transaction types (withdrawal, received) add to the
// cash box - kept as a function since call sites key display sign off it.
export function isCashInflow(_type: CashTxType) {
  return true;
}

// "Warranty" is no longer a selectable classification - it's now the
// standalone is_warranty flag (checkbox), same shape as expenses. Stays out
// of this list but stays in the labels map below so older issues that were
// classified as warranty keep displaying correctly.
export const CLASSIFICATIONS: IssueClassification[] = ["capital", "maintenance", "repair", "service"];

export function getClassificationLabels(locale: Locale): Record<IssueClassification, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    capital: t("classif_capital"),
    maintenance: t("classif_maintenance"),
    repair: t("classif_repair"),
    service: t("classif_service"),
    warranty: t("classif_warranty"),
  };
}

// classification is free text now (a preset or custom "Other" entry) -
// shows the known translated label for a preset value, or the raw custom
// text as-is for anything else.
export function classificationDisplayLabel(locale: Locale, value: string): string {
  const labels = getClassificationLabels(locale) as Record<string, string>;
  return labels[value] ?? value;
}

// "Machine" replaces Engine/Watermaker/Air conditioner as the selectable
// option going forward - those three stay in getTechnicalSpecCategoryLabels
// below (not in this list) purely so older items keep displaying correctly.
export const TECHNICAL_SPEC_CATEGORIES: TechnicalSpecCategory[] = ["machine", "safety", "other"];

export function getTechnicalSpecCategoryLabels(locale: Locale): Record<TechnicalSpecCategory, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    engine: t("spec_cat_engine"),
    watermaker: t("spec_cat_watermaker"),
    air_conditioner: t("spec_cat_air_conditioner"),
    safety: t("spec_cat_safety"),
    machine: t("spec_cat_machine"),
    other: t("spec_cat_other"),
  };
}

export const BOAT_INVENTORY_CATEGORIES: BoatInventoryCategory[] = [
  "storage",
  "galley",
  "deck",
  "water_toys",
  "interior",
  "engine_room",
  "spare_parts",
  "other",
];

export function getBoatInventoryCategoryLabels(locale: Locale): Record<BoatInventoryCategory, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    storage: t("inv_cat_storage"),
    galley: t("inv_cat_galley"),
    deck: t("inv_cat_deck"),
    water_toys: t("inv_cat_water_toys"),
    interior: t("inv_cat_interior"),
    engine_room: t("inv_cat_engine_room"),
    spare_parts: t("inv_cat_spare_parts"),
    other: t("inv_cat_other"),
  };
}

export const AREAS: IssueArea[] = ["interior", "exterior", "technical", "equipment"];

// Location options offered for the issue form, dependent on the selected
// area - source: technical_project_manager_areas_lowercase.xlsx.
export const LOCATIONS_BY_AREA: Record<IssueArea, string[]> = {
  interior: [
    "aft stbd", "all cabins", "all interior", "cockpit", "equipment", "fwd stbd", "hull port", "hull stbd",
    "master cabin", "port aft", "port crew cabin", "saloon", "saloon/galley", "stbd crew cabin",
  ],
  exterior: [
    "bow", "cockpit", "deck", "drydock", "equipment", "flybridge", "fwd saloon", "hull", "hull & deck",
    "hull port", "hull stbd", "kanvas", "kanvas/sails", "watersports",
  ],
  technical: [
    "dinghy", "electric", "electronic", "engine", "flybridge", "general", "hull", "hull port", "hull stbd",
    "inox", "kanvas/sails", "machinery", "water system", "wood", "drydock",
  ],
  equipment: ["safety", "watersports"],
};

export function getAreaLabels(locale: Locale): Record<IssueArea, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    interior: t("area_interior"),
    exterior: t("area_exterior"),
    technical: t("area_technical"),
    equipment: t("area_equipment"),
  };
}

// area is free text now (a preset or custom "Other" entry) - shows the
// known translated label for a preset value, or the raw custom text as-is.
export function areaDisplayLabel(locale: Locale, value: string): string {
  const labels = getAreaLabels(locale) as Record<string, string>;
  return labels[value] ?? value;
}

export function getOpStatusLabels(locale: Locale): Record<IssueOpStatus, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    not_started: t("status_not_started"),
    pending: t("status_pending"),
    awaiting_owner_approval: t("status_awaiting_owner_approval"),
    shipyard: t("status_shipyard"),
    in_progress: t("status_in_progress"),
    completed: t("status_completed"),
    cancelled: t("status_cancelled"),
  };
}

// "not_started" is retired as a status a user can pick or land on - new
// issues start at "pending" (see 0060_issue_not_started_removed.sql) and
// the cycle button never produces it. Kept out of this list (rather than
// out of IssueOpStatus/getOpStatusLabels/OP_STATUS_COLORS entirely) so any
// pre-existing row still somehow carrying the old value keeps rendering a
// real label/color instead of crashing.
export const SELECTABLE_OP_STATUSES: IssueOpStatus[] = ["pending", "awaiting_owner_approval", "in_progress", "shipyard", "completed", "cancelled"];

// Same red/orange/green/gray family already used for trip status in the
// booking calendar/list (fleet-coral, TRIP_UPCOMING_COLOR, fleet-moss,
// fleet-ink) - not_started and pending share the same "not yet worked on"
// red, since neither is meaningfully different from the other here.
export const OP_STATUS_COLORS: Record<IssueOpStatus, string> = {
  not_started: "#C98787",
  pending: "#C98787",
  // The stronger red (fleet-coral-text) - needs the owner's attention, so it
  // reads as more urgent than the plain "pending" coral.
  awaiting_owner_approval: "#A6524F",
  // Same blue as the "other" usage type - a neutral "away from the boat" signal.
  shipyard: "#7797DD",
  in_progress: "#B9B750",
  completed: "#78BB7A",
  cancelled: "#5B6472",
};

// Text-safe counterparts of OP_STATUS_COLORS: coral/amber/green all fail
// WCAG AA (1.8-2.7:1) as solid text on their own /15-alpha background, so the
// pill's text color and its background tint come from different maps - ink
// was already accessible and stays identical in both.
export const OP_STATUS_TEXT_COLORS: Record<IssueOpStatus, string> = {
  not_started: "#A6524F",
  pending: "#A6524F",
  awaiting_owner_approval: "#8A3F3C",
  shipyard: "#3362CA",
  in_progress: "#6E6D2C",
  completed: "#3B763D",
  cancelled: "#5B6472",
};

export const USAGE_TYPES: UsageType[] = ["owner", "charter", "other"];

export function getUsageTypeLabels(locale: Locale): Record<UsageType, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    owner: t("usage_owner"),
    charter: t("usage_charter"),
    exhibition: t("usage_exhibition"),
    other: t("usage_other"),
  };
}

// Same pastel family and validation as EXPENSE_CATEGORY_COLORS above.
// charter reuses the app's single semantic red (fleet-coral) instead of its
// own separate red, per the palette-consolidation pass; exhibition's yellow
// is that same pass's canonical yellow (also used for warning/in-progress
// status elsewhere) - kept here rather than removed since this map still
// needs 4 visually distinct colors for the 4 usage types.
export const USAGE_TYPE_COLORS: Record<UsageType, string> = {
  owner: "#DF935E",
  charter: "#C98787",
  exhibition: "#B9B750",
  other: "#7797DD",
};

// Text-safe counterparts of USAGE_TYPE_COLORS - all 4 fail WCAG AA
// (1.8-2.4:1) as solid text on their own /15-alpha selected-button
// background, discovered while wiring charter/exhibition into the shared
// red/yellow above.
export const USAGE_TYPE_TEXT_COLORS: Record<UsageType, string> = {
  owner: "#A05520",
  charter: "#A6524F",
  exhibition: "#6E6D2C",
  other: "#3362CA",
};

export const CALENDAR_FREE_COLOR = "#78BB7A";
export const CALENDAR_EVENT_COLOR = "#0094A2";

// fleet-brass (the theme's "highlight/pending" token) renders as a
// blue-gray, not amber, so it can't stand in for "upcoming" (requested as
// yellow) here - a real amber, same family as the other trip-phase colors
// (each used as both solid text and a /15 background tint). Matches the
// --color-fleet-amber token in globals.css (kept as a literal hex, not
// var(--color-fleet-amber), because OP_STATUS_COLORS values get a hex
// alpha suffix appended directly, e.g. `${color}26`, which only works on
// a literal hex string).
export const TRIP_UPCOMING_COLOR = "#B9B750";
// Text-safe counterpart of TRIP_UPCOMING_COLOR - same WCAG reasoning as
// OP_STATUS_TEXT_COLORS above.
export const TRIP_UPCOMING_TEXT_COLOR = "#6E6D2C";

export const SHOPPING_UNITS: ShoppingUnit[] = ["pcs", "kg", "g", "l", "ml", "pack"];

export function getShoppingUnitLabels(locale: Locale): Record<ShoppingUnit, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    pcs: t("unit_pcs"),
    kg: t("unit_kg"),
    g: t("unit_g"),
    l: t("unit_l"),
    ml: t("unit_ml"),
    pack: t("unit_pack"),
  };
}

export function getTransferVehicleLabels(locale: Locale): Record<TransferVehicle, string> {
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
  return {
    van: t("transfer_van"),
    taxi: t("transfer_taxi"),
  };
}
