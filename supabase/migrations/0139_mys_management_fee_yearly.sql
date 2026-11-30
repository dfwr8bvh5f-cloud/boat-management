-- Lets a recurring MYS charge (mys_management_fee_templates) bill yearly as well
-- as monthly/quarterly, and lets its billing date be edited from the
-- "Edit existing charges" window on /mys.
--
-- Additive only: no existing column is renamed or dropped and no row is
-- touched. Existing monthly/quarterly templates keep working unchanged.
--
-- 1. frequency may now also be 'yearly' (last_handled_period for a yearly
--    template is 'YYYY').
-- 2. trigger_month (1-12): the month a yearly template fires in, together with
--    trigger_day. Null for monthly/quarterly templates, which ignore it.
--    trigger_day (already present) is now also honoured by quarterly
--    templates - day of the month before the quarter starts - where null
--    keeps the old behaviour (last day of that month).
--
-- NOT applied automatically: review it and run it in the Supabase SQL editor.
-- Until it is applied, choosing "Yearly" in the window shows a save error and
-- changes nothing; monthly/quarterly editing works without it.
alter table public.mys_management_fee_templates
  drop constraint if exists mys_management_fee_templates_frequency_check;

alter table public.mys_management_fee_templates
  add constraint mys_management_fee_templates_frequency_check
  check (frequency in ('monthly', 'quarterly', 'yearly'));

alter table public.mys_management_fee_templates
  add column if not exists trigger_month integer check (trigger_month between 1 and 12);
