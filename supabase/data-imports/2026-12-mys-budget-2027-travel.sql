-- ============================================================================
-- One-time data import: MYS budget 2027 - TRAVEL. DATA only, no schema
-- change. Requires migration 0143. Re-runnable: a line already present for
-- 2027 under the same category + name is skipped.
--
-- "Other trips" (everything outside the boat-show trips, which are in the
-- boat-shows file): 3,500 for the year as set by the owner. No months were
-- given, so it is spread evenly over 12 months: 3,500 / 12 = 291.67 a month
-- (3,500.04 over the year, a 0.04 rounding difference). Edit months in
-- /mys/budget if the trips are concentrated in particular months.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('travel', null, 'Other trips', 291.67, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Yearly 3,500 spread evenly; no months given')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
