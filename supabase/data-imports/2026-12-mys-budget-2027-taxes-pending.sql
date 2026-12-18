-- ============================================================================
-- One-time data import: MYS budget 2027 - PLACEHOLDER tax lines at 0.00, to be
-- filled in later in /mys/budget. DATA only, no schema change. Requires
-- migration 0143. Re-runnable: a line already present for 2027 under the same
-- category + name is skipped.
--
--   Income tax: yearly payment, depends on the income - waiting for the
--     accountant's estimate. (2025 tax: five installments of 114.58 paid
--     Jul-Nov 2026.)
--   VAT: varies with the invoices issued; so far it has been balanced out
--     without paying VAT, so 0 for now.
--
-- Amounts are 0 on purpose (nothing guessed); months are all 12 only so the
-- lines are easy to edit. Set the real amount and months when known.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('taxes', 'income_tax', 'Income tax (waiting for accountant)', 0.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Amount and months to be set once the accountant answers'),
    ('taxes', 'vat',        'VAT (balanced so far - no payment)',   0.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Varies with invoices; balanced without paying so far')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
