-- ============================================================================
-- One-time data import: MYS budget 2027 - recurring OPERATIONAL SUPPLIES
-- (fuel, tolls, office cleaning, food & office supplies). DATA only, no schema
-- change. Requires migration 0143. Re-runnable: a line already present for
-- 2027 under the same category + name is skipped. Cars and Navicor are in
-- their own files. All 12 months.
--
-- Derived from the Sep-Dec 2026 MYS expenses:
--   Fuel          avg of the three full months Sep-Nov:
--                 (252.34 + 254.19 + 130.00) / 3          = 212.18
--   Toll roads    avg(100, 50, 0, 100) over Sep-Dec       =  62.50
--   Office cleaning 50 cash every two weeks (26 a year)   = 1,300 / 12
--                 = 108.33 per month
--   Food & office supplies  avg(212.06, 95.38, 458.41, 186.28) = 238.03
--                 (November 2,620.92 minus the one-off MacBook 1,051.57 and
--                 phone/mouse 1,110.94 = 458.41)
-- NOT included (one-off, not recurring): equipment purchases, work clothes
-- (jackets/pants), consumables/tools, software renewal, extra debit card.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('operational_supplies', 'fuel',            'Fuel',                      212.18, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'toll_roads',      'Toll roads',                 62.50, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'cleaning',        'Office cleaning',           108.33, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Food & office supplies',    238.03, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
