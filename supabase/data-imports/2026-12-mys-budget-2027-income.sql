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
--   3,000 per quarter, Eco Joy 15,194 yearly (next payment 1 Dec 2027).
--   Ma Belle is no longer a client - not included.
--   New clients: Andare Oltre 1,710, Zora Nua 1,710, Andare Avanti 1,472
--   (all from January), Under The Radar 2,280 (from March).
-- Total 205,478.00 for 2027.
-- NOT included: supplier commissions (amount not decided) and the profit on
-- behalf payments (already planned as billing minus cost in mys_budget_lines).
-- ============================================================================

with new_lines (kind, name, amount, months, notes) as (
  values
    ('management_fee', 'Lulu', 1350.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Samara', 1800.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Stephanie', 1550.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Roga Li', 1400.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Glosy', 1500.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Mintu (quarterly, paid in advance)', 3000.00, '{3,6,9,12}'::integer[], '3,000 per quarter, paid end of the month before the quarter'),
    ('management_fee', 'Eco Joy (yearly)', 15194.00, '{12}'::integer[], 'Yearly payment 1 Dec - next 1 Dec 2027'),
    ('storage', 'Samara - storage', 372.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('storage', 'Roga Li - storage', 93.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], null),
    ('management_fee', 'Andare Oltre (SV 60, Greece)', 1710.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from January'),
    ('management_fee', 'Zora Nua (SV 60, Croatia)', 1710.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from January'),
    ('management_fee', 'Andare Avanti (Lagoon 50, Greece)', 1472.00, '{1,2,3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from January'),
    ('management_fee', 'Under The Radar', 2280.00, '{3,4,5,6,7,8,9,10,11,12}'::integer[], 'New client from March')
)
insert into public.mys_budget_income_lines (year, kind, name, amount, months, notes)
select 2027, n.kind, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_income_lines l
  where l.year = 2027 and l.name = n.name
);
