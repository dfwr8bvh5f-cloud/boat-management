import { describe, expect, it } from "vitest";
import { ALL_MONTHS, behalfPlan, commissionByMonth, incomeAnnual, incomeByMonth, attainment, goalMonth, lineAnnual, plannedByMonth, sumAnnual, sumByMonth } from "./mys-budget";

const line = (amount: number, months: number[], client_amount: number | null = null) => ({ amount, months, client_amount });

describe("mys budget maths", () => {
  it("annual = amount x months", () => {
    expect(lineAnnual(line(297.6, ALL_MONTHS))).toBe(3571.2);
    expect(lineAnnual(line(980, [3, 9]))).toBe(1960);
  });
  it("spreads by calendar month", () => {
    const m = plannedByMonth([line(100, ALL_MONTHS), line(50, [2, 4])]);
    expect(m[0]).toBe(100);
    expect(m[1]).toBe(150);
    expect(m[3]).toBe(150);
    expect(sumAnnual([line(100, ALL_MONTHS), line(50, [2, 4])])).toBe(1300);
  });
  it("margin ignores unpriced lines", () => {
    const p = behalfPlan([line(1000, [1, 2], 1150), line(500, [3])]);
    expect(p.cost).toBe(2500);
    expect(p.billing).toBe(2300);
    expect(p.margin).toBe(300);
    expect(p.unpricedCost).toBe(500);
  });
  it("commission by month ignores unpriced lines", () => {
    const m = commissionByMonth([line(1000, [1, 2], 1150), line(500, [2])]);
    expect(m[0]).toBe(150);
    expect(m[1]).toBe(150);
  });
  it("income by month and year", () => {
    const lines = [{ amount: 1710, months: ALL_MONTHS }, { amount: 2280, months: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] }];
    expect(incomeByMonth(lines)[0]).toBe(1710);
    expect(incomeByMonth(lines)[2]).toBe(3990);
    expect(incomeAnnual(lines)).toBe(43320);
  });
  it("sums dated amounts into months of the year only", () => {
    const m = sumByMonth(
      [
        { amount: 100, date: "2027-01-15" },
        { amount: 50, date: "2027-01-31" },
        { amount: 70, date: "2026-12-31" },
        { amount: 5, date: null },
      ],
      2027
    );
    expect(m[0]).toBe(150);
    expect(m.reduce((a, b) => a + b, 0)).toBe(150);
  });
  it("attainment has no % without a target", () => {
    expect(attainment(0, 100).pct).toBeNull();
    expect(attainment(200, 150)).toEqual({ pct: 75, diff: -50 });
    expect(attainment(200, 250).pct).toBe(125);
  });
});

describe("goalMonth", () => {
  it("current month this year, January for a future year, December for a past year", () => {
    expect(goalMonth(2026, 2026, 12)).toBe(12);
    expect(goalMonth(2027, 2026, 12)).toBe(1);
    expect(goalMonth(2025, 2026, 3)).toBe(12);
  });
});
