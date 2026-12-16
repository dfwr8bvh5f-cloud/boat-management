import { describe, expect, it } from "vitest";
import { ALL_MONTHS, behalfPlan, lineAnnual, plannedByMonth, sumAnnual } from "./mys-budget";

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
});
