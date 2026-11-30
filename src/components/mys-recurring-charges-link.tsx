"use client";

import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// The pencil on the /mys dashboard: opens the Recurring charges page, where
// recurring charges are added and edited.
export function MysRecurringChargesLink({ locale }: { locale: Locale }) {
  const router = useRouter();
  const label = translate(locale, "mys_fee_templates_edit_cta");
  return (
    <Button type="button" variant="secondary" iconOnly aria-label={label} title={label} onClick={() => router.push("/mys/recurring-charges")}>
      <Pencil />
    </Button>
  );
}
