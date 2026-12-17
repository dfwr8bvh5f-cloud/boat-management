-- ============================================================================
-- One-time data import: MYS budget 2027 - BEHALF PAYMENTS (boat_payment).
-- DATA only, no schema change. Requires migration 0143. Re-runnable: a line
-- already present for 2027 under the same category + name is skipped.
--
-- These are NOT MYS expenses: the money passes through and MYS keeps the
-- difference between what it bills the client and what it paid (a commission
-- / profit). The budget is built from the Oct - 16 Dec 2026 MYS expenses
-- (63 behalf-payment rows, 62,797.44 cost = 20,932.48 a month), split by
-- whether the row has a client price recorded:
--
--   Priced rows (25):   cost 30,945.88 -> billed 37,860.02 (22.3% markup)
--                       per month: cost 10,315.29, billing 12,620.01
--                       => planned commission 2,304.72 / month
--   Unpriced rows (38): cost 31,851.56, NO client price recorded
--                       per month: cost 10,617.19, billing NOT planned
--                       => counts as pass-through cost only, NO commission
--                          (not guessed as profit, not assumed to be at cost)
--
-- Planned commission: 2,304.72 x 12 = 27,656.64 for 2027 (about 11% of all
-- the cost passing through). Flat over all 12 months - the data has no
-- seasonality. Once the unpriced rows are known to be billed (Storm of
-- London and Moka are the largest), enter their billing in /mys/budget and
-- the commission rises accordingly.
-- ============================================================================

with new_lines (category, subcategory, name, amount, client_amount, months, notes) as (
  values
    ('boat_payment', null, 'Behalf payments - with client price (Oct-Dec 2026 level)', 10315.29, 12620.01, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Cost 10,315.29/month, billed 12,620.01/month (22.3% markup observed)'),
    ('boat_payment', null, 'Behalf payments - no client price recorded',               10617.19, null,     '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Billing not planned: no client price in the Oct-Dec 2026 data')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, client_amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.client_amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
