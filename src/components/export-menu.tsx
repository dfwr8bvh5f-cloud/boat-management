"use client";

import { Download } from "lucide-react";
import { CustomSelect } from "@/components/custom-select";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// The one export/print control every list and report uses: a single
// "Export / Print" button that opens the same shared dropdown panel as the
// other pickers (CustomSelect with a custom trigger, like the invoice status
// pill) with up to three actions. An action that isn't passed is simply not
// listed, so a screen with nothing to export to Excel shows only what it has.
type Action = "excel" | "pdf" | "print";


export function ExportMenu({
  locale,
  onExcel,
  onPdf,
  onPrint,
}: {
  locale: Locale;
  onExcel?: () => void | Promise<void>;
  onPdf?: () => void;
  onPrint?: () => void;
}) {
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const labels: Record<Action, string> = { excel: t("export_excel"), pdf: t("export_pdf"), print: t("export_menu_print") };
  const handlers: Record<Action, (() => void | Promise<void>) | undefined> = { excel: onExcel, pdf: onPdf, print: onPrint };
  const options = (["excel", "pdf", "print"] as Action[]).filter((a) => handlers[a]).map((a) => ({ value: a, label: labels[a] }));
  if (options.length === 0) return null;

  return (
    <div className="print:hidden">
      {/* The value is never "selected": every pick runs its action, then the
          menu is ready for the next one. Print waits two frames so the closing
          panel is not in the printed page. */}
      <CustomSelect
        ordered
        value=""
        locale={locale}
        options={options}
        onChange={(v) => {
          const run = handlers[v as Action];
          if (!run) return;
          if (v === "print") requestAnimationFrame(() => requestAnimationFrame(() => void run()));
          else void run();
        }}
        trigger={
          <span className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-fleet-border bg-white px-3 py-1.5 text-xs font-bold text-fleet-ink hover:bg-fleet-paper">
            <Download size={14} /> {t("export_menu_label")}
          </span>
        }
      />
    </div>
  );
}

