-- ============================================================================
-- One-time data import: MYS budget 2027 - recurring OPERATIONAL SUPPLIES
-- (fuel, tolls, office cleaning, supermarket, office supplies). DATA only, no schema
-- change. Requires migration 0143. Re-runnable: a line already present for
-- 2027 under the same category + name is skipped. Cars and Navicor are in
-- their own files. All 12 months.
--
-- Derived from the Sep-Dec 2026 MYS expenses:
--   Fuel          avg of the three full months Sep-Nov:
--                 (252.34 + 254.19 + 130.00) / 3          = 212.18
--   Toll roads    avg(100, 50, 0, 100) over Sep-Dec       =  62.50
--   Office cleaning 50 cash twice a month                 = 100.00
--   Supermarket   avg(117.21, 89.39, 144.25, 107.08) over Sep-Dec = 114.48
--   Office supplies (other than supermarket, office equipment, printer ink,
--                 heaters, keyboard covers...): avg(94.85, 5.99, 314.16, 0)
--                 = 103.75 (Nov excludes the one-off MacBook 1,051.57 and
--                 phone/mouse 1,110.94; Dec's Nespresso 79.20 is left out
--                 because it belongs to the Nespresso line below)
--   This replaces the earlier single "Food & office supplies" line (238.03),
--   which mixed the supermarket in - budgeting both would double count it.
--   Snacks are part of the supermarket line (confirmed by the owner); coffee
--   is NOT, so Nespresso coffee has its own line: about 100 every three
--   months (Mar, Jun, Sep, Dec - following the 8 Dec 2026 purchase) = 400/yr.
-- Employee meals: staff order food 4 times a week at 25 each = 100/week;
--   4 x 52 / 12 = 17.33 orders a month x 25 = 433.33 per month (5,200/yr).
--   These orders do not show in the Sep-Dec expenses, so this is the owner's
--   figure on top of the supermarket purchases.
-- Yearly lines (amounts from the last purchase, month = when it was bought):
--   Work clothes      1,500.00 (budget set by the owner)        - October
--   Software renewal    104.16 (invoice software, Nov 2026)     - November
--   Computer          1,051.57 (MacBook Air, Nov 2026)          - November
--   Phone             1,110.94 (iPhone + mouse + case, Nov 2026)- November
-- Other one-offs (consumables/tools, extra debit card) are not budgeted.
-- ============================================================================

-- If an earlier version of this file was already run, it created one combined
-- "Food & office supplies" line at 238.03: turn it into "Office supplies"
-- (103.75) so the supermarket line below does not double count. Must run
-- BEFORE the insert, and only touches that line while still unedited.
update public.mys_budget_lines
set name = 'Office supplies', amount = 103.75, updated_at = now()
where year = 2027 and category = 'operational_supplies' and name = 'Food & office supplies' and amount = 238.03;

-- If an earlier version was already run, the Nespresso line was created as
-- 79.20 x 12 months: bring it to 100.00 in Mar/Jun/Sep/Dec (only while
-- unedited). Must run BEFORE the insert.
update public.mys_budget_lines
set amount = 100.00, months = '{3,6,9,12}', updated_at = now()
where year = 2027 and category = 'operational_supplies' and name = 'Nespresso coffee capsules' and amount = 79.20;

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('operational_supplies', 'fuel',            'Fuel',                      212.18, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'toll_roads',      'Toll roads',                 62.50, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'cleaning',        'Office cleaning',           100.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Supermarket',               114.48, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Office supplies',            103.75, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', 'office_supplies', 'Nespresso coffee capsules',  100.00, '{3,6,9,12}'::integer[]),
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
