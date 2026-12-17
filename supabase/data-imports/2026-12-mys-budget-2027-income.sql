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
