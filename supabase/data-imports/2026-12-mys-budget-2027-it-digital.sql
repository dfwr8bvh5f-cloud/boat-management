-- ============================================================================
-- One-time data import: MYS budget 2027 - BILLS / IT and digital. DATA only,
-- no schema change. Requires migration 0143. Re-runnable: a line already
-- present for 2027 under the same category + name is skipped.
--
-- Domain, website and software (e.g. Office): 1,500 for the year as set by
-- the owner. No months were given, so it is spread evenly over 12 months:
-- 1,500 / 12 = 125.00 a month (exactly 1,500 over the year). Edit the months
-- in /mys/budget if the charges fall in particular months (e.g. a domain
-- renewal once a year).
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('bills', 'it_digital', 'IT and digital (domain, website, software)', 125.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Yearly 1,500 spread evenly; no months given')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
