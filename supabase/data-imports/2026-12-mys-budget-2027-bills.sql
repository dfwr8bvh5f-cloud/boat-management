-- ============================================================================
-- One-time data import: MYS budget 2027 - BILLS (built up step by step; more
-- lines are added to this file as they are agreed). DATA only, no schema
-- change. Requires migration 0143 (mys_budget_lines). Re-runnable: a line
-- already present for 2027 under the same category + name is skipped.
--
-- Rent (no change expected in 2027), monthly, all 12 months:
--   Office rent   980.00
--   Storage rent  383.32  (= the two December 2026 payments, 143.75 + 239.57)
--
-- Other bills, from the Sep-Dec 2026 MYS expenses (monthly average of the
-- observed payments, 12 months unless stated):
--   Phone (Cosmote)       avg(293.78, 279.02, 322.20, 295.28) = 297.57
--   Internet (Cosmote)    90.63 - seen once (16 Dec): ASSUMED monthly
--   Electricity - office  billed monthly: avg(84, 97, 128)    = 103.00
--     (no November bill was recorded; the budget assumes one every month)
--   Electricity - storage avg(64.96, 74.97, 68.01)            =  69.31
--   Water - office / storage: 59.09 / 16.35 per bill (seen in Oct), billed
--     every two months (Feb, Apr, Jun, Aug, Oct, Dec)
--   Zoom                  15.99
--   Building common exp.  avg(30.93, 28.91, 41.59)            =  33.81
--   Accounting + payroll (Navicor) 297.60 - recorded by MYS as operational
--     supplies without a subcategory, so kept there.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('bills', 'rent', 'Office rent',  980.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'rent', 'Storage rent', 383.32, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'phone', 'Phone (Cosmote)', 297.57, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'phone', 'Internet (Cosmote)', 90.63, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'electricity', 'Electricity - office', 103.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'electricity', 'Electricity - storage', 69.31, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'water', 'Water - office', 59.09, '{2,4,6,8,10,12}'::integer[]),
    ('bills', 'water', 'Water - storage', 16.35, '{2,4,6,8,10,12}'::integer[]),
    ('bills', null, 'Zoom', 15.99, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'rent', 'Building common expenses', 33.81, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', null, 'Accounting + payroll (Navicor)', 297.60, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
