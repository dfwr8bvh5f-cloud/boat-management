-- ============================================================================
-- One-time data import: MYS budget 2027 - CARS (operational supplies > car).
-- DATA only, no schema change. Requires migration 0143 (mys_budget_lines).
-- Re-runnable: a line already present for 2027 under the same category +
-- name is skipped, never duplicated or changed.
--
-- Source: the three Premium Car Leases monthly lease invoices (Dec 2026),
-- amounts INCLUDING 24% VAT - the same basis the MYS expenses use:
--   Doblo (van)            480.00 + 115.20 = 595.20   (invoice 258616)
--   T-Roc (Eden's car)     675.00 + 162.00 = 837.00   (invoice 258619)
--   Stonic (Tsafrir's car) 399.50 +  95.88 = 495.38   (invoice 255054)
-- 1,927.58 per month, matching the Oct-Dec 2026 "Flex car" payments.
-- The Stonic invoice file was named "kia" and is read as Tsafrir's car.
--
-- Plus (both under consideration, not signed): an additional car at about
-- 500/month starting January (12 months), and an upgrade of Eden's and
-- Tsafrir's cars at +300/month each from about March (Mar-Dec, 10 months).
-- No existing lease ends during 2027, so the three current lines run all
-- year. Edit months/amounts in /mys/budget if the plans change.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('operational_supplies', 'car', 'Eden car - T-Roc (lease)',                837.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Premium Car Leases, monthly, incl. 24% VAT'),
    ('operational_supplies', 'car', 'Tsafrir car - Stonic (lease)',            495.38, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Premium Car Leases, monthly, incl. 24% VAT'),
    ('operational_supplies', 'car', 'Van - Doblo (lease)',                     595.20, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Premium Car Leases, monthly, incl. 24% VAT'),
    ('operational_supplies', 'car', 'Upgrade Eden car (+300, under consideration)',    300.00, '{3,4,5,6,7,8,9,10,11,12}'::integer[], 'Estimate - upgrade around March; not signed yet'),
    ('operational_supplies', 'car', 'Upgrade Tsafrir car (+300, under consideration)', 300.00, '{3,4,5,6,7,8,9,10,11,12}'::integer[], 'Estimate - upgrade around March; not signed yet'),
    ('operational_supplies', 'car', 'Additional car (under consideration)',    500.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Estimate - not signed yet; starts January')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
