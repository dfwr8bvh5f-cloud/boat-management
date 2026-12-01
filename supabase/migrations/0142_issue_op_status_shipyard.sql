-- New execution status for technical issues / defects: "Shipyard" (shipyard) -
-- work that is being done at a shipyard. ADDITIVE: one new enum value, no row
-- changes. Postgres only allows using a new enum value after this statement
-- has committed, so run it on its own (the Supabase SQL editor does that).
alter type public.issue_op_status add value if not exists 'shipyard';
