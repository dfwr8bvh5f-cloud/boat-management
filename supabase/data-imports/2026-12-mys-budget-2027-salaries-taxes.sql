-- ============================================================================
-- One-time data import: MYS budget 2027 - SALARIES and TAXES lines (first
-- step of building the 2027 budget). DATA only, no schema change. Requires
-- migration 0143 (mys_budget_lines). Re-runnable: a line already present for
-- 2027 under the same category + name is skipped, never duplicated or changed.
--
-- Salaries (monthly, all 12 months): per-person amounts as given by the
-- owner. "Eden & Tsafrir" is one combined line of 8,000/month. The new
-- employee has no name yet. Bonuses are computed on the six staff salaries
-- only (9,300/month), NOT on Eden & Tsafrir:
--   Christmas  = one extra month's salary (9,300), paid 24 Dec   -> month 12
--   August     = half a month's salary (4,650), paid early Aug   -> month 8
--   Easter     = half a month's salary (4,650), paid early May   -> month 5
--
-- Employee-related taxes, scaled in proportion to the monthly staff payroll:
-- Sep-Oct 2026 staff pay averaged 7,302.44/month (from the MYS expenses
-- export) vs 9,300 planned -> factor 1.2735. 2026 actuals scaled by it:
--   EFKA  avg(1,475.45, 1,617.77) = 1,546.61 -> 1,969.68
--   TEKA  115.92                              ->   147.63
--   EFKA-FMY 112.85                           ->   143.72
-- Not included yet (no figures): income tax installments, company tax
-- (KEAO), and EFKA/TEKA/FMY on the bonuses.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('salaries', null,               'Aristea',                         1900.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'Odelya',                          1500.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'Martin',                          1600.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'Nikos',                           1500.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'Maria',                           1300.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'New employee (TBD)',              1500.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'Eden & Tsafrir',                  8000.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('salaries', null,               'Christmas bonus (paid 24 Dec)',   9300.00, '{12}'::integer[]),
    ('salaries', null,               'August bonus (half salary)',      4650.00, '{8}'::integer[]),
    ('salaries', null,               'Easter bonus (half salary)',      4650.00, '{5}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA',                            1969.68, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('taxes',    'social_insurance', 'TEKA',                             147.63, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA-FMY',                         143.72, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
