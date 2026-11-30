"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { useRefreshTransition } from "@/lib/hooks/use-refresh-transition";
import { setMysManagementFeeTemplateActive } from "@/lib/actions/mys-management-fees";
import { AddToggleLabel } from "@/components/add-toggle-label";
import { ConfirmPopup } from "@/components/confirm-popup";
import { MysRecurringChargeForm, type FeeTemplateRow } from "@/components/mys-recurring-charge-form";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";
import { feeScheduleOptions } from "@/lib/mys-fee-schedule-options";
import { nextManagementFee } from "@/lib/mys-management-fees";
import { formatDateDisplay, localDateToISO } from "@/lib/date-format";
import { formatCurrency } from "@/lib/money";

export type { FeeTemplateRow };

// The Recurring charges page: every boat's recurring charge (management/storage
// fees...) as a plain list, like the expenses list - boat, what it is for, how
// often and on which day it bills, the next charge and the amount. The pencil
// on a row (or the New recurring charge button) opens the form above the list,
// the same way adding or editing an expense does. A stopped boat is skipped by
// the due-reminder logic (see computeDueManagementFee).
export function MysRecurringChargesManager({
  templates,
  boats,
  locale,
}: {
  templates: FeeTemplateRow[];
  boats: { id: string; name: string }[];
  locale: Locale;
}) {
  const t = (key: Parameters<typeof translate>[1], vars?: Record<string, string | number>) => translate(locale, key, vars);
  const { startTransition, router } = useRefreshTransition();
  const { frequencyOptions, monthOptions } = feeScheduleOptions(locale);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<FeeTemplateRow | null>(null);
  const [pendingToggle, setPendingToggle] = useState<FeeTemplateRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  // Bring the form into view when a row's pencil opens it.
  useEffect(() => {
    if (formOpen) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [formOpen, editing]);

  const closeForm = () => {
    setFormOpen(false);
    setEditing(null);
  };

  const toggleActive = async (row: FeeTemplateRow) => {
    setError(null);
    setBusy(true);
    try {
      await setMysManagementFeeTemplateActive(row.id, !row.active);
      startTransition(() => {
        router.refresh();
        setBusy(false);
        closeForm();
      });
    } catch (e) {
      console.error("management fee template update failed:", e);
      setError(e instanceof Error ? e.message : t("save_failed"));
      setBusy(false);
    }
  };

  // A to Z by boat name (then by what the charge is for); boats whose billing
  // is stopped go to the end, in the same order.
  const sortedTemplates = [...templates].sort(
    (a, b) =>
      Number(!a.active) - Number(!b.active) ||
      a.boatName.localeCompare(b.boatName, "en", { sensitivity: "base" }) ||
      a.charge_label.localeCompare(b.charge_label, "en", { sensitivity: "base" })
  );

  const scheduleText = (tpl: FeeTemplateRow) => {
    const frequency = frequencyOptions.find((o) => o.value === tpl.frequency)?.label ?? tpl.frequency;
    if (tpl.frequency === "yearly") {
      const month = tpl.trigger_month ? monthOptions[tpl.trigger_month - 1]?.label : "";
      return `${frequency} · ${tpl.trigger_day ?? ""} ${month}`.trim();
    }
    return `${frequency} · ${t("mys_fee_template_billing_day")}: ${tpl.trigger_day ?? t("mys_fee_template_end_of_month")}`;
  };

  const nextChargeText = (tpl: FeeTemplateRow) => {
    const next = nextManagementFee(tpl);
    const due = formatDateDisplay(localDateToISO(next.dueDate.getFullYear(), next.dueDate.getMonth(), next.dueDate.getDate()));
    return t("mys_fee_template_next_charge", { description: next.description, date: due });
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("mys_fee_templates_title")}
        actions={
          <Button
            onClick={() => {
              if (formOpen && editing === null) closeForm();
              else {
                setEditing(null);
                setFormOpen(true);
              }
            }}
          >
            <AddToggleLabel open={formOpen && editing === null} label={t("mys_fee_new_title")} closeLabel={t("close_word")} />
          </Button>
        }
      />

      {formOpen && (
        <div ref={formRef} className="scroll-mt-4">
          <MysRecurringChargeForm
            key={editing?.id ?? "new"}
            locale={locale}
            boats={boats}
            chargeLabels={[...new Set(templates.map((tpl) => tpl.charge_label))]}
            editing={editing}
            onClose={closeForm}
            onToggleActive={setPendingToggle}
          />
        </div>
      )}

      <p className="text-xs text-fleet-ink">{t("mys_fee_templates_amount_hint")}</p>

      {templates.length === 0 && <p className="text-sm text-fleet-ink">{t("mys_fee_templates_empty")}</p>}

      <div className="flex flex-col gap-1.5">
        {sortedTemplates.map((tpl) => (
          <div
            key={tpl.id}
            className={`flex flex-nowrap items-center gap-1.5 rounded-xl border border-fleet-border bg-white p-3 sm:gap-3 ${tpl.active ? "" : "opacity-70"}`}
          >
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-fleet-navy">{tpl.boatName}</div>
              <div className="text-xs text-fleet-ink sm:truncate">
                {tpl.charge_label} · {scheduleText(tpl)}
              </div>
              <div className="text-xs text-fleet-ink sm:truncate">
                {tpl.active ? nextChargeText(tpl) : t("mys_fee_template_stopped")}
                {tpl.start_date && ` · ${t("mys_fee_start_date")}: ${formatDateDisplay(tpl.start_date)}`}
              </div>
            </div>
            <div dir="ltr" className="w-[5.5rem] shrink-0 whitespace-nowrap text-end text-sm font-bold tabular-nums text-fleet-navy sm:w-28 sm:text-base">
              {formatCurrency(tpl.amount)}
            </div>
            <Button
              iconOnly
              variant="ghost"
              size="compact"
              aria-label={t("edit_word")}
              title={t("edit_word")}
              onClick={() => {
                setEditing(tpl);
                setFormOpen(true);
              }}
            >
              <Pencil />
            </Button>
          </div>
        ))}
      </div>

      {error && <p className="text-xs text-fleet-coral-text">{error}</p>}

      {pendingToggle && (
        <ConfirmPopup
          message={t(pendingToggle.active ? "mys_fee_template_stop_confirm" : "mys_fee_template_resume_confirm", {
            boat: pendingToggle.boatName,
            label: pendingToggle.charge_label,
          })}
          destructive={pendingToggle.active}
          locale={locale}
          onCancel={() => setPendingToggle(null)}
          onConfirm={() => {
            const row = pendingToggle;
            setPendingToggle(null);
            if (!busy) void toggleActive(row);
          }}
        />
      )}
    </div>
  );
}
