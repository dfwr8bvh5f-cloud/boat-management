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
--   Office cleaning 50 cash twice a month                 = 100.00
--   Food & office supplies  avg(212.06, 95.38, 458.41, 186.28) = 238.03
--                 (November 2,620.92 minus the one-off MacBook 1,051.57 and
--                 phone/mouse 1,110.94 = 458.41)
-- Employee meals: staff order food 4 times a week at 25 each = 100/week;
--   4 x 52 / 12 = 17.33 orders a month x 25 = 433.33 per month (5,200/yr).
--   These orders do not show in the Sep-Dec expenses, so this is the owner's
--   figure on top of the supermarket/coffee purchases in "Food & office
--   supplies".
-- Yearly lines (amounts from the last purchase, month = when it was bought):
--   Work clothes      1,500.00 (budget set by the owner)        - October
--   Software renewal    104.16 (invoice software, Nov 2026)     - November
--   Computer          1,051.57 (MacBook Air, Nov 2026)          - November
--   Phone             1,110.94 (iPhone + mouse + case, Nov 2026)- November
-- Other one-offs (consumables/tools, extra debit card) are not budgeted.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('operational_supplies', 'fuel',            'Fuel',                      212.18, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'toll_roads',      'Toll roads',                 62.50, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'cleaning',        'Office cleaning',           100.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Food & office supplies',    238.03, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Employee meals (4 orders/week x 25)', 433.33, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', null,              'Work clothes (yearly)',     1500.00, '{10}'::integer[]),
    ('operational_supplies', null,              'Software renewal (yearly)',  104.16, '{11}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Computer (yearly)',         1051.57, '{11}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Phone (yearly)',            1110.94, '{11}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);

-- If an earlier version of this file was already run, office cleaning was
-- created at 108.33; bring it to 100.00 (only when still at that value).
update public.mys_budget_lines
set amount = 100.00, updated_at = now()
where year = 2027 and category = 'operational_supplies' and name = 'Office cleaning' and amount = 108.33;
