-- ============================================================================
-- One-time data import: MYS budget 2027 - OTHER. DATA only, no schema change.
-- Requires migration 0143. Re-runnable: a line already present for 2027 under
-- the same category + name is skipped.
--
-- Branding investment (stickers, notebooks, pens): 5,000 for the year as set
-- by the owner. No months were given, so it is spread evenly over 12 months:
-- 5,000 / 12 = 416.67 a month (5,000.04 over the year, a 0.04 rounding
-- difference). Move it to the real purchase months in /mys/budget if known.
--
-- Other / miscellaneous expenses: 10,000 for the year as set by the owner,
-- spread evenly: 10,000 / 12 = 833.33 a month (9,999.96 over the year, a 0.04
-- rounding difference).
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('other', null, 'Branding (stickers, notebooks, pens)', 416.67, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Yearly 5,000 spread evenly; no months given'),
    ('other', null, 'Other expenses', 833.33, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Yearly 10,000 spread evenly')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
