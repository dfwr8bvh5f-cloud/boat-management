-- ============================================================================
-- One-time data import: MYS budget 2027 - BOAT SHOWS. DATA only, no schema
-- change. Requires migration 0143. Re-runnable: a line already present for
-- 2027 under the same category + name is skipped.
--
-- Amounts per show as set by the owner (whole trip: lodging, travel, ferries,
-- fees). Dusseldorf will not take place in 2027 - no line.
--   Monaco   3,000   Genoa   3,000   Cannes   3,000   Poros   1,000
--   Poros sponsorship 3,000 (separate line, on top of the 1,000 trip cost)
-- MONTHS ARE PLACEHOLDERS (all September 2027): the owner has not given the
-- dates yet. Cannes was 7-11 Sep in 2026; Monaco and Genoa are normally
-- also in September; Poros has no date at all. Move each line to its real
-- month in /mys/budget.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('boat_shows', null, 'Monaco Yacht Show',        3000.00, '{9}'::integer[], 'Month is a placeholder - confirm'),
    ('boat_shows', null, 'Genoa Boat Show',          3000.00, '{9}'::integer[], 'Month is a placeholder - confirm'),
    ('boat_shows', null, 'Cannes Yachting Festival', 3000.00, '{9}'::integer[], 'Month is a placeholder - confirm (7-11 Sep in 2026)'),
    ('boat_shows', null, 'Poros boat show',          1000.00, '{9}'::integer[], 'Month unknown - placeholder'),
    ('boat_shows', null, 'Poros boat show - sponsorship', 3000.00, '{9}'::integer[], 'Month unknown - placeholder')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
