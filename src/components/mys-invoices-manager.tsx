"use client";

import { PageHeader } from "@/components/page-header";
import { AddToggleLabel } from "@/components/add-toggle-label";
import { useDocumentViewer } from "@/components/document-viewer";
import { CloseButton } from "@/components/close-button";
import { useDeferredValue, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { usePagedList } from "@/lib/hooks/use-paged-list";
import { Eye, Filter, GripVertical, Pencil, ReceiptEuro, Search, Trash2, X } from "lucide-react";
import {
  createMysInvoice,
  createMysClient,
  updateMysInvoice,
  updateMysInvoiceLine,
  addMysInvoiceLine,
  removeMysInvoiceLine,
  updateMysInvoiceFile,
  markMysInvoiceProforma,
  markMysInvoiceSent,
  voidMysInvoice,
  deleteMysInvoicePermanently,
} from "@/lib/actions/mys";
import { ConfirmPopup } from "@/components/confirm-popup";
import { CustomSelect } from "@/components/custom-select";
import { DateInput } from "@/components/date-input";
import { Button } from "@/components/ui/button";
import { MysInvoiceDebtLink, type LinkedDebt } from "@/components/mys-invoice-debt-link";
import { MysInvoiceLineLink } from "@/components/mys-invoice-line-link";
import type { OpenDebtForLink } from "@/lib/mys-invoice-line-match";
import { Chip } from "@/components/ui/chip";
import { formatDateDisplay } from "@/lib/date-format";
import { formatCurrency, round2 } from "@/lib/money";
import { getPaymentLabels } from "@/lib/labels";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import type { MysInvoice, MysInvoiceLine, MysInvoicePayment, MysInvoiceStatus } from "@/lib/types/database";
import { INPUT_CLASS_COMPACT, SEARCH_INPUT_CLASS } from "@/lib/ui-classes";
import { Modal } from "@/components/modal";
import { invoiceLineAmount, invoiceLineGross } from "@/lib/invoice-lines";

// Per explicit confirmation: invoice/proforma in blue (fleet-brass, the
// app's actual blue tone - see globals.css), paid in green (fleet-moss),
// proforma (and legacy draft)/void in yellow (fleet-amber) - all drawn from the app's existing
// palette tokens, none invented for this.
const STATUS_CLASSES: Record<MysInvoiceStatus, string> = {
  draft: "bg-fleet-amber/15 text-fleet-amber-text",
  sent: "bg-fleet-brass/15 text-fleet-brass",
  paid: "bg-fleet-moss/15 text-fleet-moss-text",
  void: "bg-fleet-amber/15 text-fleet-amber-text",
  proforma: "bg-fleet-amber/15 text-fleet-amber-text",
};

type InvoiceWithExtras = MysInvoice & {
  lines: MysInvoiceLine[];
  payments: MysInvoicePayment[];
  invoiceUrl: string | null;
  linkedDebts: LinkedDebt[];
};

const NEW_CLIENT_OPTION_VALUE = "__new_client__";

type NewLineDraft = { description: string; quantity: string; unitPrice: string; discountPercent: string; vatPercent: string };
function newLineDraft(): NewLineDraft {
  return { description: "", quantity: "1", unitPrice: "", discountPercent: "", vatPercent: "" };
}
// id is null for a line added during this edit session (not yet saved -
// only created server-side on save, same as the create form's newLines) -
// a single array covering both already-saved and freshly-added lines, so
// they can be dragged into any order relative to each other.
type EditLineDraft = {
  id: string | null;
  description: string;
  quantity: string;
  unitPrice: string;
  discountPercent: string;
  // The saved line already carried a discount: removing it has to be sent too.
  hadDiscount?: boolean;
  vatPercent: string;
};

// Shared by both the create form's newLines and the edit panel's
// editLines - a line's amount is always quantity*unit_price less its discount
// (see lib/invoice-lines.ts), purely for live client-side display; the real numbers are only ever
// recomputed and written server-side (createMysInvoice/updateMysInvoiceLine/
// addMysInvoiceLine).
function draftLineAmount(l: { quantity: string; unitPrice: string; discountPercent: string }) {
  return invoiceLineAmount(l.quantity, l.unitPrice, l.discountPercent);
}
function draftLineGross(l: { quantity: string; unitPrice: string }) {
  return invoiceLineGross(l.quantity, l.unitPrice);
}
function draftLineVat(l: { quantity: string; unitPrice: string; discountPercent: string; vatPercent: string }) {
  return round2(draftLineAmount(l) * ((Number(l.vatPercent) || 0) / 100));
}

// Marking an invoice paid and voiding it live on the Debts page's own
// invoice-row actions (MysDebtsManager) - editing its client/description/
// amount lives on both pages (updateMysInvoice, shared) since it's just as
// much about the document itself as the debt it represents. Refused once
// 'paid' (see updateMysInvoice) - a paid invoice's amount is money already
// reconciled as received, so the pencil is hidden for those rows here too.
export function MysInvoicesManager({
  invoices,
  clientNames,
  clientEmailByName,
  openDebts,
  locale,
}: {
  invoices: InvoiceWithExtras[];
  // Same combined boats+ad-hoc-clients list every other MYS client picker
  // uses (fed by mys/invoices/page.tsx) - a picked name that matches a real
  // fleet boat is resolved back to its boat_id server-side (createMysInvoice),
  // so there's no separate "fleet boat" field to pick from here.
  clientNames: string[];
  // Known clients' saved emails (mys_clients.email, /mys/clients) - auto-
  // fills the email field below once the typed/picked client name matches
  // one, without overwriting anything she's already typed there herself.
  clientEmailByName: Record<string, string>;
  openDebts: OpenDebtForLink[];
  locale: Locale;
}) {
  const { openDocument } = useDocumentViewer();
  const router = useRouter();
  // Every router.refresh() in this file is wrapped in startTransition - see
  // use-refresh-transition.ts for why a bare refresh() in a plain onClick
  // handler flashes the whole route's loading.tsx skeleton and clears a
  // busy flag before the refreshed data has actually painted.
  const [, startTransition] = useTransition();
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const statusLabels: Record<MysInvoiceStatus, string> = {
    draft: t("mys_invoice_status_draft"),
    sent: t("mys_invoice_status_sent"),
    paid: t("mys_invoice_status_paid"),
    void: t("mys_invoice_status_void"),
    proforma: t("mys_invoice_status_proforma"),
  };

  const [showForm, setShowForm] = useState(false);
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [invoiceTitle, setInvoiceTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [newLines, setNewLines] = useState<NewLineDraft[]>([newLineDraft()]);
  const [savingKind, setSavingKind] = useState<"invoice" | "proforma" | null>(null);
  const [saved, setSaved] = useState<"invoice" | "proforma" | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [showAddClientForm, setShowAddClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState("");
  const [addClientError, setAddClientError] = useState<string | null>(null);
  const [savingClient, setSavingClient] = useState(false);

  const closeForm = () => {
    setShowForm(false);
    setClientName("");
    setClientEmail("");
    setInvoiceTitle("");
    setDueDate("");
    setNewLines([newLineDraft()]);
    setSaveError(null);
    setShowAddClientForm(false);
    setNewClientName("");
    setAddClientError(null);
  };

  // Auto-fills the email from a known client's saved record the moment its
  // name matches - only while she hasn't already typed an email herself, so
  // it never clobbers a manual entry.
  const setClientNameAndAutofillEmail = (name: string) => {
    setClientName(name);
    const knownEmail = clientEmailByName[name];
    if (knownEmail) setClientEmail((prev) => prev || knownEmail);
  };

  const doAddClient = async (formData: FormData) => {
    setAddClientError(null);
    setSavingClient(true);
    try {
      await createMysClient(formData);
      setShowAddClientForm(false);
      setNewClientName("");
      startTransition(() => {
        router.refresh();
        setSavingClient(false);
      });
    } catch (e) {
      setAddClientError(e instanceof Error ? e.message : t("save_failed"));
      setSavingClient(false);
    }
  };

  const updateNewLine = (index: number, patch: Partial<NewLineDraft>) =>
    setNewLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  const addNewLine = () => setNewLines((prev) => [...prev, newLineDraft()]);
  const removeNewLine = (index: number) => setNewLines((prev) => prev.filter((_, i) => i !== index));

  // Press-and-drag reordering by a dedicated handle (not the whole row, so
  // it never fights with selecting text in the fields next to it). Pointer
  // capture on the handle keeps move/up events firing on it even once the
  // finger/cursor has moved over a different row, so no document-level
  // listeners are needed. The array itself is reordered live as the
  // dragged row crosses another row's midpoint - draggingIndex always
  // tracks the dragged line's current position, not where it started.
  const linesContainerRef = useRef<HTMLDivElement>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const dragPointerId = useRef<number | null>(null);

  // Returns an insertion index in [0, rows.length] - rows.length itself
  // means "past every row's midpoint, belongs at the very end" (without
  // this, dropping below the last row's own midpoint could never actually
  // reach the last slot, only swap with that row).
  const rowIndexAtY = (y: number): number | null => {
    const container = linesContainerRef.current;
    if (!container) return null;
    const rows = Array.from(container.children) as HTMLElement[];
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i].getBoundingClientRect();
      if (y < rect.top + rect.height / 2) return i;
    }
    return rows.length;
  };

  const startLineDrag = (e: React.PointerEvent<HTMLButtonElement>, index: number) => {
    e.preventDefault();
    dragPointerId.current = e.pointerId;
    setDraggingIndex(index);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveLineDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragPointerId.current !== e.pointerId || draggingIndex === null) return;
    const rawTarget = rowIndexAtY(e.clientY);
    if (rawTarget === null) return;
    // rawTarget is computed against the row list that still includes the
    // dragged row at draggingIndex - moving it DOWN (rawTarget >
    // draggingIndex) means removing it first shifts every later index down
    // by one, so the real splice-insert index is rawTarget - 1.
    const target = rawTarget > draggingIndex ? rawTarget - 1 : rawTarget;
    if (target === draggingIndex) return;
    setNewLines((prev) => {
      const next = [...prev];
      const [moved] = next.splice(draggingIndex, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setDraggingIndex(target);
  };
  const endLineDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (dragPointerId.current === e.pointerId) dragPointerId.current = null;
    setDraggingIndex(null);
  };

  const newLinesGross = round2(newLines.reduce((s, l) => s + draftLineGross(l), 0));
  const newLinesSubtotal = round2(newLines.reduce((s, l) => s + draftLineAmount(l), 0));
  const newLinesDiscount = round2(newLinesGross - newLinesSubtotal);
  const newLinesVat = round2(newLines.reduce((s, l) => s + draftLineVat(l), 0));
  const newLinesTotal = round2(newLinesSubtotal + newLinesVat);

  const doSave = async (asProforma: boolean) => {
    setSaveError(null);
    if (!clientName.trim()) {
      setSaveError(t("mys_client_required"));
      return;
    }
    setSavingKind(asProforma ? "proforma" : "invoice");
    try {
      await createMysInvoice({
        asProforma,
        clientName: clientName.trim(),
        clientEmail: clientEmail.trim() || null,
        title: invoiceTitle,
        dueDate: dueDate || null,
        lines: newLines.map((l) => ({
          description: l.description,
          quantity: Number(l.quantity) || 0,
          unitPrice: Number(l.unitPrice) || 0,
          discountPercent: Number(l.discountPercent) || 0,
          vatPercent: Number(l.vatPercent) || 0,
        })),
      });
      startTransition(() => {
        router.refresh();
        setSavingKind(null);
        setSaved(asProforma ? "proforma" : "invoice");
      });
      setTimeout(() => {
        setSaved(null);
        closeForm();
      }, 1400);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : t("save_failed"));
      setSavingKind(null);
    }
  };

  // --- Edit an existing invoice (client/description/due-date always;
  // amount/vat only for a lines-less, manually-typed invoice - see
  // updateMysInvoice). Never touches the attached file itself, and never
  // available once the invoice is 'paid' (updateMysInvoice refuses it
  // server-side too). Description starts at exactly inv.description,
  // whatever that already is - never re-derived from the line items. ---
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDescription, setEditDescription] = useState("");
  const [editClientName, setEditClientName] = useState("");
  const [editClientEmail, setEditClientEmail] = useState("");
  const [editClientCompanyDetails, setEditClientCompanyDetails] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editVatAmount, setEditVatAmount] = useState("");
  // Existing lines (already saved, editable in place) and freshly-added
  // draft lines (id null, only created server-side on save) in one array,
  // reorderable together - see doSaveEdit. Mirrors newLines' shape/behavior
  // from the create form above.
  const [editLines, setEditLines] = useState<EditLineDraft[]>([]);
  const [editSaving, setEditSaving] = useState(false);
  const [editSaved, setEditSaved] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [editShowAddClientForm, setEditShowAddClientForm] = useState(false);
  const [editNewClientName, setEditNewClientName] = useState("");
  const [editAddClientError, setEditAddClientError] = useState<string | null>(null);
  const [editSavingClient, setEditSavingClient] = useState(false);

  const startEdit = (inv: InvoiceWithExtras) => {
    setEditingId(inv.id);
    setEditDescription(inv.description);
    setEditClientName(inv.client_name);
    setEditClientEmail(inv.client_email ?? "");
    setEditClientCompanyDetails(inv.client_company_details ?? "");
    setEditDueDate(inv.due_date ?? "");
    setEditAmount(String(inv.amount));
    setEditVatAmount(String(inv.vat_amount));
    setEditLines(
      inv.lines.map((l) => ({
        id: l.id,
        description: l.description,
        quantity: String(l.quantity),
        unitPrice: String(l.unit_price),
        discountPercent: (l.discount_percent ?? 0) > 0 ? String(l.discount_percent) : "",
        hadDiscount: (l.discount_percent ?? 0) > 0,
        vatPercent: String(l.vat_percent),
      }))
    );
    setEditError(null);
    setEditShowAddClientForm(false);
    setEditNewClientName("");
    setEditAddClientError(null);
  };
  const closeEdit = () => {
    setEditingId(null);
    setEditError(null);
  };

  // Same "fill in only when blank" autofill as the create form's own
  // setClientNameAndAutofillEmail - never clobbers an email she already has
  // on the invoice or has already typed while editing.
  const setEditClientNameAndAutofillEmail = (name: string) => {
    setEditClientName(name);
    const knownEmail = clientEmailByName[name];
    if (knownEmail) setEditClientEmail((prev) => prev || knownEmail);
  };
  const doAddEditClient = async (formData: FormData) => {
    setEditAddClientError(null);
    setEditSavingClient(true);
    try {
      await createMysClient(formData);
      setEditShowAddClientForm(false);
      setEditNewClientName("");
      startTransition(() => {
        router.refresh();
        setEditSavingClient(false);
      });
    } catch (e) {
      setEditAddClientError(e instanceof Error ? e.message : t("save_failed"));
      setEditSavingClient(false);
    }
  };

  const updateEditLine = (index: number, patch: Partial<Omit<EditLineDraft, "id">>) =>
    setEditLines((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  // Removing an already-saved line calls the server right away (it can
  // refuse - e.g. a payment already recorded - see removeMysInvoiceLine),
  // rather than only on final save, since it may also delete the whole
  // invoice outright if this was its last line. A line added this session
  // (id null) was never saved, so it's just dropped locally. Gated to
  // editLines.length > 1 so the last-saved-line case can never happen from
  // here - down to the last saved line, she has to add+save a replacement
  // first.
  const removeEditLine = async (index: number) => {
    const line = editLines[index];
    if (line.id) {
      setEditError(null);
      try {
        const result = await removeMysInvoiceLine(line.id);
        if (result?.error) {
          setEditError(result.error);
          return;
        }
      } catch (e) {
        setEditError(e instanceof Error ? e.message : t("save_failed"));
        return;
      }
    }
    setEditLines((prev) => prev.filter((_, i) => i !== index));
    if (line.id) startTransition(() => router.refresh());
  };
  const addEditLine = () => setEditLines((prev) => [...prev, { id: null, ...newLineDraft() }]);

  // Same press-and-drag reordering as the create form's newLines above,
  // operating on this edit panel's own editLines instead - separate state
  // since both could in principle be mounted at once (a different row's
  // create form and this row's edit form).
  const editLinesContainerRef = useRef<HTMLDivElement>(null);
  const [editDraggingIndex, setEditDraggingIndex] = useState<number | null>(null);
  const editDragPointerId = useRef<number | null>(null);
  const editRowIndexAtY = (y: number): number | null => {
    const container = editLinesContainerRef.current;
    if (!container) return null;
    const rows = Array.from(container.children) as HTMLElement[];
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i].getBoundingClientRect();
      if (y < rect.top + rect.height / 2) return i;
    }
    return rows.length;
  };
  const startEditLineDrag = (e: React.PointerEvent<HTMLButtonElement>, index: number) => {
    e.preventDefault();
    editDragPointerId.current = e.pointerId;
    setEditDraggingIndex(index);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveEditLineDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editDragPointerId.current !== e.pointerId || editDraggingIndex === null) return;
    const rawTarget = editRowIndexAtY(e.clientY);
    if (rawTarget === null) return;
    const target = rawTarget > editDraggingIndex ? rawTarget - 1 : rawTarget;
    if (target === editDraggingIndex) return;
    setEditLines((prev) => {
      const next = [...prev];
      const [moved] = next.splice(editDraggingIndex, 1);
      next.splice(target, 0, moved);
      return next;
    });
    setEditDraggingIndex(target);
  };
  const endEditLineDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (editDragPointerId.current === e.pointerId) editDragPointerId.current = null;
    setEditDraggingIndex(null);
  };

  const editLinesGross = round2(editLines.reduce((s, l) => s + draftLineGross(l), 0));
  const editLinesSubtotal = round2(editLines.reduce((s, l) => s + draftLineAmount(l), 0));
  const editLinesDiscount = round2(editLinesGross - editLinesSubtotal);
  const editLinesVat = round2(editLines.reduce((s, l) => s + draftLineVat(l), 0));
  const editLinesTotal = round2(editLinesSubtotal + editLinesVat);

  const doSaveEdit = async (invoiceId: string) => {
    setEditError(null);
    setEditSaving(true);
    try {
      // sort_order always carries the final on-screen order, for both an
      // existing line (may have been dragged) and a freshly-added one
      // (addMysInvoiceLine) - so the order she left it in here is exactly
      // what the printed document (and reopening this panel) shows next.
      await Promise.all(
        editLines.map((l, index) => {
          const lineFd = new FormData();
          lineFd.set("description", l.description);
          lineFd.set("quantity", l.quantity);
          lineFd.set("unit_price", l.unitPrice);
          // Only for a line with (or that just lost) a discount - see updateMysInvoiceLine.
          if (Number(l.discountPercent) > 0 || l.hadDiscount) lineFd.set("discount_percent", String(Number(l.discountPercent) || 0));
          lineFd.set("vat_percent", l.vatPercent);
          lineFd.set("sort_order", String(index));
          if (l.id) return updateMysInvoiceLine(l.id, lineFd);
          if (!l.description.trim() || !(Number(l.quantity) > 0)) return Promise.resolve(undefined);
          return addMysInvoiceLine(invoiceId, lineFd);
        })
      );
      const fd = new FormData();
      fd.set("client_name", editClientName);
      fd.set("client_email", editClientEmail);
      fd.set("client_company_details", editClientCompanyDetails);
      fd.set("description", editDescription);
      fd.set("due_date", editDueDate);
      fd.set("amount", editAmount);
      fd.set("vat_amount", editVatAmount);
      const result = await updateMysInvoice(invoiceId, fd);
      if (result?.error) {
        setEditError(result.error);
        setEditSaving(false);
        return;
      }
      startTransition(() => {
        router.refresh();
        setEditSaving(false);
        setEditSaved(true);
      });
      setTimeout(() => {
        setEditSaved(false);
        closeEdit();
      }, 1400);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : t("save_failed"));
      setEditSaving(false);
    }
  };

  // --- Remove the real invoice file issued by the accountant (invoice_path
  // only - see updateMysInvoiceFile). Attaching one from this list was
  // removed (per her request) - it only ever showed for a row with no file
  // yet, and read as confusing clutter next to the other row actions. ---
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const setFileError = (id: string, msg: string | null) =>
    setFileErrors((prev) => {
      const next = { ...prev };
      if (msg) next[id] = msg;
      else delete next[id];
      return next;
    });

  const [removingFileId, setRemovingFileId] = useState<string | null>(null);
  const removeInvoiceFile = async (invoiceId: string) => {
    setFileError(invoiceId, null);
    setRemovingFileId(invoiceId);
    try {
      const fd = new FormData();
      fd.set("invoice_path", "");
      await updateMysInvoiceFile(invoiceId, fd);
      startTransition(() => router.refresh());
    } catch (e) {
      setFileError(invoiceId, e instanceof Error ? e.message : t("save_failed"));
    } finally {
      setRemovingFileId(null);
    }
  };

  // --- Permanently delete an invoice (never just void) - deleteMysInvoicePermanently
  // can refuse (payments already recorded against it), same reasoning as
  // deleteMysExpense's own guard-refusal comment: a plain <form action> has
  // nowhere to catch that, so this runs as a click handler instead.
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const doDeleteInvoice = async (invoiceId: string) => {
    setDeleteError(null);
    setDeletingId(invoiceId);
    try {
      const result = await deleteMysInvoicePermanently(invoiceId);
      if (result?.error) {
        setDeleteError(result.error);
        setDeletingId(null);
      } else {
        startTransition(() => {
          router.refresh();
          setDeletingId(null);
        });
      }
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : t("save_failed"));
      setDeletingId(null);
    }
  };

  // --- Status menu: clicking the status pill itself is the one entry
  // point for changing an invoice's status - the same 3 actions (Proforma,
  // Invoice, Void) are offered regardless of its current status, per
  // explicit confirmation; recording a payment or reverting to draft are
  // deliberately not offered here any more (payments are still recorded
  // from the Debts page, same as before this menu existed). Each action
  // still goes through its own already-guarded server action
  // (markMysInvoiceProforma only actually succeeds from draft, etc.), so an
  // invalid transition for an invoice's current status comes back as a
  // clear error here instead of silently doing the wrong thing.
  //
  // router.refresh() after a successful action is required, not optional -
  // these are called directly from a plain onClick, not a <form action>, so
  // Next.js does not automatically re-render this route with the server
  // action's revalidated data the way it would for an actual form
  // submission. Without it, the status pill kept showing the invoice's old
  // status until a manual page reload. It's wrapped in startTransition (see
  // use-refresh-transition.ts) so it doesn't flash the whole route's
  // loading.tsx skeleton, and statusActionBusy is cleared inside the same
  // transition so the spinner stays up until the refreshed status has
  // actually painted. ---
  const [statusMenuId, setStatusMenuId] = useState<string | null>(null);
  const [statusActionBusy, setStatusActionBusy] = useState(false);
  const [statusActionError, setStatusActionError] = useState<string | null>(null);

  const closeStatusMenu = () => {
    setStatusMenuId(null);
    setStatusActionError(null);
  };

  const doStatusAction = async (invoiceId: string, action: "proforma" | "sent" | "void") => {
    setStatusActionError(null);
    setStatusActionBusy(true);
    try {
      const result =
        action === "proforma"
          ? await markMysInvoiceProforma(invoiceId)
          : action === "sent"
            ? await markMysInvoiceSent(invoiceId)
            : await voidMysInvoice(invoiceId, "reopen");
      if (result?.error) {
        setStatusActionError(result.error);
        setStatusActionBusy(false);
      } else {
        startTransition(() => {
          closeStatusMenu();
          router.refresh();
          setStatusActionBusy(false);
        });
      }
    } catch (e) {
      setStatusActionError(e instanceof Error ? e.message : t("save_failed"));
      setStatusActionBusy(false);
    }
  };

  const [search, setSearch] = useState("");
  const deferredSearchTerm = useDeferredValue(search.trim().toLowerCase());
  // Filters panel (same pattern as the expenses page: collapsed until opened,
  // chips for the status, a count on the toggle while any filter is active).
  const [showFilters, setShowFilters] = useState(false);
  const [statusFilter, setStatusFilter] = useState<MysInvoiceStatus[]>([]);
  const [clientFilter, setClientFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const activeFilterCount = (statusFilter.length > 0 ? 1 : 0) + (clientFilter ? 1 : 0) + (fromDate ? 1 : 0) + (toDate ? 1 : 0);
  const clearFilters = () => {
    setStatusFilter([]);
    setClientFilter("");
    setFromDate("");
    setToDate("");
  };
  const toggleStatusFilter = (s: MysInvoiceStatus) =>
    setStatusFilter((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  // Only statuses/clients that actually occur, so the panel never offers a
  // choice that can't match anything.
  const invoiceStatusesInUse = useMemo(
    () => (["proforma", "sent", "paid", "draft", "void"] as MysInvoiceStatus[]).filter((s) => invoices.some((i) => i.status === s)),
    [invoices]
  );
  const invoiceClients = useMemo(
    () => [...new Set(invoices.map((i) => i.client_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    [invoices]
  );
  const filteredInvoices = useMemo(
    () =>
      invoices.filter((inv) => {
        if (statusFilter.length > 0 && !statusFilter.includes(inv.status)) return false;
        if (clientFilter && inv.client_name !== clientFilter) return false;
        if (fromDate && inv.issued_date < fromDate) return false;
        if (toDate && inv.issued_date > toDate) return false;
        if (!deferredSearchTerm) return true;
        return [inv.invoice_number, inv.client_name, inv.description]
          .filter(Boolean)
          .some((field) => field!.toLowerCase().includes(deferredSearchTerm));
      }),
    [invoices, deferredSearchTerm, statusFilter, clientFilter, fromDate, toDate]
  );
  const { visibleItems: visibleInvoices, hasMore: hasMoreInvoices, loadMore: loadMoreInvoices } = usePagedList(filteredInvoices);


  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("mys_invoices_title")} actions={<>
<Button onClick={() => (showForm ? closeForm() : setShowForm(true))}>
          <AddToggleLabel open={showForm} label={t("mys_add_invoice")} closeLabel={t("close_word")} />
        </Button>
</>} />

      {showForm && (
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 rounded-xl border border-fleet-border bg-white p-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-fleet-ink">{t("mys_invoice_title_label")}</label>
            <input
              value={invoiceTitle}
              onChange={(e) => setInvoiceTitle(e.target.value)}
              placeholder={t("mys_invoice_title_placeholder")}
              className={INPUT_CLASS_COMPACT}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-fleet-ink">{t("mys_ad_hoc_client_name")} *</label>
            <CustomSelect
              value={clientName}
              onChange={(v) => {
                if (v === NEW_CLIENT_OPTION_VALUE) {
                  setShowAddClientForm(true);
                  return;
                }
                setClientNameAndAutofillEmail(v);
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
              className={INPUT_CLASS_COMPACT}
            />
            {showAddClientForm && (
              <div className="flex flex-col gap-2 rounded-lg border border-fleet-border bg-white p-2.5">
                <input
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder={t("mys_client_name_label")}
                  className={INPUT_CLASS_COMPACT}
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
                      setClientNameAndAutofillEmail(newClientName.trim());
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-fleet-ink">{t("mys_invoice_client_email")}</label>
              <input
                type="email"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                className={INPUT_CLASS_COMPACT}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs text-fleet-ink">{t("mys_invoice_due_date")}</label>
              <DateInput value={dueDate} onChange={setDueDate} locale={locale} className={INPUT_CLASS_COMPACT} allowClear />
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-fleet-border pt-3">
            <div className="hidden text-2xs font-medium text-fleet-ink sm:grid sm:grid-cols-16 sm:gap-2">
              <div className="sm:col-span-1" />
              <div className="sm:col-span-4">{t("mys_invoice_line_item_label")}</div>
              <div className="sm:col-span-2">{t("quantity_label")}</div>
              <div className="sm:col-span-2">{t("unit_price_label")}</div>
              <div className="sm:col-span-2">{t("mys_discount_percent_label")}</div>
              <div className="sm:col-span-2">{t("mys_vat_percent_label")}</div>
              <div className="sm:col-span-3 sm:text-end">{t("line_total_label")}</div>
            </div>
            <div ref={linesContainerRef} className="flex flex-col gap-2">
              {newLines.map((line, i) => {
                const lineAmount = draftLineAmount(line);
                return (
                  <div
                    key={i}
                    className={`flex flex-col gap-2 rounded-lg bg-fleet-paper p-2.5 sm:grid sm:grid-cols-16 sm:items-center sm:gap-2 sm:rounded-none sm:bg-transparent sm:p-0 ${
                      draggingIndex === i ? "opacity-50" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onPointerDown={(e) => startLineDrag(e, i)}
                      onPointerMove={moveLineDrag}
                      onPointerUp={endLineDrag}
                      onPointerCancel={endLineDrag}
                      aria-label={t("mys_drag_line_to_reorder")}
                      style={{ touchAction: "none" }}
                      className="flex h-8 cursor-grab items-center justify-center text-fleet-ink active:cursor-grabbing sm:col-span-1"
                    >
                      <GripVertical size={16} />
                    </button>
                    <input
                      value={line.description}
                      onChange={(e) => updateNewLine(i, { description: e.target.value })}
                      placeholder={t("mys_invoice_line_item_label")}
                      className={`${INPUT_CLASS_COMPACT} sm:col-span-4`}
                    />
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={line.quantity}
                      onChange={(e) => updateNewLine(i, { quantity: e.target.value })}
                      onWheel={(e) => e.currentTarget.blur()}
                      aria-label={t("quantity_label")}
                      className={`${INPUT_CLASS_COMPACT} sm:col-span-2`}
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.unitPrice}
                      onChange={(e) => updateNewLine(i, { unitPrice: e.target.value })}
                      onWheel={(e) => e.currentTarget.blur()}
                      placeholder="0"
                      aria-label={t("unit_price_label")}
                      className={`${INPUT_CLASS_COMPACT} sm:col-span-2`}
                    />
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="100"
                        value={line.discountPercent}
                        onChange={(e) => updateNewLine(i, { discountPercent: e.target.value })}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                        aria-label={t("mys_discount_percent_label")}
                        className={`${INPUT_CLASS_COMPACT} min-w-0 flex-1`}
                      />
                      <span className="shrink-0 text-xs text-fleet-ink">%</span>
                    </div>
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={line.vatPercent}
                        onChange={(e) => updateNewLine(i, { vatPercent: e.target.value })}
                        onWheel={(e) => e.currentTarget.blur()}
                        placeholder="0"
                        aria-label={t("mys_vat_percent_label")}
                        className={`${INPUT_CLASS_COMPACT} min-w-0 flex-1`}
                      />
                      <span className="shrink-0 text-xs text-fleet-ink">%</span>
                    </div>
                    <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                      <span className="text-xs font-bold text-fleet-navy sm:hidden">{t("line_total_label")}</span>
                      <span className="text-xs font-bold text-fleet-navy" dir="ltr">
                        {formatCurrency(lineAmount)}
                      </span>
                      {newLines.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeNewLine(i)}
                          aria-label={t("delete_word")}
                          className="shrink-0 text-fleet-ink hover:text-fleet-coral-text"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <button type="button" onClick={addNewLine} className="self-start text-xs font-medium text-fleet-brass hover:underline">
              + {t("mys_add_line_item_cta")}
            </button>
          </div>

          <div className="flex flex-col gap-2 text-xs">
            <div className="flex flex-col gap-0.5 rounded-lg bg-fleet-paper px-3 py-2">
              {newLinesDiscount > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-fleet-ink">{t("mys_invoice_subtotal_before_discount_label")}</span>
                    <span dir="ltr">{formatCurrency(newLinesGross)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fleet-ink">{t("mys_invoice_discount_label")}</span>
                    <span dir="ltr">-{formatCurrency(newLinesDiscount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-fleet-ink">{t("mys_invoice_subtotal_label")}</span>
                <span dir="ltr">{formatCurrency(newLinesSubtotal)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-fleet-ink">{t("mys_vat_amount_label")}</span>
                <span dir="ltr">{formatCurrency(newLinesVat)}</span>
              </div>
            </div>
            <div className="flex justify-between rounded-lg bg-fleet-paper px-3 py-2 text-sm font-bold text-fleet-navy">
              <span>{t("total")}</span>
              <span dir="ltr">{formatCurrency(newLinesTotal)}</span>
            </div>
          </div>

          {saveError && <p className="text-xs text-fleet-coral-text">{saveError}</p>}
          {/* Sticky, not just inline at the end of the form - with the line
              items list free to grow (another client this size had 7+), the
              save button used to end up scrolled well out of view with
              nothing on screen hinting it was still further down. */}
          <div className="sticky bottom-0 -mx-4 -mb-4 flex gap-2 border-t border-fleet-border bg-white px-4 py-3">
            <Button variant="secondary" className="flex-1" onClick={closeForm}>
              {t("close_word")}
            </Button>
            <Button
              variant="secondary"
              className="flex-1"
              disabled={saved !== null || savingKind === "invoice"}
              loading={savingKind === "proforma"}
              onClick={() => doSave(true)}
            >
              {saved === "proforma" ? <span className="flex animate-pop-in items-center gap-2">{t("saved_word")}</span> : t("mys_issue_proforma_cta")}
            </Button>
            <Button
              className="flex-1"
              disabled={saved !== null || savingKind === "proforma"}
              loading={savingKind === "invoice"}
              onClick={() => doSave(false)}
            >
              {saved === "invoice" ? <span className="flex animate-pop-in items-center gap-2">{t("saved_word")}</span> : t("mys_issue_invoice_cta")}
            </Button>
          </div>
        </div>
      )}

      <div className="relative">
        <Search size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-fleet-ink" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("search_placeholder")}
          className={SEARCH_INPUT_CLASS}
        />
      </div>

      <div>
        <Chip active={activeFilterCount > 0} onClick={() => setShowFilters((s) => !s)}>
          <Filter size={14} /> {t("expense_filters")}
          {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
        </Chip>
        {showFilters && (
          <div className="mt-2 flex flex-col gap-3 rounded-xl border border-fleet-border bg-white p-3">
            <div>
              <div className="mb-1.5 text-2xs font-bold text-fleet-ink">{t("status_word")}</div>
              <div className="flex flex-wrap gap-1.5">
                {invoiceStatusesInUse.map((s) => (
                  <Chip key={s} active={statusFilter.includes(s)} onClick={() => toggleStatusFilter(s)}>
                    {statusLabels[s]}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-2xs font-bold text-fleet-ink">{t("mys_ad_hoc_client_name")}</div>
              <CustomSelect
                value={clientFilter}
                onChange={setClientFilter}
                options={[{ value: "", label: t("doc_scope_all") }, ...invoiceClients.map((c) => ({ value: c, label: c }))]}
                searchable
                searchPlaceholder={t("mys_client_search_placeholder")}
                className={INPUT_CLASS_COMPACT}
              />
            </div>
            <div>
              <div className="mb-1.5 text-2xs font-bold text-fleet-ink">
                {t("from_date")} - {t("to_date")}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <DateInput value={fromDate} onChange={setFromDate} locale={locale} className={INPUT_CLASS_COMPACT} allowClear />
                <DateInput value={toDate} onChange={setToDate} locale={locale} className={INPUT_CLASS_COMPACT} allowClear />
              </div>
            </div>
            {activeFilterCount > 0 && (
              <button type="button" onClick={clearFilters} className="self-start text-xs font-bold text-fleet-coral-text hover:underline">
                {t("expense_filters_clear")}
              </button>
            )}
          </div>
        )}
      </div>

      {deleteError && (
        <div className="flex items-center gap-2 rounded-lg border border-fleet-coral bg-fleet-coral/10 px-3 py-2 text-xs text-fleet-coral-text">
          <span className="flex-1">{deleteError}</span>
          <CloseButton label={t("dismiss_word")} onClick={() => setDeleteError(null)} variant="inline" />
        </div>
      )}


      {filteredInvoices.length === 0 ? (
        <p className="rounded-xl border border-dashed border-fleet-brass bg-white p-6 text-center text-sm text-fleet-ink">
          {t("mys_no_invoices")}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {visibleInvoices.map((inv) => {
            const total = round2(inv.amount + inv.vat_amount);
            const paidSoFar = round2(inv.payments.reduce((s, p) => s + p.amount, 0));
            const fileError = fileErrors[inv.id];
            return (
              <div key={inv.id} className="flex flex-col gap-2 rounded-xl border border-fleet-border bg-white p-3">
                {editingId === inv.id ? (
                  <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("mys_ad_hoc_client_name")} *</label>
                      <CustomSelect
                        value={editClientName}
                        onChange={(v) => {
                          if (v === NEW_CLIENT_OPTION_VALUE) {
                            setEditShowAddClientForm(true);
                            return;
                          }
                          setEditClientNameAndAutofillEmail(v);
                        }}
                        options={[
                          { value: NEW_CLIENT_OPTION_VALUE, label: t("mys_new_client_option") },
                          { value: "", label: t("mys_client_select_placeholder") },
                          ...(editClientName && !clientNames.includes(editClientName) ? [{ value: editClientName, label: editClientName }] : []),
                          ...clientNames.map((n) => ({ value: n, label: n })),
                        ]}
                        placeholder={t("mys_client_select_placeholder")}
                        emphasizeEmpty
                        searchable
                        searchPlaceholder={t("mys_client_search_placeholder")}
                        className={INPUT_CLASS_COMPACT}
                      />
                      {editShowAddClientForm && (
                        <div className="flex flex-col gap-2 rounded-lg border border-fleet-border bg-white p-2.5">
                          <input
                            value={editNewClientName}
                            onChange={(e) => setEditNewClientName(e.target.value)}
                            placeholder={t("mys_client_name_label")}
                            className={INPUT_CLASS_COMPACT}
                          />
                          {editAddClientError && <p className="text-xs text-fleet-coral-text">{editAddClientError}</p>}
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="compact"
                              disabled={!editNewClientName.trim()}
                              loading={editSavingClient}
                              onClick={async () => {
                                const fd = new FormData();
                                fd.set("name", editNewClientName.trim());
                                await doAddEditClient(fd);
                                setEditClientNameAndAutofillEmail(editNewClientName.trim());
                              }}
                            >
                              {t("mys_add_client")}
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              size="compact"
                              onClick={() => {
                                setEditShowAddClientForm(false);
                                setEditNewClientName("");
                                setEditAddClientError(null);
                              }}
                            >
                              {t("close_word")}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("mys_invoice_client_email")}</label>
                      <input
                        type="email"
                        value={editClientEmail}
                        onChange={(e) => setEditClientEmail(e.target.value)}
                        className={INPUT_CLASS_COMPACT}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("mys_client_company_details_label")}</label>
                      <textarea
                        rows={2}
                        value={editClientCompanyDetails}
                        onChange={(e) => setEditClientCompanyDetails(e.target.value)}
                        placeholder={t("mys_client_company_details_placeholder")}
                        className={`${INPUT_CLASS_COMPACT} h-auto resize-none py-1.5`}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("description")}</label>
                      <input value={editDescription} onChange={(e) => setEditDescription(e.target.value)} className={INPUT_CLASS_COMPACT} />
                    </div>

                    {editLines.length === 0 ? (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs text-fleet-ink">{t("amount")} *</label>
                          <input
                            type="number"
                            step="0.01"
                            required
                            onWheel={(e) => e.currentTarget.blur()}
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            className={INPUT_CLASS_COMPACT}
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <label className="text-xs text-fleet-ink">{t("mys_vat_amount_label")}</label>
                          <input
                            type="number"
                            step="0.01"
                            onWheel={(e) => e.currentTarget.blur()}
                            value={editVatAmount}
                            onChange={(e) => setEditVatAmount(e.target.value)}
                            className={INPUT_CLASS_COMPACT}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-2 border-t border-fleet-border pt-3">
                        <div className="hidden text-2xs font-medium text-fleet-ink sm:grid sm:grid-cols-16 sm:gap-2">
                          <div className="sm:col-span-1" />
                          <div className="sm:col-span-4">{t("mys_invoice_line_item_label")}</div>
                          <div className="sm:col-span-2">{t("quantity_label")}</div>
                          <div className="sm:col-span-2">{t("unit_price_label")}</div>
                          <div className="sm:col-span-2">{t("mys_discount_percent_label")}</div>
              <div className="sm:col-span-2">{t("mys_vat_percent_label")}</div>
                          <div className="sm:col-span-3 sm:text-end">{t("line_total_label")}</div>
                        </div>
                        <div ref={editLinesContainerRef} className="flex flex-col gap-2">
                          {editLines.map((line, index) => (
                            <div
                              key={line.id ?? `new-${index}`}
                              className={`flex flex-col gap-2 rounded-lg bg-fleet-paper p-2.5 sm:grid sm:grid-cols-16 sm:items-center sm:gap-2 sm:rounded-none sm:bg-transparent sm:p-0 ${
                                editDraggingIndex === index ? "opacity-50" : ""
                              }`}
                            >
                              <button
                                type="button"
                                onPointerDown={(e) => startEditLineDrag(e, index)}
                                onPointerMove={moveEditLineDrag}
                                onPointerUp={endEditLineDrag}
                                onPointerCancel={endEditLineDrag}
                                aria-label={t("mys_drag_line_to_reorder")}
                                style={{ touchAction: "none" }}
                                className="flex h-8 cursor-grab items-center justify-center text-fleet-ink active:cursor-grabbing sm:col-span-1"
                              >
                                <GripVertical size={16} />
                              </button>
                              <input
                                value={line.description}
                                onChange={(e) => updateEditLine(index, { description: e.target.value })}
                                placeholder={t("mys_invoice_line_item_label")}
                                className={`${INPUT_CLASS_COMPACT} sm:col-span-4`}
                              />
                              <input
                                type="number"
                                step="1"
                                min="0"
                                value={line.quantity}
                                onChange={(e) => updateEditLine(index, { quantity: e.target.value })}
                                onWheel={(e) => e.currentTarget.blur()}
                                aria-label={t("quantity_label")}
                                className={`${INPUT_CLASS_COMPACT} sm:col-span-2`}
                              />
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={line.unitPrice}
                                onChange={(e) => updateEditLine(index, { unitPrice: e.target.value })}
                                onWheel={(e) => e.currentTarget.blur()}
                                placeholder="0"
                                aria-label={t("unit_price_label")}
                                className={`${INPUT_CLASS_COMPACT} sm:col-span-2`}
                              />
                              <div className="flex items-center gap-1 sm:col-span-2">
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  max="100"
                                  value={line.discountPercent}
                                  onChange={(e) => updateEditLine(index, { discountPercent: e.target.value })}
                                  onWheel={(e) => e.currentTarget.blur()}
                                  placeholder="0"
                                  aria-label={t("mys_discount_percent_label")}
                                  className={`${INPUT_CLASS_COMPACT} min-w-0 flex-1`}
                                />
                                <span className="shrink-0 text-xs text-fleet-ink">%</span>
                              </div>
                              <div className="flex items-center gap-1 sm:col-span-2">
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  value={line.vatPercent}
                                  onChange={(e) => updateEditLine(index, { vatPercent: e.target.value })}
                                  onWheel={(e) => e.currentTarget.blur()}
                                  placeholder="0"
                                  aria-label={t("mys_vat_percent_label")}
                                  className={`${INPUT_CLASS_COMPACT} min-w-0 flex-1`}
                                />
                                <span className="shrink-0 text-xs text-fleet-ink">%</span>
                              </div>
                              <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                                <span className="text-xs font-bold text-fleet-navy sm:hidden">{t("line_total_label")}</span>
                                <span className="text-xs font-bold text-fleet-navy" dir="ltr">
                                  {formatCurrency(draftLineAmount(line))}
                                </span>
                                {editLines.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeEditLine(index)}
                                    aria-label={t("delete_word")}
                                    className="shrink-0 text-fleet-ink hover:text-fleet-coral-text"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                        <button type="button" onClick={addEditLine} className="self-start text-xs font-medium text-fleet-brass hover:underline">
                          + {t("mys_add_line_item_cta")}
                        </button>
                        <div className="flex flex-col gap-2 text-xs">
                          <div className="flex flex-col gap-0.5 rounded-lg bg-fleet-paper px-3 py-2">
                            {editLinesDiscount > 0 && (
                              <>
                                <div className="flex justify-between">
                                  <span className="text-fleet-ink">{t("mys_invoice_subtotal_before_discount_label")}</span>
                                  <span dir="ltr">{formatCurrency(editLinesGross)}</span>
                                </div>
                                <div className="flex justify-between">
                                  <span className="text-fleet-ink">{t("mys_invoice_discount_label")}</span>
                                  <span dir="ltr">-{formatCurrency(editLinesDiscount)}</span>
                                </div>
                              </>
                            )}
                            <div className="flex justify-between">
                              <span className="text-fleet-ink">{t("mys_invoice_subtotal_label")}</span>
                              <span dir="ltr">{formatCurrency(editLinesSubtotal)}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-fleet-ink">{t("mys_vat_amount_label")}</span>
                              <span dir="ltr">{formatCurrency(editLinesVat)}</span>
                            </div>
                          </div>
                          <div className="flex justify-between rounded-lg bg-fleet-paper px-3 py-2 text-sm font-bold text-fleet-navy">
                            <span>{t("total")}</span>
                            <span dir="ltr">{formatCurrency(editLinesTotal)}</span>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-fleet-ink">{t("mys_invoice_due_date")}</label>
                      <DateInput value={editDueDate} onChange={setEditDueDate} locale={locale} className={INPUT_CLASS_COMPACT} allowClear />
                    </div>
                    {editError && <p className="text-xs text-fleet-coral-text">{editError}</p>}
                    {/* Sticky, same reasoning as the new-invoice form's save
                        row above - a long line-item list used to push this
                        button out of view with nothing on screen to show it
                        was still further down. */}
                    <div className="sticky bottom-0 -mx-3 -mb-3 flex gap-2 border-t border-fleet-border bg-white px-3 py-3">
                      <Button type="button" variant="secondary" className="flex-1" onClick={closeEdit}>
                        {t("close_word")}
                      </Button>
                      <Button
                        type="button"
                        className="flex-1"
                        disabled={editSaving || editSaved}
                        loading={editSaving}
                        onClick={() => doSaveEdit(inv.id)}
                      >
                        {editSaved ? <span className="flex animate-pop-in items-center gap-2">{t("saved_word")}</span> : t("save_edit")}
                      </Button>
                    </div>
                  </div>
                ) : (
                <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm">
                      <span dir="ltr">{inv.invoice_number}</span> · {inv.client_name}
                    </div>
                    <div className="truncate text-xs text-fleet-ink">
                      {inv.description}
                      {" · "}
                      <span dir="ltr">{formatDateDisplay(inv.issued_date)}</span>
                      {inv.due_date && (
                        <>
                          {" · "}
                          {t("mys_invoice_due_date")}: <span dir="ltr">{formatDateDisplay(inv.due_date)}</span>
                        </>
                      )}
                    </div>
                    {paidSoFar > 0 && inv.status !== "paid" && (
                      <div className="truncate text-2xs font-bold text-fleet-brass">
                        {t("mys_invoice_paid_so_far", { amount: formatCurrency(paidSoFar) })}
                      </div>
                    )}
                    {inv.payments.length > 0 && (
                      <div className="truncate text-2xs text-fleet-ink">
                        {inv.payments
                          .map((p) => `${formatDateDisplay(p.paid_date)} · ${p.payment_method ? getPaymentLabels(locale)[p.payment_method] : "—"}`)
                          .join("  |  ")}
                      </div>
                    )}
                    {fileError && <div className="truncate text-2xs font-bold text-fleet-coral-text">{fileError}</div>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setStatusMenuId(inv.id)}
                    className={`shrink-0 rounded-full px-2 py-1 text-2xs font-bold transition-opacity hover:opacity-80 ${STATUS_CLASSES[inv.status]}`}
                  >
                    {statusLabels[inv.status]}
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <Link
                      href={`/mys/invoices/${inv.id}`}
                      aria-label={t("mys_view_invoice_document")}
                      title={t("mys_view_invoice_document")}
                      className="flex h-9 w-9 shrink-0 items-center justify-center text-fleet-ink hover:text-fleet-teal"
                    >
                      <Eye size={16} />
                    </Link>
                    {inv.invoiceUrl && (
                      <>
                        <button type="button" onClick={() => openDocument(inv.invoiceUrl!)}
                          aria-label={t("mys_upload_invoice_cta")}
                          title={t("mys_upload_invoice_cta")}
                          className="flex h-9 w-9 shrink-0 items-center justify-center text-fleet-ink hover:text-fleet-teal"
                        >
                          <ReceiptEuro size={16} />
                        </button>
                        <Button
                          iconOnly
                          variant="ghost" tone="danger"
                          loading={removingFileId === inv.id}
                          onClick={() => removeInvoiceFile(inv.id)}
                          aria-label={t("remove_word")}
                          title={t("remove_word")}
                        >
                          <X size={16} />
                        </Button>
                      </>
                    )}
                    {inv.status !== "void" && <MysInvoiceLineLink invoice={inv} lines={inv.lines} debts={openDebts} locale={locale} />}
                    <MysInvoiceDebtLink invoice={inv} debts={openDebts} linked={inv.linkedDebts} locale={locale} />
                    {inv.status !== "paid" && (
                      <button
                        type="button"
                        onClick={() => startEdit(inv)}
                        aria-label={t("update_word")}
                        title={t("update_word")}
                        className="flex h-9 w-9 shrink-0 items-center justify-center text-fleet-ink hover:text-fleet-navy"
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    <Button
                      iconOnly
                      variant="ghost" tone="danger"
                      loading={deletingId === inv.id}
                      onClick={() => setPendingDeleteId(inv.id)}
                      aria-label={t("delete_word")}
                      title={t("delete_word")}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                  <div className="shrink-0 text-end">
                    <div className="text-sm font-bold text-fleet-navy">{formatCurrency(total)}</div>
                    {inv.vat_amount > 0 && (
                      <div className="text-2xs text-fleet-ink">
                        {t("mys_vat_amount_label")}: {formatCurrency(inv.vat_amount)}
                      </div>
                    )}
                  </div>
                </div>
                )}
              </div>
            );
          })}
          {hasMoreInvoices && (
            <Button variant="secondary" onClick={loadMoreInvoices}>
              {t("load_more_word")}
            </Button>
          )}
        </div>
      )}

      {pendingDeleteId && (
        <ConfirmPopup
          message={t("mys_delete_invoice_confirm")}
          destructive
          locale={locale}
          onCancel={() => setPendingDeleteId(null)}
          onConfirm={() => {
            doDeleteInvoice(pendingDeleteId);
            setPendingDeleteId(null);
          }}
        />
      )}

      {statusMenuId &&
        (() => {
          const menuInvoice = invoices.find((i) => i.id === statusMenuId);
          if (!menuInvoice) return null;
          return (
            <Modal tone="confirm" onClose={() => !statusActionBusy && closeStatusMenu()}>
              <div
                className="flex w-full max-w-sm flex-col gap-4 rounded-xl border border-fleet-border bg-white p-4 shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm text-fleet-navy">{t("mys_status_menu_prompt")}</p>
                  <CloseButton label={t("close_word")} onClick={closeStatusMenu} />
                </div>
                {statusActionError && <p className="text-xs text-fleet-coral-text">{statusActionError}</p>}
                <div className="flex flex-col gap-2">
                  {menuInvoice.status !== "proforma" && (
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      disabled={statusActionBusy}
                      loading={statusActionBusy}
                      onClick={() => doStatusAction(menuInvoice.id, "proforma")}
                    >
                      {t("mys_mark_proforma_cta")}
                    </Button>
                  )}
                  {menuInvoice.status !== "sent" && menuInvoice.status !== "paid" && (
                    <Button
                      type="button"
                      className="w-full"
                      disabled={statusActionBusy}
                      loading={statusActionBusy}
                      onClick={() => doStatusAction(menuInvoice.id, "sent")}
                    >
                      {t("mys_convert_to_invoice_cta")}
                    </Button>
                  )}
                  {menuInvoice.status !== "void" && (
                    <Button
                      type="button"
                      variant="destructive"
                      className="w-full"
                      disabled={statusActionBusy}
                      loading={statusActionBusy}
                      onClick={() => doStatusAction(menuInvoice.id, "void")}
                    >
                      {t("mys_void_invoice")}
                    </Button>
                  )}
                </div>
              </div>
            </Modal>
          );
        })()}

    </div>
  );
}
