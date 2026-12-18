"use client";

import { ExportMenu } from "@/components/export-menu";
import type { Locale } from "@/lib/i18n/dictionaries";

// Export / Print for the printable budget report. The report is its own page
// (charts and all), so it is loaded into an off-screen frame and printed from
// there with the browser's own print engine - same as the other PDF exports:
// "Save as PDF" in the print dialog gives the PDF, the printer gives the print.
function printReport(year: number) {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;left:-10000px;top:0;width:1100px;height:900px;border:0";
  iframe.src = `/mys/budget/report?year=${year}`;
  const cleanup = () => iframe.remove();
  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      console.error("MYS budget report: could not open the print frame");
      cleanup();
      return;
    }
    win.addEventListener("afterprint", cleanup);
    // Let the charts finish laying out before the print dialog opens.
    setTimeout(() => {
      win.focus();
      win.print();
    }, 500);
  };
  document.body.appendChild(iframe);
}

export function MysBudgetReportExport({ year, locale }: { year: number; locale: Locale }) {
  const run = () => printReport(year);
  return <ExportMenu locale={locale} onPdf={run} onPrint={run} />;
}
