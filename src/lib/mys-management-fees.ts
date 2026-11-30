import type { MysManagementFeeTemplate } from "@/lib/types/database";

export type DueManagementFee = {
  templateId: string;
  boatId: string;
  amount: number;
  description: string;
  period: string;
};

// A monthly template with no fixed trigger_day fires this many days before
// the end of the month (instead of on the last day itself) - gives her
// lead time before the month actually ends.
const MONTHLY_DEFAULT_LEAD_DAYS = 4;

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type FeeTemplateInput = Pick<
  MysManagementFeeTemplate,
  | "id"
  | "boat_id"
  | "amount"
  | "charge_label"
  | "frequency"
  | "trigger_day"
  | "last_handled_period"
  | "active"
  | "created_at"
> & { trigger_month?: number | null; start_date?: string | null };

// A chosen day-of-month (1-31) never overflows into the next month: "31" in
// April or February means that month's last day.
function clampedDate(year: number, monthIndex0: number, day: number): Date {
  const lastDay = new Date(year, monthIndex0 + 1, 0).getDate();
  return new Date(year, monthIndex0, Math.min(day, lastDay));
}

// --- monthly period helpers ("YYYY-MM", 1-indexed month) ---

function monthPeriodOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function nextMonthPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

// The date a monthly template becomes due to bill `period` - one calendar
// month before that period starts, on the fixed trigger_day, or (when
// unset) MONTHLY_DEFAULT_LEAD_DAYS before that earlier month's own end.
// Uses the Date constructor's own month over/underflow normalization
// (month index -1 becomes December of the previous year) instead of manual
// modulo arithmetic.
function monthlyTriggerDateFor(period: string, template: Pick<FeeTemplateInput, "trigger_day">): Date {
  const [y, m] = period.split("-").map(Number); // m: 1-indexed target month
  const beforeMonthIndex0 = m - 2; // (m - 1) is the target's own 0-indexed month; one more back is the trigger month
  if (template.trigger_day != null) return clampedDate(y, beforeMonthIndex0, template.trigger_day);
  const day = new Date(y, beforeMonthIndex0 + 1, 0).getDate() - MONTHLY_DEFAULT_LEAD_DAYS;
  return new Date(y, beforeMonthIndex0, day);
}

// --- quarterly period helpers ("YYYY-Q#") ---

function quarterPeriodOf(date: Date): string {
  const q = Math.floor(date.getMonth() / 3) + 1;
  return `${date.getFullYear()}-Q${q}`;
}

function nextQuarterPeriod(period: string): string {
  const [yStr, qStr] = period.split("-Q");
  const y = Number(yStr);
  const q = Number(qStr);
  return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`;
}

// The date a quarterly template becomes due to bill `period` - in the month
// right before that quarter starts (Mar/Jun/Sep/Dec), on trigger_day, or on
// that month's last day when none is set.
function quarterlyTriggerDateFor(period: string, template: Pick<FeeTemplateInput, "trigger_day">): Date {
  const [yStr, qStr] = period.split("-Q");
  const y = Number(yStr);
  const q = Number(qStr);
  const quarterStartMonthIndex0 = (q - 1) * 3;
  if (template.trigger_day != null) return clampedDate(y, quarterStartMonthIndex0 - 1, template.trigger_day);
  return new Date(y, quarterStartMonthIndex0, 0);
}

// --- yearly period helpers ("YYYY") ---

// A yearly template fires on trigger_month/trigger_day of the year it bills
// (January 1st when either is unset), so its period is that year itself.
function yearlyTriggerDateFor(period: string, template: Pick<FeeTemplateInput, "trigger_day" | "trigger_month">): Date {
  return clampedDate(Number(period), (template.trigger_month ?? 1) - 1, template.trigger_day ?? 1);
}

// The period `today` falls in, in the same "YYYY-MM" / "YYYY-Q#" format as
// last_handled_period - used when billing is resumed, so it restarts from the
// next cycle instead of offering every period it was switched off for.
export function currentPeriodFor(frequency: FeeTemplateInput["frequency"], today: Date): string {
  if (frequency === "yearly") return String(today.getFullYear());
  return frequency === "quarterly" ? quarterPeriodOf(today) : monthPeriodOf(today);
}

// Re-expresses an already-handled period in another frequency's format when a
// template's frequency is edited, so the next cycle continues right after the
// last billed time - never re-offering a period that was already handled, and
// never skipping the cycle that follows it. e.g. handled "2026-12" (monthly)
// becomes "2026-Q4" quarterly / "2026" yearly; handled "2026-Q4" becomes
// "2026-12" monthly.
export function convertHandledPeriod(
  period: string | null,
  from: FeeTemplateInput["frequency"],
  to: FeeTemplateInput["frequency"]
): string | null {
  if (!period || from === to) return period;
  const year = period.slice(0, 4);
  if (to === "yearly") return year;
  if (from === "yearly") return to === "quarterly" ? `${year}-Q4` : `${year}-12`;
  if (from === "monthly") return `${year}-Q${Math.floor((Number(period.slice(5, 7)) - 1) / 3) + 1}`;
  return `${year}-${String(Number(period.slice(6)) * 3).padStart(2, "0")}`;
}

// Which period a never-yet-handled template should first offer, anchored
// to its own creation date rather than "today" - so the very first
// reminder stays fixed and keeps showing (doesn't silently jump forward or
// vanish) no matter how many months pass before she acts on it.
type CandidateInput = Pick<
  FeeTemplateInput,
  "last_handled_period" | "created_at" | "frequency" | "trigger_day" | "trigger_month" | "start_date"
>;

function triggerDateOf(period: string, template: CandidateInput): Date {
  if (template.frequency === "yearly") return yearlyTriggerDateFor(period, template);
  if (template.frequency === "quarterly") return quarterlyTriggerDateFor(period, template);
  return monthlyTriggerDateFor(period, template);
}

function nextPeriodOf(period: string, frequency: CandidateInput["frequency"]): string {
  if (frequency === "yearly") return String(Number(period) + 1);
  return frequency === "quarterly" ? nextQuarterPeriod(period) : nextMonthPeriod(period);
}

// The first period to offer: the one right after the last handled (or after
// creation), moved forward - never back - past every period whose due date
// falls before the rule's start_date. The frequency and billing day still
// decide the actual due dates; start_date only sets the earliest one.
function firstCandidatePeriod(template: CandidateInput): string {
  let period = baseCandidatePeriod(template);
  if (!template.start_date) return period;
  const [y, m, d] = template.start_date.split("-").map(Number);
  const start = new Date(y, m - 1, d);
  for (let i = 0; i < 1200 && triggerDateOf(period, template) < start; i++) period = nextPeriodOf(period, template.frequency);
  return period;
}

function baseCandidatePeriod(
  template: Pick<FeeTemplateInput, "last_handled_period" | "created_at" | "frequency" | "trigger_day" | "trigger_month">
): string {
  if (template.frequency === "yearly") {
    if (template.last_handled_period) return String(Number(template.last_handled_period) + 1);
    // Never handled: the creation year's own date if it hasn't passed yet when
    // the template was created, otherwise the following year.
    const created = new Date(template.created_at);
    const year = created.getFullYear();
    return yearlyTriggerDateFor(String(year), template) >= created ? String(year) : String(year + 1);
  }
  if (template.frequency === "quarterly") {
    return template.last_handled_period
      ? nextQuarterPeriod(template.last_handled_period)
      : nextQuarterPeriod(quarterPeriodOf(new Date(template.created_at)));
  }
  return template.last_handled_period
    ? nextMonthPeriod(template.last_handled_period)
    : nextMonthPeriod(monthPeriodOf(new Date(template.created_at)));
}

// Whether a management-fee template is due, and if so, the charge it
// should produce - always describing the period one cycle ahead of the
// trigger date (a reminder is for the month/quarter right after the one
// it fires in), matching the "bill a month/quarter ahead" rule she set.
//
// The period considered is always the one right after last_handled_period
// (or, before it's ever been handled, right after the template's own
// creation month/quarter) - never recomputed from "today". Once that
// period's trigger date has passed, it stays due - shown every time this
// runs - until she explicitly confirms or skips it (which advances
// last_handled_period to it). A period is never silently skipped just
// because she didn't happen to open the app on its exact trigger day.
// The next charge a template will produce: which period it bills, the date it
// becomes due (when its reminder appears), and the description it will carry.
// Never looks at "today" - the same answer whether or not it is due yet - so
// the "current and upcoming charges" list can show it ahead of time. Stopped
// templates still answer (callers decide what to show for them).
export function nextManagementFee(template: FeeTemplateInput): { period: string; dueDate: Date; description: string } {
  const period = firstCandidatePeriod(template);

  if (template.frequency === "yearly") {
    return { period, dueDate: yearlyTriggerDateFor(period, template), description: `${template.charge_label} ${period}` };
  }

  if (template.frequency === "quarterly") {
    const qNum = Number(period.split("-Q")[1]);
    const qStartMonthIndex0 = (qNum - 1) * 3;
    return {
      period,
      dueDate: quarterlyTriggerDateFor(period, template),
      description: `${template.charge_label} Q${qNum} (${MONTH_SHORT[qStartMonthIndex0]}-${MONTH_SHORT[qStartMonthIndex0 + 2]})`,
    };
  }

  const [yearStr, targetMonthStr] = period.split("-");
  const targetMonthIndex0 = Number(targetMonthStr) - 1;
  // Storage fees bill in arrears (for the month that's just ending), unlike
  // management fees which bill in advance (for the month about to start) -
  // same period/trigger-date timing either way (still fires and advances
  // exactly like every other monthly template), only the month named in
  // the description is shifted back one.
  const displayMonthIndex0 =
    template.charge_label === "Storage fees" ? new Date(Number(yearStr), targetMonthIndex0 - 1, 1).getMonth() : targetMonthIndex0;
  return {
    period,
    dueDate: monthlyTriggerDateFor(period, template),
    description: `${template.charge_label} ${MONTH_NAMES[displayMonthIndex0]}`,
  };
}

export function computeDueManagementFee(template: FeeTemplateInput, today: Date): DueManagementFee | null {
  if (!template.active) return null;
  const next = nextManagementFee(template);
  if (today < next.dueDate) return null;
  return {
    templateId: template.id,
    boatId: template.boat_id,
    amount: template.amount,
    description: next.description,
    period: next.period,
  };
}
