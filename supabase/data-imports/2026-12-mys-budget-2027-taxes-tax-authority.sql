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
