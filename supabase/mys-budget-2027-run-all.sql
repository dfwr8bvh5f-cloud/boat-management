-- ===== 0143_mys_budget.sql =====
-- ============================================================================
-- MYS company budget (/mys/budget): planned lines per year, by MYS expense
-- category. Mirrors the boats' budget (budget_subcategories) but is its own
-- table, because MYS expenses use a different category set and a line here
-- also says WHICH MONTHS it occurs in (so a monthly rent, a bi-monthly bill
-- and a once-a-year fee all fit one shape).
--
--   amount        planned cost per occurrence (what MYS pays)
--   months        calendar months (1-12) the line occurs in; annual total =
--                 amount x number of months
--   client_amount boat_payment ("behalf payment") lines only: what MYS plans
--                 to bill the client per occurrence. Margin = client_amount -
--                 amount. Null = billing not planned yet (never guessed).
--
-- ADDITIVE: creates one new table, touches no existing table or row.
-- Safe to re-run. NOT applied automatically: review it and run it in the
-- Supabase SQL editor. Until it is applied, /mys/budget shows a load error
-- and nothing else in the app is affected.
-- ============================================================================

create table if not exists public.mys_budget_lines (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year between 2000 and 2100),
  category text not null check (category in ('salaries', 'taxes', 'bills', 'operational_supplies', 'boat_payment', 'boat_shows', 'travel', 'other')),
  subcategory text,
  name text not null check (btrim(name) <> ''),
  amount numeric not null default 0 check (amount >= 0),
  months integer[] not null default '{1,2,3,4,5,6,7,8,9,10,11,12}'
    check (cardinality(months) between 1 and 12 and months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  client_amount numeric check (client_amount is null or client_amount >= 0),
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mys_budget_lines_year_category_idx
  on public.mys_budget_lines (year, category);

alter table public.mys_budget_lines enable row level security;

drop policy if exists mys_budget_lines_all on public.mys_budget_lines;
create policy mys_budget_lines_all on public.mys_budget_lines
  for all using (public.is_management()) with check (public.is_management());

-- ===== 0144_mys_budget_income.sql =====
-- ============================================================================
-- MYS company budget - EXPECTED INCOME lines (/mys/budget), the income side
-- that the expense budget (0143_mys_budget.sql) is compared against.
--
--   kind    management_fee | storage | commission | other
--   amount  expected amount per occurrence, EXCLUDING VAT
--   months  calendar months (1-12) it is received in; annual total =
--           amount x number of months
--
-- Behalf-payment profit is NOT entered here: it is already planned as the
-- billing minus cost on the boat_payment lines of mys_budget_lines, so adding
-- it here would count it twice.
--
-- ADDITIVE: creates one new table, touches no existing table or row. Safe to
-- re-run. NOT applied automatically: review it and run it in the Supabase SQL
-- editor. Until it is applied, /mys/budget shows the expenses as before and
-- an "income not available" notice.
-- ============================================================================

create table if not exists public.mys_budget_income_lines (
  id uuid primary key default gen_random_uuid(),
  year integer not null check (year between 2000 and 2100),
  kind text not null default 'management_fee' check (kind in ('management_fee', 'storage', 'commission', 'other')),
  name text not null check (btrim(name) <> ''),
  amount numeric not null default 0 check (amount >= 0),
  months integer[] not null default '{1,2,3,4,5,6,7,8,9,10,11,12}'
    check (cardinality(months) between 1 and 12 and months <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  notes text,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mys_budget_income_lines_year_idx
  on public.mys_budget_income_lines (year);

alter table public.mys_budget_income_lines enable row level security;

drop policy if exists mys_budget_income_lines_all on public.mys_budget_income_lines;
create policy mys_budget_income_lines_all on public.mys_budget_income_lines
  for all using (public.is_management()) with check (public.is_management());

-- ===== 2026-12-mys-budget-2027-salaries-taxes.sql =====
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
-- Contributions on the bonuses, same ratios (EFKA 21.18%, TEKA 1.587%,
-- FMY 1.545% of payroll), paid the month AFTER the bonus:
--   Christmas bonus 9,300 -> full month's amounts, in DECEMBER: the bonus is
--     customarily paid on 24 Dec and its contributions are budgeted in the
--     same year, not the following January.
--   August / Easter bonus 4,650 (half) -> half amounts, in Sep / Jun.
-- Not included yet (no figures): income tax installments, company tax (KEAO).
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
    ('taxes',    'social_insurance', 'EFKA-FMY',                         143.72, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA on Christmas bonus (paid Dec)',  1969.68, '{12}'::integer[]),
    ('taxes',    'social_insurance', 'TEKA on Christmas bonus (paid Dec)',   147.63, '{12}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA-FMY on Christmas bonus (paid Dec)',   143.72, '{12}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA on August bonus (paid Sep)',   984.84, '{9}'::integer[]),
    ('taxes',    'social_insurance', 'TEKA on August bonus (paid Sep)',    73.82, '{9}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA-FMY on August bonus (paid Sep)',    71.86, '{9}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA on Easter bonus (paid Jun)',   984.84, '{6}'::integer[]),
    ('taxes',    'social_insurance', 'TEKA on Easter bonus (paid Jun)',    73.82, '{6}'::integer[]),
    ('taxes',    'social_insurance', 'EFKA-FMY on Easter bonus (paid Jun)',    71.86, '{6}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);

-- If an earlier version of this file was already run, it created the three
-- Christmas-bonus tax lines under "(paid Jan)" - remove just those (they are
-- replaced by the "(paid Dec)" lines above).
delete from public.mys_budget_lines
where year = 2027 and category = 'taxes'
  and name in ('EFKA on Christmas bonus (paid Jan)', 'TEKA on Christmas bonus (paid Jan)', 'EFKA-FMY on Christmas bonus (paid Jan)');

-- ===== 2026-12-mys-budget-2027-cars.sql =====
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

-- ===== 2026-12-mys-budget-2027-bills.sql =====
-- ============================================================================
-- One-time data import: MYS budget 2027 - BILLS (built up step by step; more
-- lines are added to this file as they are agreed). DATA only, no schema
-- change. Requires migration 0143 (mys_budget_lines). Re-runnable: a line
-- already present for 2027 under the same category + name is skipped.
--
-- Rent (no change expected in 2027), monthly, all 12 months:
--   Office rent   980.00
--   Storage rent  383.32  (= the two December 2026 payments, 143.75 + 239.57)
--
-- Other bills, from the Sep-Dec 2026 MYS expenses (monthly average of the
-- observed payments, 12 months unless stated):
--   Phone (Cosmote)       avg(293.78, 279.02, 322.20, 295.28) = 297.57
--   Internet (Cosmote)    90.63 - seen once (16 Dec): ASSUMED monthly
--   Electricity - office  billed monthly: avg(84, 97, 128)    = 103.00
--     (no November bill was recorded; the budget assumes one every month)
--   Electricity - storage avg(64.96, 74.97, 68.01)            =  69.31
--   Water - office / storage: 59.09 / 16.35 per bill (seen in Oct), billed
--     every two months (Feb, Apr, Jun, Aug, Oct, Dec)
--   Zoom                  15.99
--   Building common exp.  avg(30.93, 28.91, 41.59)            =  33.81
--   Accounting + payroll (Navicor) 297.60 - recorded by MYS as operational
--     supplies without a subcategory, so kept there.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months) as (
  values
    ('bills', 'rent', 'Office rent',  980.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'rent', 'Storage rent', 383.32, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'phone', 'Phone (Cosmote)', 297.57, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'phone', 'Internet (Cosmote)', 90.63, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'electricity', 'Electricity - office', 103.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'electricity', 'Electricity - storage', 69.31, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'water', 'Water - office', 59.09, '{2,4,6,8,10,12}'::integer[]),
    ('bills', 'water', 'Water - storage', 16.35, '{2,4,6,8,10,12}'::integer[]),
    ('bills', null, 'Zoom', 15.99, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('bills', 'rent', 'Building common expenses', 33.81, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[]),
    ('operational_supplies', null, 'Accounting + payroll (Navicor)', 297.60, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[])
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);

-- ===== 2026-12-mys-budget-2027-operational-supplies.sql =====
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

-- ===== 2026-12-mys-budget-2027-boat-shows.sql =====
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

-- ===== 2026-12-mys-budget-2027-travel.sql =====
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

-- ===== 2026-12-mys-budget-2027-other.sql =====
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

-- ===== 2026-12-mys-budget-2027-behalf-payments.sql =====
-- ============================================================================
-- One-time data import: MYS budget 2027 - BEHALF PAYMENTS (boat_payment).
-- DATA only, no schema change. Requires migration 0143. Re-runnable: a line
-- already present for 2027 under the same category + name is skipped.
--
-- These are NOT MYS expenses: the money passes through and MYS keeps the
-- difference between what it bills the client and what it paid (a commission
-- / profit). The budget is built from the Oct - 16 Dec 2026 MYS expenses
-- (63 behalf-payment rows, 62,797.44 cost = 20,932.48 a month), split by
-- whether the row has a client price recorded:
--
--   Priced rows (25):   cost 30,945.88 -> billed 37,860.02 (22.3% markup)
--                       per month: cost 10,315.29, billing 12,620.01
--                       => planned commission 2,304.72 / month
--   Unpriced rows (38): cost 31,851.56, NO client price recorded
--                       per month: cost 10,617.19, billing NOT planned
--                       => counts as pass-through cost only, NO commission
--                          (not guessed as profit, not assumed to be at cost)
--
-- Planned commission: 2,304.72 x 12 = 27,656.64 for 2027 (about 11% of all
-- the cost passing through). Flat over all 12 months - the data has no
-- seasonality. Once the unpriced rows are known to be billed (Storm of
-- London and Moka are the largest), enter their billing in /mys/budget and
-- the commission rises accordingly.
-- ============================================================================

with new_lines (category, subcategory, name, amount, client_amount, months, notes) as (
  values
    ('boat_payment', null, 'Behalf payments - with client price (Oct-Dec 2026 level)', 10315.29, 12620.01, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Cost 10,315.29/month, billed 12,620.01/month (22.3% markup observed)'),
    ('boat_payment', null, 'Behalf payments - no client price recorded',               10617.19, null,     '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Billing not planned: no client price in the Oct-Dec 2026 data')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, client_amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.client_amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);

-- ===== 2026-12-mys-budget-2027-taxes-pending.sql =====
-- ============================================================================
-- One-time data import: MYS budget 2027 - PLACEHOLDER tax lines at 0.00, to be
-- filled in later in /mys/budget. DATA only, no schema change. Requires
-- migration 0143. Re-runnable: a line already present for 2027 under the same
-- category + name is skipped.
--
--   Income tax: yearly payment, depends on the income - waiting for the
--     accountant's estimate. (2025 tax: five installments of 114.58 paid
--     Jul-Nov 2026.)
--   VAT: varies with the invoices issued; so far it has been balanced out
--     without paying VAT, so 0 for now.
--
-- Amounts are 0 on purpose (nothing guessed); months are all 12 only so the
-- lines are easy to edit. Set the real amount and months when known.
-- ============================================================================

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('taxes', 'income_tax', 'Income tax (waiting for accountant)', 0.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Amount and months to be set once the accountant answers'),
    ('taxes', 'vat',        'VAT (balanced so far - no payment)',   0.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Varies with invoices; balanced without paying so far')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);

-- ===== 2026-12-mys-budget-2027-taxes-tax-authority.sql =====
-- ============================================================================
-- One-time data import: MYS budget 2027 - TAX AUTHORITY (AADE) payments.
-- DATA only, no schema change. Requires migration 0143. Re-runnable.
--
-- Source: the tax authority "debts" statement of 17 Dec 2026 (total 628.73):
--   * Legal-entity income tax return (certified 9 Jul 2026, 916.67), 8
--     monthly installments; the last two fall in 2027:
--       29 Jan 2027  114.58   (line below, January)
--       26 Feb 2027  114.61   (line below, February)
--   * Provisional payroll tax (Law 4172/2013), two assessments of 142.48:
--       31 Dec 2026 (2026 - not in this budget) and 1 Feb 2027 (line below).
-- Plus the owner's estimate: the annual 2026 income tax is paid around May
-- 2027, about 1,000 (estimate, to be replaced by the accountant's figure).
--
-- The earlier placeholder "Income tax (waiting for accountant)" (0.00, every
-- month) becomes that May estimate - only while it is still unedited at 0.00.
-- That UPDATE must run BEFORE the insert.
-- ============================================================================

update public.mys_budget_lines
set name = 'Income tax 2026 - annual payment (estimate)',
    amount = 1000.00,
    months = '{5}',
    notes = 'Owner estimate: about 1,000, paid around May 2027 for 2026; replace with the accountant''s figure',
    updated_at = now()
where year = 2027 and category = 'taxes' and subcategory = 'income_tax'
  and name = 'Income tax (waiting for accountant)' and amount = 0.00;

with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('taxes', 'income_tax', 'Income tax - 2025 return installment 7 (29 Jan 2027)', 114.58, '{1}'::integer[],  'Tax authority statement 17 Dec 2026'),
    ('taxes', 'income_tax', 'Income tax - 2025 return installment 8 (26 Feb 2027)', 114.61, '{2}'::integer[],  'Tax authority statement 17 Dec 2026'),
    ('taxes', 'income_tax', 'Provisional payroll tax (Law 4172/2013, due 1 Feb 2027)', 142.48, '{2}'::integer[], 'Tax authority statement 17 Dec 2026'),
    ('taxes', 'income_tax', 'Income tax 2026 - annual payment (estimate)',           1000.00, '{5}'::integer[], 'Owner estimate: about 1,000, paid around May 2027 for 2026')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);


-- ===== 2026-12-mys-budget-2027-income.sql =====
-- ============================================================================
-- One-time data import: MYS budget 2027 - EXPECTED INCOME lines. DATA only,
-- no schema change. Requires migration 0144 (mys_budget_income_lines).
-- Re-runnable: a line already present for 2027 under the same name is skipped.
--
-- All amounts EXCLUDE VAT. Source: the MYS income export (7 Sep - 17 Dec 2026)
-- and the owner's instructions.
--   Existing clients: monthly management fees as paid in Sep-Dec 2026 (Lulu
--   1,350, Samara 1,800, Stephanie 1,550, Roga Li 1,400, Glosy 1,500, all
--   confirmed by the owner), storage fees (Samara 372, Roga Li 93), Mintu
--   3,000 per quarter.
--   Eco Joy: 1,300 a month, earned all 12 months of 2027; the payment was
--   already received in advance on 1 Dec 2026 (15,194, covering up to Dec
--   2027), so no new cash arrives from him until 1 Dec 2027.
--   Ma Belle is no longer a client - not included.
--   New clients: Andare Oltre 1,710, Zora Nua 1,710, Andare Avanti 1,472
--   (all from January), Under The Radar 2,280 (from March).
-- Supplier commissions (potential income, excl. VAT): average of the three
--   full months Sep-Nov 2026 of COLLECTED commissions from the MYS supplier
--   commissions list: (2,774.30 + 600.00 + 8,875.80) / 3 = 4,083.37 a month,
--   49,000.44 for the year. Very uneven (one eneq/onan commission was 5,257
--   in Nov); December's awaiting-collection 10,220.75 (eneq/onan 8,990, MCS
--   1,230.75) is NOT counted.
-- Total 205,884.00 + 49,000.44 supplier commissions for 2027 (see lines).
-- NOT included: the profit on behalf payments (already planned as billing
-- minus cost in mys_budget_lines).
-- ============================================================================

-- If an earlier version was already run, it created Eco Joy as a yearly
-- 15,194 line in December: turn it into the monthly 1,300 line (only while
-- unedited). Must run BEFORE the insert.
update public.mys_budget_income_lines
set name = 'Eco Joy (1,300/month, prepaid to Dec 2027)', amount = 1300.00,
    months = '{1,2,3,4,5,6,7,8,9,10,11,12}',
    notes = 'Pays 1,300 a month; paid in advance (15,194 on 1 Dec 2026) until Dec 2027 - earned monthly, cash already received',
    updated_at = now()
where year = 2027 and name = 'Eco Joy (yearly)' and amount = 15194.00;

with new_lines (kind, name, amount, months, notes) as (
  values
    ('management_fee', 'Lulu', 1350.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Samara', 1800.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Stephanie', 1550.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Roga Li', 1400.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Glosy', 1500.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Mintu (quarterly, paid in advance)', 3000.00, '{3,6,9,12}'::integer[], '3,000 per quarter, paid end of the month before the quarter'),
    ('management_fee', 'Eco Joy (1,300/month, prepaid to Dec 2027)', 1300.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Pays 1,300 a month; paid in advance (15,194 on 1 Dec 2026) until Dec 2027 - earned monthly, cash already received'),
    ('storage', 'Samara - storage', 372.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('storage', 'Roga Li - storage', 93.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Andare Oltre (SV 60, Greece)', 1710.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from January'),
    ('management_fee', 'Zora Nua (SV 60, Croatia)', 1710.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from January'),
    ('management_fee', 'Andare Avanti (Lagoon 50, Greece)', 1472.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from January'),
    ('management_fee', 'Under The Radar', 2280.00, '{3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from March'),
    ('commission', 'Supplier commissions (avg Sep-Nov 2026, collected)', 4083.37, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'Average of collected commissions Sep-Nov 2026; uneven, mostly eneq/onan')
)
insert into public.mys_budget_income_lines (year, kind, name, amount, months, notes)
select 2027, n.kind, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_income_lines l
  where l.year = 2027 and l.name = n.name
);

