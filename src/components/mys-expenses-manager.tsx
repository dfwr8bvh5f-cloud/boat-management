"use client";

import { PageHeader } from "@/components/page-header";
import { AddToggleLabel } from "@/components/add-toggle-label";
import { useDocumentViewer } from "@/components/document-viewer";
import { CloseButton } from "@/components/close-button";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { Virtuoso } from "react-virtuoso";
import { ArrowLeftRight, Archive, ChevronDown, ChevronUp, Clock, Download, FileText, Filter, Info, Layers, ListChecks, Plus, ReceiptEuro, Repeat, Search, Sparkles, Trash2 } from "lucide-react";
import {
  createMysExpense,
  createMysExpensePaymentPlan,
  addMysExpensePlanPayment,
  deleteMysExpensePlan,
  createMysExpenseUploadUrl,
  updateMysExpense,
  deleteMysExpense,
  createMysClient,
  removeMysExpenseAttachment,
  removeMysExpenseReceipt,
} from "@/lib/actions/mys";
import { unarchiveMysExpense, updateMysExpenseDateOnly } from "@/lib/actions/mys-bank-statement";
import type { MysExpenseReconciliationFlag } from "@/components/mys-bank-reconciliation-manager";
import { AttachmentGroup } from "@/components/attachment-group";
import { ConfirmPopup } from "@/components/confirm-popup";
import { CustomSelect } from "@/components/custom-select";
import { DateInput } from "@/components/date-input";
import { ExpensePaymentPlanFields, PaymentRow, newPlanPaymentDraft, type PlanPaymentDraft } from "@/components/expense-payment-plan-fields";
import { FileChip } from "@/components/file-chip";
import { Modal } from "@/components/modal";
import { MysExpenseRow } from "@/components/mys-expense-row";
import { MysExpenseInvoiceLink, type ExpenseInvoiceLink } from "@/components/mys-expense-invoice-link";
import { MysRecurringExpensesPanel } from "@/components/mys-recurring-expenses-panel";
import { UploadButton } from "@/components/upload-button";
import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { compressImageToLimit, HeicUnsupportedError } from "@/lib/image-compress";
import { scanReceiptToPdf } from "@/lib/scan-to-pdf";
import { useFileDrop } from "@/lib/use-file-drop";
import { createClient } from "@/lib/supabase/client";
import { downloadXlsx } from "@/lib/xlsx-export";
import { downloadPdf } from "@/lib/pdf-export";
import { LOCALE_INFO } from "@/lib/i18n/constants";
import { useZipDownload } from "@/lib/hooks/use-zip-download";
import { MAX_SCAN_FILE_BYTES } from "@/lib/upload";
import {
  getMysExpenseCategoryLabels,
  getMysSubcategoryLabels,
  MYS_EXPENSE_CATEGORIES,
  MYS_MARKUP_PRESET_PERCENTAGES,
  MYS_SUBCATEGORIES_BY_CATEGORY,
  getPaymentLabels,
  PAYMENT_METHODS,
  TRIP_UPCOMING_TEXT_COLOR,
} from "@/lib/labels";
import { addMonthsClampedISO, formatDateDisplay, isDateFarFromToday, todayLocalISO } from "@/lib/date-format";
import { formatAmount, formatCurrency, round2 } from "@/lib/money";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { MysExpense, MysExpenseCategory, MysExpenseRecurringTemplate, PaymentMethod, RecurrenceFrequency } from "@/lib/types/database";
import { INPUT_CLASS_COMPACT, SEARCH_INPUT_CLASS } from "@/lib/ui-classes";

const inputClass = INPUT_CLASS_COMPACT;
// textarea needs its fixed single-line height overridden to actually grow
// to `rows`, since INPUT_CLASS_COMPACT's h-8 is meant for one-line fields.
const textareaClass = `${INPUT_CLASS_COMPACT} h-auto resize-none py-1.5`;

// Sentinel option value for the "add a new client/boat" row pinned to the
// top of the client picker - picking it opens the inline add-client form
// instead of setting clientNameValue, so it can never collide with a real
// (user-typed) client/boat name.
const NEW_CLIENT_OPTION_VALUE = "__new_client__";

export type MysExpenseWithUrl = MysExpense & {
  // Only the fleet-wide expenses page fills this (client-billed expenses whose
  // debt can be attached to an issued invoice).
  invoiceLink?: ExpenseInvoiceLink | null;
  receiptUrl: string | null;
  linkedBoatName: string | null;
  attachments: { id: string; path: string; url: string }[];
};

type CompleteMysExpense = MysExpenseWithUrl & { expense_date: string };

// Same "incomplete" rule as the boat side's own isCompleteExpense
// (expenses-manager.tsx) - a missing date or payment method breaks balance
// math, so an expense missing either stays pinned in its own section at the
// top of the list instead of mixing into the regular (filterable) one.
function isCompleteMysExpense(e: MysExpenseWithUrl): e is CompleteMysExpense {
  return e.expense_date != null && e.payment_method != null;
}

type ReceiptScanResult = { amount?: number | null; expense_date?: string | null; invoice_number?: string | null };

// Mirrors mys-expense-row.tsx's own file list (legacy receipt_path column
// alongside whatever's in mys_expense_attachments) - shared here so the
// bulk "download selected" button agrees with what each row actually shows.
function getReceiptFiles(e: MysExpenseWithUrl): { id: string; url: string }[] {
  const fromTable = e.attachments;
  const legacyEntry = e.receiptUrl && !fromTable.some((a) => a.path === e.receipt_path) ? [{ id: `${e.id}-receipt-legacy`, url: e.receiptUrl }] : [];
  return [...legacyEntry, ...fromTable.map((a) => ({ id: a.id, url: a.url }))];
}

export function MysExpensesManager({
  expenses,
  archivedExpenses = [],
  clientNames,
  recurringTemplates = [],
  locale,
  reconciliationFlags,
  issuedInvoiceChoices = [],
  draftInvoiceChoices = [],
}: {
  draftInvoiceChoices?: { number: string; matchNames: string[] }[];
  // Only the fleet-wide expenses page fills this: issued invoices a NEW
  // "Behalf payment" can be attached to as it is saved.
  issuedInvoiceChoices?: { id: string; number: string; status: string; gross: number; remaining: number; matchNames: string[] }[];
  expenses: MysExpenseWithUrl[];
  archivedExpenses?: MysExpenseWithUrl[];
  clientNames: string[];
  recurringTemplates?: MysExpenseRecurringTemplate[];
  locale: Locale;
  reconciliationFlags?: Record<string, MysExpenseReconciliationFlag>;
}) {
  const { openDocument } = useDocumentViewer();
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const { startTransition, router } = useRefreshTransition();
  const categoryLabels = getMysExpenseCategoryLabels(locale);
  const subcategoryLabels = getMysSubcategoryLabels(locale);
  const paymentLabels = getPaymentLabels(locale);
  const reconciliationFlagLabels: Record<MysExpenseReconciliationFlag["type"], string> = {
    date_mismatch: t("reconciliation_flag_date_mismatch"),
    amount_mismatch: t("reconciliation_flag_amount_mismatch"),
    missing: t("reconciliation_flag_missing"),
    matched: t("reconciliation_flag_matched"),
  };
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [applyingDateId, setApplyingDateId] = useState<string | null>(null);
  const applySuggestedDate = async (expenseId: string, suggestedDate: string) => {
    setApplyingDateId(expenseId);
    try {
      await updateMysExpenseDateOnly(expenseId, suggestedDate);
      startTransition(() => {
        router.refresh();
        setApplyingDateId(null);
      });
    } catch (e) {
      setApplyingDateId(null);
      throw e;
    }
  };

  // deleteMysExpense can refuse (e.g. its mirrored boat expense was already
  // invoiced/bank-reconciled on the boat's side) - a plain <form action>
  // has nowhere to catch that throw, so it crashed the whole page instead
  // of showing her why. Run it as a click handler instead so the refusal
  // shows as an inline message.
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; receiptPath: string | null } | null>(null);
  const doDeleteExpense = async (id: string, receiptPath: string | null) => {
    setDeleteError(null);
    setDeletingId(id);
    try {
      const result = await deleteMysExpense(id, receiptPath);
      if (result?.error) {
        setDeleteError(result.error);
        setDeletingId(null);
        return;
      }
      startTransition(() => {
        router.refresh();
        setDeletingId(null);
      });
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : t("save_failed"));
      setDeletingId(null);
    }
  };

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<MysExpenseWithUrl | null>(null);
  // Set instead of saving immediately when date/category/payment_method are
  // left blank - same missing-fields confirm as the boat side's own
  // expenses form (expenses-manager.tsx).
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);
  // No default category/date - "not decided yet" is a real, neutral state,
  // same as the boat side's own expenses (0058_expense_category_optional.sql,
  // 0021_expense_draft_warranty.sql) - forcing a stand-in like "other" or
  // today's date hid genuine "needs a category/date" items.
  const [categoryValue, setCategoryValue] = useState<MysExpenseCategory | "">("");
  const [attachInvoiceId, setAttachInvoiceId] = useState("");
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  // Set when a new expense was saved but the optional invoice attach was refused.
  const [attachNotice, setAttachNotice] = useState<string | null>(null);
  const [subcategoryValue, setSubcategoryValue] = useState("");
  const [paymentValue, setPaymentValue] = useState<PaymentMethod | "">("");
  const [dateValue, setDateValue] = useState("");
  const [pendingDateValue, setPendingDateValue] = useState<string | null>(null);
  const onExpenseDateChange = (iso: string) => {
    if (iso && isDateFarFromToday(iso)) setPendingDateValue(iso);
    else setDateValue(iso);
  };
  const [amountValue, setAmountValue] = useState("");
  const [clientNameValue, setClientNameValue] = useState("");
  const [markupPercentValue, setMarkupPercentValue] = useState("");
  const [markupCustomMode, setMarkupCustomMode] = useState(false);
  // Alternative to picking a markup% directly: type the final charge price
  // and let the percentage derive itself from it, live, as a pure computed
  // value (never written into markupPercentValue until she actually
  // switches back to percent mode - see that toggle button below) - so
  // markup_percent (the field actually submitted, see readMysExpenseFields,
  // src/lib/actions/mys.ts) has one real source of truth per mode instead
  // of two state variables racing to update each other.
  const [pricingMode, setPricingMode] = useState<"percent" | "price">("percent");
  const [priceValue, setPriceValue] = useState("");
  // Rounded to 6 decimals, not 2 - this is the value actually submitted as
  // markup_percent (see effectiveMarkupPercent below and the hidden input
  // it feeds) and copied verbatim into percent mode's own editable field
  // when she switches tabs. Rounding it to 2 decimals here looked harmless
  // but wasn't: typing a round target price like 800 on a 600 cost implies
  // a repeating 33.3333...%, and storing only "33.33" then re-deriving the
  // client price from THAT (amount * 1.3333) lands on 799.98, not 800 -
  // confirmed live as exactly the drift she reported. 6 decimals keeps the
  // round-trip accurate to well under a cent for any realistic amount,
  // without the custom-percent field showing a long run of noisy digits.
  const derivedPercentFromPrice = useMemo(() => {
    const amount = Number(amountValue) || 0;
    const price = Number(priceValue) || 0;
    if (amount > 0 && priceValue) return Math.round(((price - amount) / amount) * 100 * 1e6) / 1e6;
    return null;
  }, [amountValue, priceValue]);
  const effectiveMarkupPercent = pricingMode === "price" ? (derivedPercentFromPrice != null ? String(derivedPercentFromPrice) : "") : markupPercentValue;
  const previewProfit = useMemo(() => {
    if (pricingMode !== "price" || derivedPercentFromPrice == null) return null;
    const amount = Number(amountValue) || 0;
    const price = Number(priceValue) || 0;
    if (price <= amount) return null;
    // Rounded to 2 decimals here, same as everywhere else a percentage is
    // shown - only the submitted value above needs the extra precision,
    // this text is read by a human.
    return { percent: round2(derivedPercentFromPrice), amount: round2(price - amount) };
  }, [pricingMode, derivedPercentFromPrice, amountValue, priceValue]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringNextDate, setRecurringNextDate] = useState("");
  const [recurringFrequency, setRecurringFrequency] = useState<RecurrenceFrequency>("monthly");
  const [recurringEndDate, setRecurringEndDate] = useState("");

  // Payment plan (installments): a NEW expense can be saved as a plan - one
  // grouping header plus one ordinary expense per payment staged below (see
  // createMysExpensePaymentPlan, src/lib/actions/mys.ts). Not offered when
  // editing an existing expense.
  const [isPaymentPlan, setIsPaymentPlan] = useState(false);
  const [planPayments, setPlanPayments] = useState<PlanPaymentDraft[]>(() => [newPlanPaymentDraft()]);
  // Adding one more payment to an already-saved plan, from its card above the list.
  const [addingPlanId, setAddingPlanId] = useState<string | null>(null);
  const [addPaymentDraft, setAddPaymentDraft] = useState<PlanPaymentDraft>(() => newPlanPaymentDraft());
  const [addPaymentSaving, setAddPaymentSaving] = useState(false);
  const [addPaymentError, setAddPaymentError] = useState<string | null>(null);
  const [pendingPlanDelete, setPendingPlanDelete] = useState<{ id: string; count: number; total: number } | null>(null);
  const [deletingPlanId, setDeletingPlanId] = useState<string | null>(null);
  const startAddPlanPayment = (planId: string) => {
    setAddingPlanId(planId);
    setAddPaymentDraft(newPlanPaymentDraft());
    setAddPaymentError(null);
  };
  const doSavePlanPayment = async (planId: string) => {
    setAddPaymentError(null);
    setAddPaymentSaving(true);
    try {
      const fd = new FormData();
      fd.append("payment_amount", addPaymentDraft.amount);
      fd.append("payment_payment_method", addPaymentDraft.paymentMethod);
      fd.append("payment_expense_date", addPaymentDraft.date);
      fd.append("payment_proof_path", addPaymentDraft.proofPath ?? "");
      await addMysExpensePlanPayment(planId, fd);
      setAddingPlanId(null);
      startTransition(() => {
        router.refresh();
        setAddPaymentSaving(false);
      });
    } catch (e) {
      setAddPaymentError(e instanceof Error ? e.message : t("save_failed"));
      setAddPaymentSaving(false);
    }
  };
  const doDeletePlan = async (planId: string) => {
    setDeleteError(null);
    setDeletingPlanId(planId);
    try {
      const result = await deleteMysExpensePlan(planId);
      if (result?.error) {
        setDeleteError(result.error);
        setDeletingPlanId(null);
        return;
      }
      startTransition(() => {
        router.refresh();
        setDeletingPlanId(null);
      });
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : t("save_failed"));
      setDeletingPlanId(null);
    }
  };

  // Ensures the form (wherever it renders - see renderExpenseForm below) is
  // actually scrolled into view once opened, rather than relying on it
  // already being on-screen.
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (showForm) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [showForm]);

  const [showAddClientForm, setShowAddClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [addClientError, setAddClientError] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);

  // Receipt/invoice upload + AI scan - mirrors QuickExpenseForm's receipt
  // flow (src/components/quick-expense-form.tsx) and the boat side's own
  // multi-file support (expenses-manager.tsx): each newly-picked file is
  // uploaded straight to storage and only its path is held here, so more
  // than one invoice can attach to the same expense (mys_expense_attachments,
  // see 0109_mys_expense_attachments.sql) - mys_expenses.receipt_path stays
  // as the legacy single/first-file column for backward compatibility.
  const receiptRef = useRef<HTMLInputElement>(null);
  const invoiceNumberRef = useRef<HTMLInputElement>(null);
  const [receiptFiles, setReceiptFiles] = useState<{ path: string; name: string }[]>([]);
  const [removingReceipt, setRemovingReceipt] = useState(false);
  const [removingAttachmentId, setRemovingAttachmentId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const [scanOk, setScanOk] = useState(false);

  // Same search box the boat Expenses page has (same placeholder/icon,
  // same name-or-price matching) plus the payment-method/category
  // multi-select pill filter (togglePayFilter/toggleCatFilter, showFilters
  // toggle) - all three combine on filteredExpenses below.
  const [search, setSearch] = useState("");
  const deferredSearchTerm = useDeferredValue(search.trim().toLowerCase());
  const [payFilter, setPayFilter] = useState<PaymentMethod[]>([]);
  const [catFilter, setCatFilter] = useState<MysExpenseCategory[]>([]);
  // Only meaningful for a category that actually has subcategories (taxes,
  // bills, operational_supplies) - narrows further within whichever
  // categories are currently selected above, rather than being its own
  // independent filter.
  const [subFilter, setSubFilter] = useState<string[]>([]);
  // Only meaningful for the "boat_payment" (Behalf payment) category, which
  // has no subcategories of its own - narrows by which client it was billed
  // to instead, same idea as subFilter above.
  const [clientFilterSel, setClientFilterSel] = useState<string[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const togglePayFilter = (k: PaymentMethod) => setPayFilter((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const toggleCatFilter = (k: MysExpenseCategory) =>
    setCatFilter((prev) => {
      if (prev.includes(k)) {
        // Deselecting a category drops its subcategory/client selections
        // too - otherwise they'd keep silently narrowing the list even
        // with no visible pill left showing they're still active.
        setSubFilter((prevSub) => prevSub.filter((s) => !(MYS_SUBCATEGORIES_BY_CATEGORY[k] ?? []).includes(s)));
        if (k === "boat_payment") setClientFilterSel([]);
        return prev.filter((x) => x !== k);
      }
      return [...prev, k];
    });
  const toggleSubFilter = (s: string) => setSubFilter((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  const toggleClientFilter = (name: string) => setClientFilterSel((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  const activeFilterCount = payFilter.length + catFilter.length + subFilter.length + clientFilterSel.length + (fromDate ? 1 : 0) + (toDate ? 1 : 0);
  // Pinned in their own section above the regular list (see render below)
  // instead of mixed in here - date/payment-method filters below wouldn't
  // make sense against a row missing either field anyway.
  //
  // A payment plan's header row (is_payment_plan) is only a grouping record -
  // it gets its own section above and never appears here (nor in any total,
  // search or export); each of its payments is an ordinary expense row.
  const planHeaders = expenses.filter((e) => e.is_payment_plan);
  const regularExpenses = expenses.filter((e) => !e.is_payment_plan);
  const planPaymentsByPlanId = new Map<string, MysExpenseWithUrl[]>();
  for (const e of regularExpenses) {
    if (!e.parent_expense_id) continue;
    planPaymentsByPlanId.set(e.parent_expense_id, [...(planPaymentsByPlanId.get(e.parent_expense_id) ?? []), e]);
  }
  const pendingDrafts = regularExpenses.filter((e) => !isCompleteMysExpense(e));
  // A future-dated expense is already complete (date + payment method), just not
  // due yet: shown in its own section like on the boat expenses page, and kept
  // out of the regular list and its total until its date arrives.
  const today = todayLocalISO();
  const futureExpenses = regularExpenses.filter(isCompleteMysExpense).filter((e) => e.expense_date > today);
  const filteredExpenses = regularExpenses.filter(isCompleteMysExpense).filter(
    (e) =>
      e.expense_date <= today &&
      (payFilter.length === 0 || (e.payment_method != null && payFilter.includes(e.payment_method))) &&
      (catFilter.length === 0 || (e.category != null && catFilter.includes(e.category))) &&
      (subFilter.length === 0 || (e.subcategory != null && subFilter.includes(e.subcategory))) &&
      (clientFilterSel.length === 0 || (e.client_name != null && clientFilterSel.includes(e.client_name))) &&
      (fromDate === "" || (e.expense_date != null && e.expense_date >= fromDate)) &&
      (toDate === "" || (e.expense_date != null && e.expense_date <= toDate)) &&
      (deferredSearchTerm === "" ||
        e.description.toLowerCase().includes(deferredSearchTerm) ||
        String(e.amount).includes(deferredSearchTerm) ||
        (e.client_name ?? "").toLowerCase().includes(deferredSearchTerm) ||
        (e.invoice_number ?? "").toLowerCase().includes(deferredSearchTerm) ||
        (e.notes ?? "").toLowerCase().includes(deferredSearchTerm))
  );

  const total = filteredExpenses.reduce((s, e) => s + e.amount, 0);

  // Lets her check off a set of rows (e.g. a filtered date range) and
  // download their receipt/invoice files together as one zip, instead of
  // opening each one individually - same selection+download pattern
  // expenses-manager.tsx already uses on the boat side.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedExpenseIds, setSelectedExpenseIds] = useState<Set<string>>(new Set());
  const toggleSelectMode = () => {
    setSelectMode((s) => !s);
    setSelectedExpenseIds(new Set());
  };
  const toggleExpenseSelected = (id: string) =>
    setSelectedExpenseIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const selectedExpensesTotal = filteredExpenses.filter((e) => selectedExpenseIds.has(e.id)).reduce((s, e) => s + e.amount, 0);
  const selectedReceiptFiles = filteredExpenses
    .filter((e) => selectedExpenseIds.has(e.id))
    .flatMap((e) =>
      getReceiptFiles(e).map((f, i) => ({
        url: f.url,
        baseName: `${e.expense_date ?? ""}_${e.description}${i > 0 ? `_${i + 1}` : ""}`.replace(/[^\w.\-]+/g, "_").slice(0, 80) || f.id,
      }))
    );
  const {
    download: downloadSelectedFiles,
    downloading: downloadingFiles,
    progress: downloadProgress,
    failedCount: downloadFailedCount,
    firstErrorDetail: downloadFirstErrorDetail,
  } = useZipDownload();

  const exportHeader = [
    t("date"),
    t("description"),
    t("category"),
    t("mys_client_name_label"),
    t("mys_markup_percent_label"),
    t("mys_client_price_label"),
    t("payment_method"),
    t("amount"),
    t("invoice_number"),
    t("new_expense_notes"),
  ];
  const exportRows = () =>
    filteredExpenses.map((e) => [
      e.expense_date ?? "",
      e.description,
      e.category ? `${categoryLabels[e.category]}${e.subcategory ? ` (${subcategoryLabels[e.subcategory] ?? e.subcategory})` : ""}` : t("not_set_yet"),
      e.client_name ?? "",
      e.markup_percent != null ? round2(e.markup_percent) : "",
      e.client_price ?? "",
      e.payment_method ? paymentLabels[e.payment_method] : "",
      e.amount,
      e.invoice_number ?? "",
      e.notes ?? "",
    ]);
  const exportExcel = () => downloadXlsx("mys-expenses.xlsx", exportHeader, exportRows());
  const exportPdf = () => downloadPdf(t("mys_expenses_title"), exportHeader, exportRows(), LOCALE_INFO[locale].dir);

  // One row of the "pending" or "future" section (the regular list below is
  // virtualized and renders its own rows).
  const renderSectionRow = (e: MysExpenseWithUrl, isDraft: boolean) => {
    const flag = reconciliationFlags?.[e.id];
    if (editingRowId === e.id) return <div key={e.id}>{renderExpenseForm()}</div>;
    return (
      <div key={e.id} className="flex items-center gap-1.5">
        {selectMode && (
          <input
            type="checkbox"
            checked={selectedExpenseIds.has(e.id)}
            onChange={() => toggleExpenseSelected(e.id)}
            aria-label={t("select_row_word")}
            className="h-4 w-4 shrink-0 accent-fleet-teal"
          />
        )}
        <div className="min-w-0 flex-1">
          <MysExpenseRow
            isDraft={isDraft}
            e={e}
            flag={flag}
            t={t}
            categoryLabels={categoryLabels}
            subcategoryLabels={subcategoryLabels}
            paymentLabels={paymentLabels}
            reconciliationFlagLabels={reconciliationFlagLabels}
            applyingDateId={applyingDateId}
            applySuggestedDate={applySuggestedDate}
            startEdit={startEdit}
            deletingId={deletingId}
            setPendingDelete={setPendingDelete}
          />
        </div>
      </div>
    );
  };

  // One row of the "pending" or "future" section (the regular list below is
  // virtualized and renders its own rows).
  const renderSectionRow = (e: MysExpenseWithUrl, isDraft: boolean) => {
    const flag = reconciliationFlags?.[e.id];
    if (editingRowId === e.id) return <div key={e.id}>{renderExpenseForm()}</div>;
    return (
      <div key={e.id} className="flex items-center gap-1.5">
        {selectMode && (
          <input
            type="checkbox"
            checked={selectedExpenseIds.has(e.id)}
            onChange={() => toggleExpenseSelected(e.id)}
            aria-label={t("select_row_word")}
            className="h-4 w-4 shrink-0 accent-fleet-teal"
          />
        )}
        <div className="min-w-0 flex-1">
          <MysExpenseRow
            isDraft={isDraft}
            e={e}
            flag={flag}
            t={t}
            categoryLabels={categoryLabels}
            subcategoryLabels={subcategoryLabels}
            paymentLabels={paymentLabels}
            reconciliationFlagLabels={reconciliationFlagLabels}
            applyingDateId={applyingDateId}
            applySuggestedDate={applySuggestedDate}
            startEdit={startEdit}
            deletingId={deletingId}
            setPendingDelete={setPendingDelete}
          />
        </div>
      </div>
    );
  };

  const subcategoryOptions = categoryValue ? (MYS_SUBCATEGORIES_BY_CATEGORY[categoryValue] ?? []) : [];
  const isBoatPayment = categoryValue === "boat_payment";
  // Issued invoices of the picked client a NEW Behalf payment can be attached to.
  const attachWanted = clientNameValue.trim().toLowerCase();
  const attachMatches = (names: string[]) => names.some((n) => n.trim().toLowerCase() === attachWanted);
  const attachOptions = !editing && attachWanted ? issuedInvoiceChoices.filter((i) => attachMatches(i.matchNames)) : [];
  const attachDrafts = !editing && attachWanted ? draftInvoiceChoices.filter((i) => attachMatches(i.matchNames)) : [];
  const attachChosen = attachOptions.find((o) => o.id === attachInvoiceId);
  // Already paid through an issued invoice: no client markup is entered here
  // (the invoice carries the price), so the markup controls are hidden and
  // nothing from them is submitted.
  const markupHidden = Boolean(attachChosen);
  // Live preview only - the real client_price stored on save is always
  // computed server-side (see readMysExpenseFields, src/lib/actions/mys.ts):
  // from the typed price verbatim in "Charge price" mode, or from
  // amount/markup_percent otherwise - never trusted from here either way.
  const previewClientPrice = useMemo(() => {
    const amount = Number(amountValue) || 0;
    const percent = Number(markupPercentValue);
    if (!amount || !markupPercentValue || Number.isNaN(percent)) return null;
    return round2(amount * (1 + percent / 100));
  }, [amountValue, markupPercentValue]);

  // Only the fields specific to the category just left - the amount is
  // shared across every category and must survive a switch between them.
  const resetCategorySpecificState = () => {
    setSubcategoryValue("");
    setClientNameValue("");
    setMarkupPercentValue("");
    setMarkupCustomMode(false);
    setPricingMode("percent");
    setPriceValue("");
  };

  const startNew = () => {
    setEditing(null);
    setCategoryValue("");
    setPaymentValue("");
    setDateValue("");
    setPendingDateValue(null);
    setAmountValue("");
    setSaveError(null);
    resetCategorySpecificState();
    setReceiptFiles([]);
    setRemoveError(null);
    setScanMsg(null);
    setIsRecurring(false);
    setRecurringNextDate("");
    setRecurringFrequency("monthly");
    setRecurringEndDate("");
    setIsPaymentPlan(false);
    setPlanPayments([newPlanPaymentDraft()]);
    setShowForm(true);
  };
  const startEdit = (e: MysExpenseWithUrl) => {
    setEditing(e);
    setCategoryValue(e.category ?? "");
    setSubcategoryValue(e.subcategory ?? "");
    setPaymentValue(e.payment_method ?? "");
    setDateValue(e.expense_date ?? "");
    setPendingDateValue(null);
    setAmountValue(String(e.amount));
    setClientNameValue(e.client_name ?? "");
    const markupStr = e.markup_percent != null ? String(e.markup_percent) : "";
    setMarkupPercentValue(markupStr);
    setMarkupCustomMode(markupStr !== "" && !MYS_MARKUP_PRESET_PERCENTAGES.some((p) => String(p) === markupStr));
    setPricingMode("percent");
    setPriceValue("");
    setReceiptFiles([]);
    setRemoveError(null);
    setScanMsg(null);
    setSaveError(null);
    setIsRecurring(false);
    setRecurringNextDate("");
    setRecurringFrequency("monthly");
    setRecurringEndDate("");
    setIsPaymentPlan(false);
    setShowForm(true);
  };
  const closeForm = () => {
    setAttachInvoiceId("");
    setShowAttachPicker(false);
    setShowForm(false);
    setEditing(null);
    setSaveError(null);
    setPendingDateValue(null);
    setPendingFormData(null);
    setIsPaymentPlan(false);
    setPlanPayments([newPlanPaymentDraft()]);
  };

  // Only names the fields actually missing on this attempt - same helper as
  // the boat side's own missingFieldLabels (expenses-manager.tsx).
  const missingFieldLabels = () =>
    [!dateValue && t("date"), !categoryValue && t("category"), !paymentValue && t("payment_method")].filter(Boolean).join(" / ");

  const doSave = async (formData: FormData) => {
    setSaveError(null);
    if (isBoatPayment && !clientNameValue) {
      setSaveError(t("mys_client_required"));
      return;
    }
    // A recurring expense with no next-occurrence date can't schedule
    // anything at all (maybeCreateMysRecurringTemplate silently skips
    // creating the template when this is empty) - block the save outright
    // rather than letting it look like it worked while nothing was ever
    // scheduled. Mirrors the same guard on the boat-side form
    // (expenses-manager.tsx / quick-expense-form.tsx).
    if (isRecurring && !recurringNextDate) {
      setSaveError(t("recurring_date_required"));
      return;
    }
    setSaving(true);
    try {
      // Receipts are already uploaded (see onReceiptFile) - only their
      // storage paths ride along in the save request now.
      receiptFiles.forEach((f) => formData.append("receipt_paths", f.path));
      if (editing) await updateMysExpense(editing.id, formData);
      else if (isPaymentPlan) await createMysExpensePaymentPlan(formData);
      else {
        const res = await createMysExpense(formData);
        if (res?.attachError) setAttachNotice(res.attachError);
      }
      setSaving(false);
      setSaved(true);
      // Show the confirmation inside the button itself for a moment
      // before actually closing the form, instead of closing
      // immediately with no visual feedback that it succeeded.
      setTimeout(() => {
        setSaved(false);
        closeForm();
      }, 1400);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : t("save_failed"));
      setSaving(false);
    }
  };

  // AI-scans a photographed/PDF receipt for amount, date, and invoice
  // number (never description or category - those stay hand-entered, see
  // the prompt in /api/scan-receipt), then uploads the receipt itself
  // straight to storage. Mirrors QuickExpenseForm.onReceiptFile, trimmed to
  // no camera/boat-matching (none of that applies here) - called once per
  // file when more than one is picked together (see the file input below).
  const onReceiptFile = async (file: File | undefined) => {
    if (!file) return;
    setScanning(true);
    setScanMsg(null);
    let converted: File, forScan: File;
    try {
      [converted, forScan] = await Promise.all([
        scanReceiptToPdf(file, MAX_SCAN_FILE_BYTES),
        compressImageToLimit(file, MAX_SCAN_FILE_BYTES),
      ]);
    } catch (e) {
      setScanOk(false);
      setScanMsg(e instanceof HeicUnsupportedError ? t("heic_not_supported") : e instanceof Error ? e.message : String(e));
      setScanning(false);
      return;
    }
    if (forScan.size > MAX_SCAN_FILE_BYTES) {
      setScanOk(true);
      setScanMsg(t("scan_file_too_large_uploaded"));
    } else {
      try {
        const body = new FormData();
        body.set("file", forScan);
        const res = await fetch("/api/scan-receipt", { method: "POST", body });
        const data = await res.json();
        if (!res.ok || data.error) {
          setScanOk(false);
          setScanMsg(data.error ?? t("scan_fail"));
        } else {
          const result: ReceiptScanResult = data.result ?? {};
          if (result.amount != null && amountValue.trim() === "") setAmountValue(String(result.amount));
          if (result.invoice_number && invoiceNumberRef.current && !invoiceNumberRef.current.value.trim()) {
            invoiceNumberRef.current.value = result.invoice_number;
          }
          if (result.expense_date) setDateValue(result.expense_date);
          setScanOk(true);
          setScanMsg(t("scan_ok"));
        }
      } catch {
        setScanOk(false);
        setScanMsg(t("scan_connect_fail"));
      }
    }
    try {
      const { path, token } = await createMysExpenseUploadUrl(converted.name);
      const supabase = createClient();
      const { error: uploadError } = await supabase.storage.from("receipts").uploadToSignedUrl(path, token, converted);
      if (uploadError) throw uploadError;
      setReceiptFiles((prev) => [...prev, { path, name: converted.name }]);
    } catch (e) {
      setScanOk(false);
      setScanMsg(e instanceof Error ? e.message : t("upload_failed"));
    }
    setScanning(false);
  };
  const { dragging: receiptDragging, dropHandlers: receiptDropHandlers } = useFileDrop((file) => onReceiptFile(file));
  const removePendingReceipt = (index: number) => setReceiptFiles((prev) => prev.filter((_, i) => i !== index));

  const removeExistingReceipt = async () => {
    if (!editing) return;
    setRemovingReceipt(true);
    setRemoveError(null);
    try {
      await removeMysExpenseReceipt(editing.id);
      setEditing((prev) => (prev ? { ...prev, receiptUrl: null, receipt_path: null } : prev));
    } catch {
      setRemoveError(t("remove_file_failed"));
    } finally {
      setRemovingReceipt(false);
    }
  };

  const removeAttachment = async (attachment: { id: string; path: string }) => {
    setRemovingAttachmentId(attachment.id);
    setRemoveError(null);
    try {
      await removeMysExpenseAttachment(attachment.id, attachment.path);
      setEditing((prev) => (prev ? { ...prev, attachments: prev.attachments.filter((a) => a.id !== attachment.id) } : prev));
    } catch {
      setRemoveError(t("remove_file_failed"));
    } finally {
      setRemovingAttachmentId(null);
    }
  };

  const doAddClient = async (formData: FormData) => {
    setAddClientError(null);
    setSavingClient(true);
    try {
      await createMysClient(formData);
      setShowAddClientForm(false);
      setNewClientName("");
    } catch (e) {
      setAddClientError(e instanceof Error ? e.message : t("save_failed"));
    } finally {
      setSavingClient(false);
    }
  };

  const editingRowId = editing?.id ?? null;

  // Rendered either at the top of the page (adding a new expense - no row
  // to anchor to yet) or inline in place of the row being edited, so
  // editing never opens invisibly off-screen above a long, scrolled-down
  // list - it appears exactly where she clicked.
  const renderExpenseForm = () => (
        <form
          key="expense-form"
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault();
            // A recurring expense with no next-occurrence date can't
            // schedule anything at all - blocks outright, same as doSave's
            // own guard, but before the missing-fields confirm so the two
            // never stack into a confirm-then-error sequence.
            if (isRecurring && !recurringNextDate) {
              setSaveError(t("recurring_date_required"));
              return;
            }
            const formData = new FormData(e.currentTarget);
            // A plan's date/method live on each payment, not on the expense.
            if (!isPaymentPlan && (!dateValue || !categoryValue || !paymentValue)) {
              setPendingFormData(formData);
              return;
            }
            doSave(formData);
          }}
          className="mx-auto flex w-full max-w-2xl flex-col gap-3 rounded-xl border border-fleet-border bg-white p-4"
        >
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-fleet-ink">{t("scan_upload")}</label>
            <input
              ref={receiptRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={async (e) => {
                const files = Array.from(e.target.files ?? []);
                for (const file of files) await onReceiptFile(file);
              }}
            />
            <UploadButton
              onClick={() => receiptRef.current?.click()}
              dropHandlers={receiptDropHandlers}
              dragging={receiptDragging}
              busy={scanning}
              done={receiptFiles.length > 0}
              fullWidth={false}
              label={t("scan_upload")}
              busyLabel={t("scanning")}
              doneLabel={t("add_another_file")}
              disabled={scanning}
            />
            {scanMsg && (
              <div className={`flex items-center gap-1 text-xs ${scanOk ? "text-fleet-moss-text" : "text-fleet-coral-text"}`}>
                <Sparkles size={14} /> {scanMsg}
              </div>
            )}
            {(() => {
              // Always shows the legacy receipt_path file alongside whatever's
              // in mys_expense_attachments, rather than treating them as
              // alternatives - same reasoning as the boat side's own list row.
              const fromTable = editing?.attachments ?? [];
              const legacyVisible = Boolean(editing?.receiptUrl) && !fromTable.some((a) => a.path === editing?.receipt_path);
              if (receiptFiles.length === 0 && !legacyVisible && fromTable.length === 0) return null;
              return (
                <div className="flex flex-wrap items-start gap-2">
                  {receiptFiles.map((f, i) => (
                    <FileChip
                      key={`pending-${i}`}
                      icon={<ReceiptEuro size={14} className="shrink-0" />}
                      name={f.name}
                      onRemove={() => removePendingReceipt(i)}
                      removeLabel={t("remove_word")}
                    />
                  ))}
                  {legacyVisible && (
                    <FileChip
                      icon={<ReceiptEuro size={14} className="shrink-0" />}
                      name={t("view_receipt")}
                      href={editing!.receiptUrl!}
                      onRemove={removeExistingReceipt}
                      removing={removingReceipt}
                      removeLabel={t("remove_word")}
                    />
                  )}
                  {fromTable.map((a) => (
                    <FileChip
                      key={a.id}
                      icon={<ReceiptEuro size={14} className="shrink-0" />}
                      name={t("view_receipt")}
                      href={a.url}
                      onRemove={() => removeAttachment(a)}
                      removing={removingAttachmentId === a.id}
                      removeLabel={t("remove_word")}
                    />
                  ))}
                </div>
              );
            })()}
            {removeError && <p className="text-xs text-fleet-coral-text">{removeError}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-fleet-ink">{t("description")} *</label>
            <input name="description" required defaultValue={editing?.description} className={inputClass} />
          </div>
          {/* Subcategory (or, for boat_payment, the client picker) sits
              directly beside the category it depends on, rather than after
              every other field, so choosing a category that has one
              visibly opens it right there. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-fleet-ink">{t("category")}</label>
              <CustomSelect
                name="category"
                value={categoryValue}
                onChange={(v) => {
                  setCategoryValue(v as MysExpenseCategory | "");
                  resetCategorySpecificState();
                }}
                options={[{ value: "", label: t("not_set_yet") }, ...MYS_EXPENSE_CATEGORIES.map((c) => ({ value: c, label: categoryLabels[c] }))]}
                placeholder={t("not_set_yet")}
                className={inputClass}
              />
            </div>
            {subcategoryOptions.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-fleet-ink">{t("mys_subcategory_label")}</label>
                <CustomSelect
                  name="subcategory"
                  value={subcategoryValue}
                  onChange={setSubcategoryValue}
                  options={[{ value: "", label: t("not_set_yet") }, ...subcategoryOptions.map((s) => ({ value: s, label: subcategoryLabels[s] }))]}
                  placeholder={t("not_set_yet")}
                  className={inputClass}
                />
              </div>
            )}
            {isBoatPayment && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-fleet-ink">{t("mys_boat_payment_client_label")} *</label>
                <CustomSelect
                  name="client_name"
                  value={clientNameValue}
                  onChange={(v) => {
                    if (v === NEW_CLIENT_OPTION_VALUE) {
                      setShowAddClientForm(true);
                      return;
                    }
                    setClientNameValue(v);
                    // A chosen invoice belongs to the previous client.
                    setAttachInvoiceId("");
                  }}
                  options={[
                    { value: NEW_CLIENT_OPTION_VALUE, label: t("mys_new_client_option") },
                    { value: "", label: t("mys_client_select_placeholder") },
                    ...clientNames.map((n) => ({ value: n, label: n })),
                  ]}
                  placeholder={t("mys_client_select_placeholder")}
                  emphasizeEmpty
                  searchable
                  searchPlaceholder={t("mys_client_search_placeholder")}
                  className={inputClass}
                />
                {showAddClientForm && (
                  <div className="flex flex-col gap-2 rounded-lg border border-fleet-border bg-white p-2.5">
                    <input
                      value={newClientName}
                      onChange={(e) => setNewClientName(e.target.value)}
                      placeholder={t("mys_client_name_label")}
                      className={inputClass}
                    />
                    {addClientError && <p className="text-xs text-fleet-coral-text">{addClientError}</p>}
                    <div className="flex gap-2">
                      <Button
                        size="compact"
                        disabled={!newClientName.trim()}
                        loading={savingClient}
                        onClick={async () => {
                          const fd = new FormData();
                          fd.set("name", newClientName.trim());
                          await doAddClient(fd);
                          setClientNameValue(newClientName.trim());
                        }}
                      >
                        {t("mys_add_client")}
                      </Button>
                      <Button
                        variant="secondary"
                        size="compact"
                        onClick={() => {
                          setShowAddClientForm(false);
                          setNewClientName("");
                          setAddClientError(null);
                        }}
                      >
                        {t("close_word")}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* The markup percentage sits directly beside the amount (the
              cost price it's applied to) rather than in a block further
              down, so the "my cost is X, charge the client X+%" flow reads
              as one line. */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!isPaymentPlan && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-fleet-ink">{t("amount")} *</label>
                <input
                  name="amount"
                  type="number"
                  step="0.01"
                  required
                  value={amountValue}
                  onChange={(e) => setAmountValue(e.target.value)}
                  onWheel={(e) => e.currentTarget.blur()}
                  className={inputClass}
                />
              </div>
            )}
            {isBoatPayment && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-fleet-ink">{markupHidden ? t("mys_expense_invoice_link_cta") : t("mys_markup_percent_label")}</label>
                <input type="hidden" name="markup_percent" value={markupHidden ? "" : effectiveMarkupPercent} />
                {/* Only set in "Charge price" mode - the server bills this
                    exact typed amount verbatim instead of recomputing it
                    from markup_percent above, which is kept only as the
                    informational profit% shown on the row. See the matching
                    comment in readMysExpenseFields, src/lib/actions/mys.ts. */}
                <input type="hidden" name="client_price_input" value={!markupHidden && !isPaymentPlan && pricingMode === "price" ? priceValue : ""} />
                <div className="flex gap-1 rounded-full bg-fleet-paper p-1 text-2xs font-bold">
                  {!markupHidden && !isPaymentPlan && (
                    <>
                  <button
                    type="button"
                    onClick={() => {
                      setMarkupPercentValue(effectiveMarkupPercent);
                      setMarkupCustomMode(
                        effectiveMarkupPercent !== "" && !MYS_MARKUP_PRESET_PERCENTAGES.some((p) => String(p) === effectiveMarkupPercent)
                      );
                      setPricingMode("percent");
                    }}
                    className={`flex-1 rounded-full px-2 py-1 ${pricingMode === "percent" ? "bg-white text-fleet-navy shadow-sm" : "text-fleet-ink"}`}
                  >
                    {t("mys_pricing_mode_percent")}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPricingMode("price");
                      if (previewClientPrice != null) setPriceValue(String(previewClientPrice));
                    }}
                    className={`flex-1 rounded-full px-2 py-1 ${pricingMode === "price" ? "bg-white text-fleet-navy shadow-sm" : "text-fleet-ink"}`}
                  >
                    {t("mys_pricing_mode_price")}
                  </button>
                    </>
                  )}
                  {editing?.invoiceLink && <MysExpenseInvoiceLink link={editing.invoiceLink} t={t} pill />}
                  {attachOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowAttachPicker(true)}
                      title={t("mys_expense_invoice_link_cta")}
                      className="flex flex-1 items-center justify-center gap-1 rounded-full bg-fleet-navy px-2 py-1 text-white"
                    >
                      <span className="truncate">{attachChosen ? attachChosen.number : t("mys_expense_invoice_short")}</span>
                    </button>
                  )}
                </div>
                {!markupHidden && (
                  <>
                {pricingMode === "percent" ? (
                  <>
                    <CustomSelect ordered
                      value={markupCustomMode ? "custom" : markupPercentValue}
                      onChange={(v) => {
                        if (v === "custom") {
                          setMarkupCustomMode(true);
                        } else {
                          setMarkupCustomMode(false);
                          setMarkupPercentValue(v);
                        }
                      }}
                      options={[
                        { value: "", label: t("not_set_yet") },
                        ...MYS_MARKUP_PRESET_PERCENTAGES.map((p) => ({ value: String(p), label: `${p}%` })),
                        { value: "custom", label: t("mys_markup_custom_option") },
                      ]}
                      placeholder={t("not_set_yet")}
                      className={inputClass}
                    />
                    {markupCustomMode && (
                      <input
                        type="number"
                        step="0.1"
                        value={markupPercentValue}
                        onChange={(e) => setMarkupPercentValue(e.target.value)}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder={t("mys_markup_custom_placeholder")}
                        className={inputClass}
                      />
                    )}
                    {!isPaymentPlan && previewClientPrice != null && (
                      <div className="text-xs font-bold text-fleet-navy">
                        {t("mys_client_price_label")}: {formatCurrency(previewClientPrice)}
                      </div>
                    )}
                  </>
                ) : (
                  <input
                    type="number"
                    step="0.01"
                    value={priceValue}
                    onChange={(e) => setPriceValue(e.target.value)}
                    onWheel={(e) => e.currentTarget.blur()}
                    placeholder={t("mys_charge_price_placeholder")}
                    className={inputClass}
                  />
                )}
                {previewProfit != null && (
                  <div className="text-xs font-bold text-fleet-moss-text">
                    {t("mys_profit_preview_label", { percent: previewProfit.percent, amount: formatCurrency(previewProfit.amount) })}
                  </div>
                )}
                  </>
                )}
                {!editing && clientNameValue && (
                  <div className="flex flex-col gap-1">
                    <input type="hidden" name="attach_invoice_id" value={attachChosen ? attachChosen.id : ""} />
                    {attachOptions.length === 0 && (
                      <p className="text-2xs text-fleet-ink">
                        {attachDrafts.length > 0
                          ? t("mys_expense_invoice_only_drafts", { numbers: attachDrafts.map((d) => d.number).join(", ") })
                          : t("mys_expense_invoice_none_found")}
                      </p>
                    )}
                    {showAttachPicker && (
                      <Modal tone="dialog" onClose={() => setShowAttachPicker(false)}>
                        <div
                          className="flex max-h-[80vh] w-full max-w-md flex-col gap-3 rounded-xl bg-white p-4 shadow-xl"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-between">
                            <h2 className="text-base font-bold text-fleet-navy">{t("mys_expense_invoice_link_title")}</h2>
                            <CloseButton label={t("close_word")} onClick={() => setShowAttachPicker(false)} />
                          </div>
                          <p className="text-sm text-fleet-ink">{t("mys_expense_invoice_create_hint")}</p>
                          <div className="flex flex-col gap-2 overflow-y-auto">
                            {attachOptions.map((o) => (
                              <div key={o.id} className="flex flex-col gap-1 rounded-lg border border-fleet-border p-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="min-w-0 truncate text-sm font-bold text-fleet-navy">{o.number}</span>
                                  <span dir="ltr" className="shrink-0 text-sm font-bold text-fleet-navy">
                                    {formatCurrency(o.gross)}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-2 text-xs text-fleet-ink">
                                  <span>{t("mys_expense_invoice_remaining", { amount: formatCurrency(o.remaining) })}</span>
                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="compact"
                                    onClick={() => {
                                      setAttachInvoiceId(o.id);
                                      setShowAttachPicker(false);
                                    }}
                                  >
                                    {t("mys_expense_invoice_action")}
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                          {attachChosen && (
                            <Button
                              type="button"
                              variant="text"
                              className="self-start"
                              onClick={() => {
                                setAttachInvoiceId("");
                                setShowAttachPicker(false);
                              }}
                            >
                              {t("mys_expense_invoice_none_option")}
                            </Button>
                          )}
                        </div>
                      </Modal>
                    )}
                  </div>
                )}
              </div>
            )}
            {!isPaymentPlan && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-fleet-ink">{t("date")}</label>
                  <DateInput name="expense_date" value={dateValue} onChange={onExpenseDateChange} locale={locale} className={inputClass} allowClear />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-fleet-ink">{t("payment_method")}</label>
                  <CustomSelect
                    name="payment_method"
                    value={paymentValue}
                    onChange={(v) => setPaymentValue(v as PaymentMethod | "")}
                    options={[{ value: "", label: t("not_set_yet") }, ...PAYMENT_METHODS.map((k) => ({ value: k, label: paymentLabels[k] }))]}
                    placeholder={t("not_set_yet")}
                    className={inputClass}
                  />
                </div>
              </>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-fleet-ink">{t("invoice_number")}</label>
              <input ref={invoiceNumberRef} name="invoice_number" defaultValue={editing?.invoice_number ?? ""} className={inputClass} />
            </div>
          </div>

          {isPaymentPlan && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-fleet-ink">{t("payment_plan_checkbox_label")}</label>
              {/* "mys" only prefixes the proof file's storage path - the same
                  mys/ folder the MYS receipt uploads already use. */}
              <ExpensePaymentPlanFields boatId="mys" payments={planPayments} onChange={setPlanPayments} locale={locale} />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-fleet-ink">{t("new_expense_notes")}</label>
            <textarea name="notes" rows={2} defaultValue={editing?.notes ?? ""} className={textareaClass} />
          </div>
          {!editing && (
            <label className="flex items-center gap-2 rounded-lg border border-fleet-border bg-fleet-paper px-3 py-2 text-sm text-fleet-navy">
              <input
                type="checkbox"
                checked={isPaymentPlan}
                onChange={(e) => {
                  if (e.target.checked && pricingMode === "price") {
                    // A fixed charge price can't be split across installments:
                    // each payment is billed at the markup percent instead.
                    setMarkupPercentValue(effectiveMarkupPercent);
                    setMarkupCustomMode(
                      effectiveMarkupPercent !== "" && !MYS_MARKUP_PRESET_PERCENTAGES.some((p) => String(p) === effectiveMarkupPercent)
                    );
                    setPricingMode("percent");
                  }
                  setIsPaymentPlan(e.target.checked);
                }}
                className="h-4 w-4"
              />
              <Layers size={16} className="text-fleet-brass" /> {t("payment_plan_checkbox_label")}
            </label>
          )}
          {/* In the toggle row above for boat payments; standalone otherwise. */}
          {editing?.invoiceLink && !isBoatPayment && <MysExpenseInvoiceLink link={editing.invoiceLink} t={t} />}
          {!isPaymentPlan && (editing?.recurring_template_id ? (
            // Already scheduled from a template - offering the checkbox
            // again here would create a second, competing one (see
            // maybeCreateMysRecurringTemplate's guard in mys.ts). Managing
            // it (editing the schedule, stopping it) happens in the
            // "manage recurring expenses" panel above instead.
            <div className="flex items-center gap-2 rounded-lg border border-fleet-border bg-fleet-paper px-3 py-2 text-xs text-fleet-ink">
              <Info size={14} className="shrink-0 text-fleet-brass" />
              {t("recurring_already_linked_hint")}
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-lg border border-fleet-border bg-fleet-paper px-3 py-2">
              <label className="flex items-center gap-2 text-sm text-fleet-navy">
                <input
                  type="checkbox"
                  name="is_recurring"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4 w-4"
                />
                <Repeat size={16} className="text-fleet-brass" /> {t("recurring_checkbox_label")}
              </label>
              {isRecurring && (
                <div className="flex flex-col gap-2 ps-6">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("recurring_frequency_label")}</label>
                      <input type="hidden" name="recurring_frequency" value={recurringFrequency} />
                      <CustomSelect ordered
                        value={recurringFrequency}
                        onChange={(v) => setRecurringFrequency(v as RecurrenceFrequency)}
                        options={[
                          { value: "weekly", label: t("recurring_frequency_weekly") },
                          { value: "monthly", label: t("recurring_frequency_monthly") },
                          { value: "quarterly", label: t("recurring_frequency_quarterly") },
                          { value: "yearly", label: t("recurring_frequency_yearly") },
                        ]}
                        className={inputClass}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("recurring_next_date_label")}</label>
                      <DateInput
                        name="recurring_next_date"
                        value={recurringNextDate}
                        onChange={setRecurringNextDate}
                        locale={locale}
                        className={inputClass}
                        min={todayLocalISO()}
                      />
                    </div>
                    {recurringFrequency !== "weekly" && (
                      <div className="flex flex-col gap-1.5">
                        <label className="text-xs text-fleet-ink">{t("recurring_day_of_month_label")}</label>
                        <input
                          type="number"
                          min={1}
                          max={31}
                          value={recurringNextDate ? Number(recurringNextDate.split("-")[2]) : ""}
                          onWheel={(e) => e.currentTarget.blur()}
                          onChange={(e) => {
                            const day = Number(e.target.value);
                            if (recurringNextDate && day >= 1 && day <= 31) setRecurringNextDate(addMonthsClampedISO(recurringNextDate, 0, day));
                          }}
                          className={inputClass}
                        />
                      </div>
                    )}
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("recurring_end_date_label")}</label>
                      <DateInput
                        name="recurring_end_date"
                        value={recurringEndDate}
                        onChange={setRecurringEndDate}
                        locale={locale}
                        className={inputClass}
                        allowClear
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
          {saveError && <p className="text-xs text-fleet-coral-text">{saveError}</p>}
          {/* Sticks to the bottom of the screen on a phone while the form is
              taller than the viewport (same as the boat expenses form). */}
          <div className="sticky bottom-0 z-10 -mx-4 -mb-4 flex gap-2 rounded-b-xl border-t border-fleet-border bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 sm:static sm:z-auto sm:m-0 sm:rounded-none sm:border-0 sm:p-0">
            <Button variant="secondary" className="flex-1" type="button" onClick={closeForm}>
              {t("close_word")}
            </Button>
            <Button type="submit" className="flex-1" disabled={saved} loading={saving}>
              {saved ? <span className="flex animate-pop-in items-center gap-2">{t("saved_word")}</span> : editing ? t("save_edit") : t("add_expense")}
            </Button>
          </div>
        </form>
  );

  return (
    <div className="flex flex-col gap-4">
      {attachNotice && (
        <div role="alert" className="flex items-start justify-between gap-2 rounded-lg border border-fleet-coral bg-fleet-coral/5 p-3 text-xs text-fleet-coral-text">
          <span>{t("mys_expense_invoice_attach_failed", { reason: attachNotice })}</span>
          <button type="button" onClick={() => setAttachNotice(null)} aria-label={t("close_word")} className="shrink-0 font-bold">
            ×
          </button>
        </div>
      )}
      <PageHeader title={t("mys_expenses_title")} actions={<>
<Button onClick={() => (showForm ? closeForm() : startNew())}>
          <AddToggleLabel open={showForm} label={t("add_expense")} closeLabel={t("close_word")} />
        </Button>
</>} />

      <MysRecurringExpensesPanel templates={recurringTemplates} clientNames={clientNames} locale={locale} />

      {showForm && !editingRowId && renderExpenseForm()}

      <div className="relative">
        <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fleet-ink" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("search_placeholder")}
          className={SEARCH_INPUT_CLASS}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="compact" onClick={exportExcel}>
          <Download size={14} /> {t("export_excel")}
        </Button>
        <Button variant="secondary" size="compact" onClick={exportPdf}>
          <FileText size={14} /> {t("export_pdf")}
        </Button>
      </div>

      <div>
        <Chip active={activeFilterCount > 0} onClick={() => setShowFilters((s) => !s)}>
          <Filter size={14} /> {t("expense_filters")}{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </Chip>
        {showFilters && (
          <div className="mt-2 flex flex-col gap-3 rounded-xl border border-fleet-border bg-white p-3">
            <div>
              <div className="mb-1.5 text-2xs font-bold text-fleet-ink">{t("from_date")} - {t("to_date")}</div>
              <div className="grid grid-cols-2 gap-2">
                <DateInput
                  value={fromDate}
                  onChange={setFromDate}
                  locale={locale}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-fleet-border bg-white px-2.5 py-1.5 text-start text-xs outline-none focus:border-fleet-teal"
                />
                <DateInput
                  value={toDate}
                  onChange={setToDate}
                  locale={locale}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-fleet-border bg-white px-2.5 py-1.5 text-start text-xs outline-none focus:border-fleet-teal"
                />
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-2xs font-bold text-fleet-ink">{t("payment_method")}</div>
              <div className="flex flex-wrap gap-1.5">
                {PAYMENT_METHODS.map((k) => (
                  <Chip key={k} active={payFilter.includes(k)} onClick={() => togglePayFilter(k)}>
                    {paymentLabels[k]}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-2xs font-bold text-fleet-ink">{t("category")}</div>
              <div className="flex flex-wrap gap-1.5">
                {MYS_EXPENSE_CATEGORIES.map((k) => (
                  <Chip key={k} active={catFilter.includes(k)} onClick={() => toggleCatFilter(k)}>
                    {categoryLabels[k]}
                  </Chip>
                ))}
              </div>
            </div>
            {catFilter
              .filter((k) => (MYS_SUBCATEGORIES_BY_CATEGORY[k] ?? []).length > 0)
              .map((k) => (
                <div key={k}>
                  <div className="mb-1.5 text-2xs font-bold text-fleet-ink">
                    {t("mys_subcategory_label")} · {categoryLabels[k]}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(MYS_SUBCATEGORIES_BY_CATEGORY[k] ?? []).map((s) => (
                      <Chip key={s} active={subFilter.includes(s)} onClick={() => toggleSubFilter(s)}>
                        {subcategoryLabels[s] ?? s}
                      </Chip>
                    ))}
                  </div>
                </div>
              ))}
            {catFilter.includes("boat_payment") && clientNames.length > 0 && (
              <div>
                <div className="mb-1.5 text-2xs font-bold text-fleet-ink">{t("mys_client_name_label")}</div>
                <div className="flex flex-wrap gap-1.5">
                  {clientNames.map((name) => (
                    <Chip key={name} active={clientFilterSel.includes(name)} onClick={() => toggleClientFilter(name)}>
                      {name}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            {activeFilterCount > 0 && (
              <button
                onClick={() => {
                  setPayFilter([]);
                  setCatFilter([]);
                  setSubFilter([]);
                  setClientFilterSel([]);
                  setFromDate("");
                  setToDate("");
                }}
                className="w-fit text-xs text-fleet-coral-text"
              >
                {t("expense_filters_clear")}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-fleet-border bg-white p-4 text-sm font-bold text-fleet-navy">
        {t("total")}: {formatCurrency(total)}
      </div>

      {deleteError && (
        <div className="flex items-center gap-2 rounded-lg border border-fleet-coral bg-fleet-coral/10 px-3 py-2 text-xs text-fleet-coral-text">
          <span className="flex-1">{deleteError}</span>
          <CloseButton label={t("dismiss_word")} onClick={() => setDeleteError(null)} variant="inline" />
        </div>
      )}

      {planHeaders.length > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-fleet-brass bg-fleet-paper/60 p-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-fleet-brass">
            <Layers size={14} /> {t("payment_plans_in_progress")} ({planHeaders.length})
          </div>
          {planHeaders.map((plan) => {
            const payments = [...(planPaymentsByPlanId.get(plan.id) ?? [])].sort((a, b) => (a.expense_date ?? "").localeCompare(b.expense_date ?? ""));
            const paidTotal = round2(payments.reduce((sum, p) => sum + p.amount, 0));
            return (
              <div key={plan.id} className="flex flex-col gap-2 rounded-xl border border-fleet-border bg-white p-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">{plan.description}</div>
                    <div className="truncate text-xs text-fleet-ink">
                      {plan.category ? categoryLabels[plan.category] : t("not_set_yet")}
                      {plan.client_name && ` · ${plan.client_name}`}
                      {plan.markup_percent != null && ` · ${round2(plan.markup_percent)}%`}
                    </div>
                    <div className="text-2xs font-bold text-fleet-amber-text">{t("payment_plan_paid_so_far", { total: formatAmount(paidTotal) })}</div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingPlanId === plan.id}
                    onClick={() => setPendingPlanDelete({ id: plan.id, count: payments.length, total: paidTotal })}
                    aria-label={t("delete_word")}
                    className="flex h-9 w-9 shrink-0 items-center justify-center text-fleet-ink hover:text-fleet-coral-text disabled:opacity-50"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
                {payments.length === 0 ? (
                  <p className="text-xs text-fleet-ink">{t("no_payments_yet")}</p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {payments.map((p) => (
                      <div key={p.id} className="flex items-center justify-between gap-2 rounded-lg border border-fleet-border bg-fleet-paper px-2.5 py-1.5 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-fleet-navy">
                          <span className="font-bold">{formatCurrency(p.amount)}</span>
                          <span className="text-fleet-ink" dir="ltr">
                            {formatDateDisplay(p.expense_date)}
                          </span>
                          <span className="text-fleet-ink">{p.payment_method ? paymentLabels[p.payment_method] : t("not_set_yet")}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {addingPlanId === plan.id ? (
                  <div className="flex flex-col gap-2">
                    <PaymentRow
                      index={payments.length}
                      payment={addPaymentDraft}
                      boatId="mys"
                      locale={locale}
                      onChange={setAddPaymentDraft}
                      onRemove={() => setAddingPlanId(null)}
                      canRemove={false}
                    />
                    {addPaymentError && <p className="text-xs text-fleet-coral-text">{addPaymentError}</p>}
                    <div className="flex gap-2">
                      <Button variant="secondary" size="compact" className="flex-1" onClick={() => setAddingPlanId(null)}>
                        {t("close_word")}
                      </Button>
                      <Button
                        size="compact"
                        className="flex-1"
                        loading={addPaymentSaving}
                        disabled={!(Number(addPaymentDraft.amount) > 0)}
                        onClick={() => doSavePlanPayment(plan.id)}
                      >
                        {t("save_word")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="text" size="compact" className="w-fit px-0 py-0" onClick={() => startAddPlanPayment(plan.id)}>
                    <Plus size={14} /> {t("add_payment")}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {pendingDrafts.length > 0 && (
        // Same plain section pattern as the boat expenses page: heading + hint
        // + the same rows, no dashed frame (dashed is for drop zones only).
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-fleet-brass">
            <Clock size={14} /> {t("pending_drafts_title")} ({pendingDrafts.length})
          </div>
          <div className="flex flex-col gap-2">{pendingDrafts.map((e) => renderSectionRow(e, true))}</div>
        </div>
      )}

      {futureExpenses.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: TRIP_UPCOMING_TEXT_COLOR }}>
            <Clock size={14} /> {t("future_expenses_title")} ({futureExpenses.length})
          </div>
          <p className="text-2xs text-fleet-ink">{t("future_expenses_hint")}</p>
          <div className="flex flex-col gap-2">{futureExpenses.map((e) => renderSectionRow(e, false))}</div>
        </div>
      )}

      {filteredExpenses.length > 0 && (pendingDrafts.length > 0 || futureExpenses.length > 0) && (
        <div className="text-xs font-bold text-fleet-ink">{t("completed_expenses_title")}</div>
      )}

      {/* Same place as on the boat expenses page: under the "Completed
          expenses" heading, right above the list. */}
      {filteredExpenses.length > 0 && (
        <div className="flex items-center gap-2">
          <Chip active={selectMode} onClick={toggleSelectMode}>
            <ListChecks size={14} /> {selectMode ? t("close_word") : t("select_from_list_cta")}
          </Chip>
        </div>
      )}

      {selectedExpenseIds.size > 0 && (
        // Placed right under the select-mode toggle instead of after the
        // (virtualized, often long) list below - it used to render only
        // once past every row, which on a long list meant scrolling all
        // the way down just to find the download button after checking
        // some. Matches expenses-manager.tsx's own fix for the same issue.
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fleet-teal bg-fleet-teal/5 px-3 py-2.5 text-sm">
            <span className="font-bold text-fleet-navy">
              {t("selected_rows_total_label")} ({selectedExpenseIds.size}): <span dir="ltr">{formatCurrency(selectedExpensesTotal)}</span>
            </span>
            <div className="flex items-center gap-3">
              {selectedReceiptFiles.length > 0 && (
                <Button size="compact" disabled={downloadingFiles} onClick={() => downloadSelectedFiles(selectedReceiptFiles, "mys-expenses.zip")}>
                  <Download size={14} />
                  {downloadingFiles
                    ? downloadProgress
                      ? `${t("downloading_word")} (${downloadProgress.done}/${downloadProgress.total})`
                      : t("downloading_word")
                    : `${t("download_invoice_files")} (${selectedReceiptFiles.length})`}
                </Button>
              )}
              <button type="button" onClick={() => setSelectedExpenseIds(new Set())} className="text-xs font-bold text-fleet-coral-text">
                {t("clear_selection_word")}
              </button>
            </div>
          </div>
          {downloadFailedCount != null && downloadFailedCount > 0 && (
            <p className="rounded-xl border border-fleet-coral bg-fleet-coral/5 px-3 py-2 text-xs text-fleet-coral-text">
              {downloadFailedCount === selectedReceiptFiles.length
                ? t("download_invoice_files_all_failed")
                : t("download_invoice_files_some_failed", { count: downloadFailedCount })}
              {downloadFirstErrorDetail && <span className="block opacity-70">({downloadFirstErrorDetail})</span>}
            </p>
          )}
        </div>
      )}

      {filteredExpenses.length === 0 ? (
        <p className="rounded-xl border border-dashed border-fleet-brass bg-white p-6 text-center text-sm text-fleet-ink">
          {t("mys_no_expenses")}
        </p>
      ) : (
        <Virtuoso
          useWindowScroll
          data={filteredExpenses}
          computeItemKey={(_index, e) => e.id}
          itemContent={(_index, e) => {
            const flag = reconciliationFlags?.[e.id];
            if (editingRowId === e.id) {
              return <div className="pb-2">{renderExpenseForm()}</div>;
            }
            return (
              <div className="flex items-center gap-1.5 pb-2">
                {selectMode && (
                  <input
                    type="checkbox"
                    checked={selectedExpenseIds.has(e.id)}
                    onChange={() => toggleExpenseSelected(e.id)}
                    aria-label={t("select_row_word")}
                    className="h-4 w-4 shrink-0 accent-fleet-teal"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <MysExpenseRow
                    e={e}
                    flag={flag}
                    t={t}
                    categoryLabels={categoryLabels}
                    subcategoryLabels={subcategoryLabels}
                    paymentLabels={paymentLabels}
                    reconciliationFlagLabels={reconciliationFlagLabels}
                    applyingDateId={applyingDateId}
                    applySuggestedDate={applySuggestedDate}
                    startEdit={startEdit}
                    deletingId={deletingId}
                    setPendingDelete={setPendingDelete}
                  />
                </div>
              </div>
            );
          }}
        />
      )}

      {archivedExpenses.length > 0 && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setArchivedOpen((o) => !o)}
            className="flex items-center gap-1.5 rounded-full border border-fleet-border bg-white px-3 py-1.5 text-xs font-bold text-fleet-navy hover:bg-fleet-paper"
          >
            <Archive size={14} /> {t("expense_archived_title", { count: archivedExpenses.length })}
            {archivedOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      )}
      {archivedOpen && (
        <div className="flex flex-col gap-2 rounded-xl border border-dashed border-fleet-border bg-fleet-paper p-3">
          <p className="text-2xs text-fleet-ink">{t("expense_archived_hint")}</p>
          {archivedExpenses.map((e) => (
            <div key={e.id} className="flex items-center gap-3 rounded-lg bg-white p-2.5 text-xs">
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold text-fleet-navy">{e.description}</div>
                <div className="text-fleet-ink" dir="ltr">
                  {e.expense_date ? formatDateDisplay(e.expense_date) : t("not_set_yet")} ·{" "}
                  {e.category ? categoryLabels[e.category] : t("not_set_yet")}
                </div>
              </div>
              <div dir="ltr" className="w-24 shrink-0 whitespace-nowrap text-end font-bold tabular-nums text-fleet-navy">{formatCurrency(e.amount)}</div>
              {(() => {
                const fromTable = e.attachments;
                const legacyEntry = e.receiptUrl && !fromTable.some((a) => a.path === e.receipt_path) ? [{ id: `${e.id}-receipt-legacy`, url: e.receiptUrl }] : [];
                const files = [...legacyEntry, ...fromTable.map((a) => ({ id: a.id, url: a.url }))];
                return (
                  <AttachmentGroup
                    compact
                    bordered={false}
                    files={files}
                    icon={<ReceiptEuro size={14} className="shrink-0" />}
                    label={t("view_receipt")}
                    onOpen={openDocument}
                  />
                );
              })()}
              <form action={unarchiveMysExpense.bind(null, e.id)} className="shrink-0">
                <button
                  type="submit"
                  title={t("recon_unarchive_record")}
                  aria-label={t("recon_unarchive_record")}
                  className="flex h-9 w-9 items-center justify-center text-fleet-ink hover:text-fleet-teal"
                >
                  <ArrowLeftRight size={16} />
                </button>
              </form>
              <button
                type="button"
                disabled={deletingId === e.id}
                onClick={() => setPendingDelete({ id: e.id, receiptPath: e.receipt_path })}
                aria-label={t("delete_word")}
                className="flex h-9 w-9 shrink-0 items-center justify-center text-fleet-ink hover:text-fleet-coral-text disabled:opacity-50"
              >
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      {pendingDelete && (
        <ConfirmPopup
          message={t("mys_delete_expense_confirm")}
          destructive
          locale={locale}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            doDeleteExpense(pendingDelete.id, pendingDelete.receiptPath);
            setPendingDelete(null);
          }}
        />
      )}

      {pendingPlanDelete && (
        <ConfirmPopup
          message={t("delete_payment_plan_confirm", { count: pendingPlanDelete.count, total: formatAmount(pendingPlanDelete.total) })}
          destructive
          locale={locale}
          onCancel={() => setPendingPlanDelete(null)}
          onConfirm={() => {
            doDeletePlan(pendingPlanDelete.id);
            setPendingPlanDelete(null);
          }}
        />
      )}

      {pendingDateValue && (
        <ConfirmPopup
          message={t("expense_date_far_confirm", { date: formatDateDisplay(pendingDateValue) })}
          locale={locale}
          onCancel={() => setPendingDateValue(null)}
          onConfirm={() => {
            setDateValue(pendingDateValue);
            setPendingDateValue(null);
          }}
        />
      )}

      {pendingFormData && (
        <ConfirmPopup
          message={t("expense_missing_fields_confirm", { fields: missingFieldLabels() })}
          locale={locale}
          onCancel={() => setPendingFormData(null)}
          onConfirm={() => {
            const formData = pendingFormData;
            setPendingFormData(null);
            doSave(formData);
          }}
        />
      )}
    </div>
  );
}
