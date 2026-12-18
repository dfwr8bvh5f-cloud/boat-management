-- DATA FIX (no schema change). Review before running - nothing here has been
-- applied automatically.
--
-- Boat expenses that MYS paid for and bills back to the boat (paid_by =
-- 'management', bill_to_mys) were created from a MYS expense with that MYS
-- expense's own payment method copied onto them (mirrorBoatPaymentExpense /
-- updateMysExpense). That is the method MYS used to pay its supplier, not how
-- the boat paid MYS back, so while the debt was still open the boat's bank /
-- cash balance already counted it as paid. The code no longer copies the
-- method; this clears it from the rows that already carry one, so they count
-- again only once the boat actually repays (syncMysDebtSettledStatus fills the
-- method in from the repayment).
--
-- Only touches an open debt that:
--   * was mirrored from a MYS expense (mys_expenses.linked_expense_id),
--   * has no repayment recorded against it, is not marked settled, is not
--     matched to a bank statement line, and is not on a paid invoice.
--
-- Preview exactly which rows will change (run this first):
--   select e.id, e.boat_id, e.description, e.amount, e.expense_date, e.payment_method
--   from public.expenses e
--   where <same WHERE clause as the update below>;

update public.expenses e
set payment_method = null
where e.paid_by = 'management'
  and e.bill_to_mys = true
  and e.status = 'approved'
  and e.is_payment_plan = false
  and e.parent_expense_id is null
  and e.archived_at is null
  and e.payment_method is not null
  and e.mys_charge_settled_at is null
  and e.bank_statement_line_id is null
  and exists (select 1 from public.mys_expenses m where m.linked_expense_id = e.id)
  and not exists (select 1 from public.mys_debt_settlements s where s.expense_id = e.id)
  and not exists (select 1 from public.mys_invoices i where i.id = e.mys_invoice_id and i.status = 'paid');
