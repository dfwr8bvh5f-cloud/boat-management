import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { MysRecurringChargesManager } from "@/components/mys-recurring-charges-manager";
import { MysBackLink } from "@/components/mys-back-link";
import { getTranslator } from "@/lib/i18n/locale";

// Every boat's recurring charge (management/storage fees...), where a new one
// is added and an existing one's amount, frequency and billing day are edited.
// Reached from the pencil on the /mys dashboard; not a top tab, like /mys/clients.
export default async function MysRecurringChargesPage() {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { locale } = await getTranslator();
  const supabase = await createClient();

  const [{ data: templates }, { data: boats }] = await Promise.all([
    supabase.from("mys_management_fee_templates").select("*").order("created_at"),
    supabase.from("boats").select("id, name").order("name"),
  ]);
  const boatNameById = new Map((boats ?? []).map((b) => [b.id, b.name]));

  return (
    <div className="flex flex-col gap-3">
      <MysBackLink locale={locale} />
      <MysRecurringChargesManager
        templates={(templates ?? []).map((tpl) => ({
          id: tpl.id,
          boat_id: tpl.boat_id,
          amount: tpl.amount,
          charge_label: tpl.charge_label,
          frequency: tpl.frequency,
          trigger_day: tpl.trigger_day,
          trigger_month: tpl.trigger_month ?? null,
          start_date: tpl.start_date ?? null,
          last_handled_period: tpl.last_handled_period,
          created_at: tpl.created_at,
          active: tpl.active,
          boatName: boatNameById.get(tpl.boat_id) ?? "",
        }))}
        boats={boats ?? []}
        locale={locale}
      />
    </div>
  );
}
