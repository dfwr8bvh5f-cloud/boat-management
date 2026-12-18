# Handoff: MYS company budget 2027 (for the agent with app access)

Repo: `dfwr8bvh5f-cloud/boat-management`
Pull request: https://github.com/dfwr8bvh5f-cloud/boat-management/pull/435
Branch: `claude/lucid-hopper-ozne6c` -> base `claude/yacht-fleet-management-app-eht7gr`
Status: PR is open, mergeable, NOT merged. Nothing from it is live yet. This work was built in an environment with no access to Supabase or the deployed app, so none of it has been run against real data or seen in a browser.

## What the owner asked for
A 2027 company budget for MYS, like the boats' annual budget, by the existing MYS expense categories, plus expected income with monthly and annual target attainment, on the same page, with a year switcher. Plus a vertical left-side menu on MYS pages only (boat pages must not change), and an English printable income-vs-expenses report in the app's report style.

## Changes in the PR
1. Database (additive only, NOT applied by the PR; must be run manually in Supabase):
   - `supabase/migrations/0143_mys_budget.sql`: table `mys_budget_lines` + RLS (`is_management()`).
   - `supabase/migrations/0144_mys_budget_income.sql`: table `mys_budget_income_lines` + RLS.
2. Data (the owner ran the earlier files; the new `2026-12-mys-budget-2027-taxes-tax-authority.sql` has still to be run, it is also inside the run-all file):
   - `supabase/mys-budget-2027-run-all.sql` = 0143, 0144, then the 11 files in `supabase/data-imports/2026-12-mys-budget-2027-*.sql`. Re-runnable (skips existing year+category+name).
3. `/mys/budget` (`src/app/(app)/mys/budget/page.tsx`): `?year=` switcher (default 2027); operating total bar; category cards (Budgeted | Actual | Difference | %); behalf payments section (profit only, never counted as company expense); expected income card; income target attainment (paid supplier commissions + behalf-payment profit; management/storage fees shown as planned only, no actual); expected result; monthly table.
4. `/mys/budget/report`: printable English report (logo, company details, summary, per-line income and expense tables, 4 SVG charts, monthly table, assumptions). Link from `/mys/budget`.
5. Navigation: `src/components/mys-side-nav.tsx` + `src/app/(app)/mys/layout.tsx`: vertical menu on the physical left from `md` up on MYS pages; below `md` the old horizontal tab row stays. `TabLink` behaviour unchanged (only `TAB_ICONS` exported, `budget` icon added). `e2e/nav-map.ts` lists the new routes.
6. Supporting code: `src/lib/mys-budget.ts` (+ tests), `src/lib/actions/mys-budget*.ts`, `src/components/mys-budget-*.tsx`, types in `src/lib/types/database.ts`, i18n keys (he/en/el) in `src/lib/i18n/dictionaries.ts`.

## Expected numbers after the data is loaded (2027, EUR)
- Operating expenses: 370,046.05 (salaries 226,200; employee taxes 31,654.43; tax authority payments 1,371.67 = 2026 income tax estimate 1,000 in May + two 2025-return installments 229.19 in Jan/Feb + provisional payroll tax 142.48 in Feb; cars 35,130.96; bills 24,136.20; other operations 20,052.75; boat shows 13,000; other trips 3,500.04; branding 5,000.04; other 9,999.96; VAT line at 0).
- Expected income: management + storage fees 205,884.00; supplier commissions 49,000.44; behalf-payment profit 27,656.64. Total 282,541.08.
- Result: -87,504.97 (about -7,292 a month).

## What to do
1. Review and merge PR 435; deploy.
2. In Supabase confirm tables exist and are filled:
   `select count(*) from mys_budget_lines where year = 2027;` and `select count(*) from mys_budget_income_lines where year = 2027;`
   If 0143/0144 were not applied, run `supabase/mys-budget-2027-run-all.sql`.
3. Open `/mys/budget?year=2027` and `/mys/budget/report` and compare with the numbers above. Check the left menu on MYS pages (desktop) and that boat pages are unchanged.
4. Run `npm run build` and `npx vitest run`. Known failure that also fails without these changes: `src/lib/bank-statement-classify.test.ts` ("a category that just names an ordinary purchase type does not misfire as a withdrawal").

## Business rules to keep
- Behalf payments (boat_payment) are pass-through, not company expenses. Profit = client price - cost, only on rows that have a client price; rows without a price count no profit.
- Income amounts exclude VAT. Supplier commissions use the Sep-Nov 2026 collected average (4,083.37 a month).
- Never guess financial data; actual income is measured only from paid supplier commissions and priced behalf payments.

## Open items
- Income tax 2026 (about 1,000 in May 2027) is an owner estimate until the accountant answers. VAT stays 0.
- Additional car (500 a month) and two car upgrades (+300 each from March) are "under consideration" and included.
- Actuals for management and storage fees need a deterministic link between recorded income and clients.
