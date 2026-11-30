-- Per-line discount on MYS invoices and proformas.
--
-- discount_percent (0-100) is the discount given on one invoice line, shown on
-- the document next to the line (the "Disc." column). The line's amount stays
-- the NET figure - quantity * unit_price * (1 - discount_percent / 100) - so
-- every total, VAT amount, payment and debt that already sums line amounts is
-- unchanged in meaning. Existing lines default to 0 (no discount).
--
-- Additive only: one new column with a default, no existing data changed.
--
-- NOT applied automatically: review it and run it in the Supabase SQL editor.
-- Until it is applied, lines with no discount save as before; entering a
-- discount shows a save error and changes nothing.
alter table public.mys_invoice_lines
  add column if not exists discount_percent numeric not null default 0
  check (discount_percent >= 0 and discount_percent <= 100);
