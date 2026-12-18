"use client";

import { ExportMenu } from "@/components/export-menu";
import type { Locale } from "@/lib/i18n/dictionaries";

// Print-only pages use the same control as every export menu (one action = one button).
export function PrintButton({ locale }: { locale: Locale }) {
  return <ExportMenu locale={locale} onPrint={() => window.print()} />;
}
