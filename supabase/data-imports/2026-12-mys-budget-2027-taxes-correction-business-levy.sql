-- ============================================================================
-- Correction: MYS budget 2027 - the tax authority 2025 payment is the BUSINESS
-- LEVY (Art. 31, Law 3986/2011), not income tax. DATA only, no schema change.
-- Requires migration 0143 and 2026-12-mys-budget-2027-taxes-tax-authority.sql.
-- Re-runnable: each UPDATE only touches a line that still has the old name.
--
-- Evidence (accountant's 2025 Form N): income tax is 0 (a loss of 22,662.29,
-- 19,752.34 tax loss carried forward); the only amount payable, 916.67, is
-- the business levy (line 911) = 11/12 of 1,000 for the 11 months of 2025.
-- So the 2026 levy for a full year should be about 1,000.
--
-- Amounts are NOT changed (the 1,000 in May is the owner's estimate; the
-- timing may instead be about 125 a month from filing, to be confirmed with
-- the accountant). Only names, subcategory and notes are corrected.
-- ============================================================================

update public.mys_budget_lines
set name = 'Business levy 2025 - installment 7 (29 Jan 2027)',
    subcategory = 'company_tax',
    notes = 'Tax authority statement 17 Dec 2026; levy on the 2025 return (Form N line 911)',
    updated_at = now()
where year = 2027 and category = 'taxes'
  and name = 'Income tax - 2025 return installment 7 (29 Jan 2027)';

update public.mys_budget_lines
set name = 'Business levy 2025 - installment 8 (26 Feb 2027)',
    subcategory = 'company_tax',
    notes = 'Tax authority statement 17 Dec 2026; levy on the 2025 return (Form N line 911)',
    updated_at = now()
where year = 2027 and category = 'taxes'
  and name = 'Income tax - 2025 return installment 8 (26 Feb 2027)';

update public.mys_budget_lines
set name = 'Business levy 2026 - annual payment (estimate)',
    subcategory = 'company_tax',
    notes = 'Owner estimate: about 1,000 around May 2027 (full year; 2025 was 916.67 = 11/12 of 1,000). Timing to confirm with the accountant: after filing it may be about 125 a month instead.',
    updated_at = now()
where year = 2027 and category = 'taxes'
  and name = 'Income tax 2026 - annual payment (estimate)';

-- Income tax itself: placeholder at 0.00 (nothing guessed). 2025 was a loss and
-- 19,752.34 of tax loss is carried forward against future profits.
with new_lines (category, subcategory, name, amount, months, notes) as (
  values
    ('taxes', 'income_tax', 'Income tax 2026 (waiting for accountant)', 0.00, '{5}'::integer[],
     '2025: loss, no income tax; 19,752.34 loss carried forward. Depends on the 2026 result - set amount and months when the accountant answers')
)
insert into public.mys_budget_lines (year, category, subcategory, name, amount, months, notes)
select 2027, n.category, n.subcategory, n.name, n.amount, n.months, n.notes
from new_lines n
where not exists (
  select 1 from public.mys_budget_lines l
  where l.year = 2027 and l.category = n.category and l.name = n.name
);
