import { describe, expect, it } from "vitest";
import { clampDiscountPercent, invoiceLineAmount, invoiceLineGross } from "@/lib/invoice-lines";

describe("invoiceLineAmount", () => {
  it("no discount is quantity * unit price", () => {
    expect(invoiceLineAmount(8, 295.1)).toBe(2360.8);
    expect(invoiceLineAmount(10, 37.4, 0)).toBe(374);
  });

  it("applies the line discount (the ALBI proforma lines)", () => {
    expect(invoiceLineAmount(8, 295.1, 5)).toBe(2242.76);
    expect(invoiceLineAmount(2, 326.23, 5)).toBe(619.84);
  });

  it("rounds to cents", () => {
    expect(invoiceLineAmount(3, 10.01, 33.33)).toBe(20.02);
  });

  it("treats a blank, negative or invalid discount as none and caps it at 100", () => {
    expect(clampDiscountPercent("")).toBe(0);
    expect(clampDiscountPercent(-5)).toBe(0);
    expect(clampDiscountPercent("abc")).toBe(0);
    expect(clampDiscountPercent(150)).toBe(100);
    expect(invoiceLineAmount(1, 100, 150)).toBe(0);
  });

  it("gross is before the discount", () => {
    expect(invoiceLineGross(8, 295.1)).toBe(2360.8);
  });
});
