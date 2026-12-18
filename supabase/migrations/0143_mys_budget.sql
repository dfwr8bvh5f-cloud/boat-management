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
