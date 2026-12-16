-- ============================================================================
-- One-time data import: MYS budget 2027 - BILLS (built up step by step; more
-- lines are added to this file as they are agreed). DATA only, no schema
-- change. Requires migration 0143 (mys_budget_lines). Re-runnable: a line
-- already present for 2027 under the same category + name is skipped.
--
-- Rent (no change expected in 2027), monthly, all 12 months:
--   Office rent   980.00
--   Storage rent  383.32  (= the two December 2026 payments, 143.75 + 239.57)
-- ============================================================================

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('bills', 'rent', 'Office rent',  980.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'rent', 'Storage rent', 383.32, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
