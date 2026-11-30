-- Billing start date for a recurring MYS charge (mys_management_fee_templates).
--
-- start_date is the earliest date a new charge of this rule can be scheduled:
-- the rule's frequency and billing day still decide the actual charge dates,
-- but no charge whose due date falls before start_date is ever offered.
-- Null (every existing row) means no restriction, so existing rules keep their
-- current schedule until a date is set. Charges already created are untouched.
--
-- Additive only: one nullable column, no existing data changed.
--
-- NOT applied automatically: review it and run it in the Supabase SQL editor.
-- Until it is applied, setting a start date shows a save error and changes
-- nothing; editing amount/frequency/billing day keeps working without it.
alter table public.mys_management_fee_templates
  add column if not exists start_date date;
