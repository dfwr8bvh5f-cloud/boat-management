import { round2 } from "@/lib/money";

// A discount is a percentage between 0 and 100; anything else (blank, NaN,
// negative, above 100) counts as no discount / full discount at the edges.
export function clampDiscountPercent(value: number | string | null | undefined): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, 100);
}

// A line's NET amount: quantity * unit price less the line's discount. This is
// what is stored as the line's amount (VAT is computed on it), so totals,
// payments and debts keep summing line amounts exactly as before.
export function invoiceLineAmount(quantity: number | string, unitPrice: number | string, discountPercent?: number | string | null): number {
  const gross = (Number(quantity) || 0) * (Number(unitPrice) || 0);
  return round2(gross * (1 - clampDiscountPercent(discountPercent) / 100));
}

// The same line before its discount - used for "subtotal before discount".
export function invoiceLineGross(quantity: number | string, unitPrice: number | string): number {
  return round2((Number(quantity) || 0) * (Number(unitPrice) || 0));
}
