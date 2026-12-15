import type { AdvanceAssumption, FoSettings, ScenarioAssumptions, StorageAssumption, YachtAssumption } from "./types";

// Management-confirmed starting assumptions (Financial Overview brief).
// Every value is editable in the report and is an assumption - none of it
// is read from, or written to, the financial records.
const y = (yacht: string, service: YachtAssumption["service"], monthlyFee: number | null): YachtAssumption => ({
  id: `y-${yacht.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
  yacht,
  service,
  monthlyFee,
});

export const DEFAULT_YACHTS: YachtAssumption[] = [
  y("SAMARA", "management", 1800),
  y("STEPHANIE", "management", 1550),
  y("GLOSY", "management", 1500),
  y("HOFESH", "management", 1500),
  y("ROGA LI", "management", 1400),
  y("MA BELLE", "management", 1400),
  y("LULU", "management", 1350),
  y("ECO JOY", "management", 1300),
  y("MINTU", "management", 1000),
  y("HAVEN", "guarding", 550),
  y("ALBI", "guarding", 500),
  y("MOKA", "technical", null),
  y("STORM OF LONDON", "technical", null),
];

export const DEFAULT_STORAGE: StorageAssumption[] = [
  { id: "s-samara", yacht: "SAMARA", monthlyFee: 372 },
  { id: "s-roga-li", yacht: "ROGA LI", monthlyFee: 93 },
];

export const DEFAULT_ADVANCES: AdvanceAssumption[] = [
  // Paid EUR 3,000 for Oct-Dec 2026: EUR 1,000 per service month.
  { id: "a-mintu", yacht: "MINTU", receivedAmount: 3000, startMonth: "2026-10", months: 3, agreedMonthlyFee: 1000 },
  // One year in advance from Dec 2026. 12 service months are assumed (the
  // brief's "Dec 2026 - Dec 2027" spans 13 calendar months); editable.
  { id: "a-eco-joy", yacht: "ECO JOY", receivedAmount: 15194, startMonth: "2026-12", months: 12, agreedMonthlyFee: 1300 },
];

const zeroScenario: ScenarioAssumptions = {
  addedManagementClients: 0,
  avgManagementFee: 1400,
  addedGuardingClients: 0,
  avgGuardingFee: 525,
  extraTechnicalGrossProfitMonthly: 0,
  commissionChangePct: 0,
  addedEmployees: 0,
  addedEmployeeMonthlySalary: 1500,
  opexChangePct: 0,
  managementRemunerationChangePct: 0,
};

export function defaultSettings(): FoSettings {
  return {
    yachts: DEFAULT_YACHTS.map((r) => ({ ...r })),
    storage: DEFAULT_STORAGE.map((r) => ({ ...r })),
    advances: DEFAULT_ADVANCES.map((r) => ({ ...r })),
    payroll: {
      employees: [
        { id: "e-odelia", name: "Odelia", monthlySalary: 1500 },
        { id: "e-maria", name: "Maria", monthlySalary: 1300 },
        { id: "e-nikos", name: "Nikos", monthlySalary: 1500 },
        { id: "e-martin", name: "Martin", monthlySalary: 1600 },
        { id: "e-aristea", name: "Aristea", monthlySalary: 1700 },
      ],
      christmasMonths: 1,
      easterMonths: 0.5,
      augustMonths: 0.5,
      edenTsafrirMonthly: 4000,
      edenTsafrirMonthlyBonusProvision: 0,
      edenTsafrirAliases: ["eden", "tsafrir", "עדן", "צפריר"],
      bonusEmployerRatePct: 0,
    },
    position: {
      bank: { amount: null, asOf: null },
      cash: { amount: null, asOf: null },
      assets: [],
      liabilities: [],
    },
    recurringFrom: "2026-01",
    referenceFrom: "2026-01",
    referenceTo: "2026-11",
    scenarios: {
      // Illustrative starting points only - edit before relying on them.
      conservative: { ...zeroScenario, commissionChangePct: -20, extraTechnicalGrossProfitMonthly: 0, opexChangePct: 5 },
      base: { ...zeroScenario },
      growth: {
        ...zeroScenario,
        addedManagementClients: 2,
        addedGuardingClients: 1,
        addedEmployees: 1,
        commissionChangePct: 10,
        opexChangePct: 10,
      },
    },
    historical: {},
    expenseOverrides: {},
    incomeOverrides: {},
  };
}

// Tolerant merge of whatever was stored in the browser over the current
// defaults, so a settings blob saved by an older version never crashes a newer
// one (missing keys fall back to defaults).
export function mergeSettings(stored: unknown): FoSettings {
  const base = defaultSettings();
  if (!stored || typeof stored !== "object") return base;
  const s = stored as Partial<FoSettings>;
  return {
    ...base,
    ...s,
    payroll: { ...base.payroll, ...(s.payroll ?? {}) },
    position: { ...base.position, ...(s.position ?? {}) },
    scenarios: {
      conservative: { ...base.scenarios.conservative, ...(s.scenarios?.conservative ?? {}) },
      base: { ...base.scenarios.base, ...(s.scenarios?.base ?? {}) },
      growth: { ...base.scenarios.growth, ...(s.scenarios?.growth ?? {}) },
    },
    historical: s.historical ?? {},
    expenseOverrides: s.expenseOverrides ?? {},
    incomeOverrides: s.incomeOverrides ?? {},
    yachts: Array.isArray(s.yachts) ? s.yachts : base.yachts,
    storage: Array.isArray(s.storage) ? s.storage : base.storage,
    advances: Array.isArray(s.advances) ? s.advances : base.advances,
  };
}
