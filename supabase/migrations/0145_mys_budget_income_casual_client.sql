-- ============================================================================
-- MYS budget income: add "casual_client" as an income kind - clients who are
-- not under management and pay by the invoices MYS issues them. Only widens
-- the allowed values of mys_budget_income_lines.kind; no column, row or other
-- table is touched. Safe to re-run. NOT applied automatically: review it and
-- run it in the Supabase SQL editor. Until it is applied, saving a line of
-- this kind is refused by the database (every other kind keeps working).
-- ============================================================================

alter table public.mys_budget_income_lines
  drop constraint if exists mys_budget_income_lines_kind_check;

alter table public.mys_budget_income_lines
  add constraint mys_budget_income_lines_kind_check
  check (kind in ('management_fee', 'storage', 'commission', 'other', 'casual_client'));
