"use client";

import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n/translate";
import type { Locale } from "@/lib/i18n/dictionaries";

// "Add new" on the MYS dashboard: goes straight to the add-charge form on the
// Debts page (where a new client can be created from the client picker too),
// instead of opening a one-item menu first.
export function MysAddNewMenu({ locale }: { locale: Locale }) {
  const router = useRouter();
  return (
    <Button type="button" onClick={() => router.push("/mys/debts?add=1")}>
      <Plus /> {translate(locale, "mys_add_new")}
    </Button>
  );
}
