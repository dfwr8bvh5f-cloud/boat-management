-- ============================================================================
-- One-time data import: MYS budget 2027 - BOAT SHOWS. DATA only, no schema
-- change. Requires migration 0143. Re-runnable: a line already present for
-- 2027 under the same category + name is skipped.
--
-- Amounts per show as set by the owner (whole trip: lodging, travel, ferries,
-- fees). Dusseldorf will not take place in 2027 - no line.
--   Monaco  3,000 - September
--   Genoa   3,000 - split evenly over September and October (1,500 each)
--   Cannes  3,000 - September
--   Poros   1,000 trip cost - May
--   Poros   sponsorship 3,000 - paid in March
-- Total 13,000.
-- ============================================================================

-- If an earlier version of this file was already run (all lines in September
-- as placeholders), move the lines to their real months. Only touches a line
-- that still has its placeholder month, so later edits in the app survive.
-- Must run BEFORE the insert.
update public.mys_budget_lines set months = '{5}', notes = null, updated_at = now()
  where year = 2027 and category = 'boat_shows' and name = 'Poros boat show' and months = '{9}';
update public.mys_budget_lines set months = '{3}', notes = null, updated_at = now()
  where year = 2027 and category = 'boat_shows' and name = 'Poros boat show - sponsorship' and months = '{9}';
update public.mys_budget_lines set amount = 1500.00, months = '{9,10}', notes = 'Sept-Oct, 1,500 each', updated_at = now()
  where year = 2027 and category = 'boat_shows' and name = 'Genoa Boat Show' and months = '{9}' and amount = 3000.00;
update public.mys_budget_lines set notes = null, updated_at = now()
  where year = 2027 and category = 'boat_shows' and name in ('Monaco Yacht Show', 'Cannes Yachting Festival') and months = '{9}';

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('boat_shows', null, 'Monaco Yacht Show',              3000.00, '{9}'::integer[],    null),
    ('boat_shows', null, 'Genoa Boat Show',                1500.00, '{9,10}'::integer[], 'Sept-Oct, 1,500 each (3,000 total)'),
    ('boat_shows', null, 'Cannes Yachting Festival',       3000.00, '{9}'::integer[],    null),
    ('boat_shows', null, 'Poros boat show',                1000.00, '{5}'::integer[],    null),
    ('boat_shows', null, 'Poros boat show - sponsorship',  3000.00, '{3}'::integer[],    'Paid in March')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
