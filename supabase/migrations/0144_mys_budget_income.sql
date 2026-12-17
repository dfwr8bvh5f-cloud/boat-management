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
