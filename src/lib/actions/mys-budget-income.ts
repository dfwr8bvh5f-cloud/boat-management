"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireManagement } from "@/lib/auth";
import { emptyToNull, numberOrNull } from "@/lib/form-utils";
import { getTranslator } from "@/lib/i18n/locale";
import type { MysBudgetIncomeKind } from "@/lib/types/database";

const PATH = "/mys/budget";
const KINDS: MysBudgetIncomeKind[] = ["management_fee", "storage", "commission", "other", "casual_client"];

async function parseIncomeLine(formData: FormData) {
  const { t } = await getTranslator();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error(t("error_subcat_name_required"));
  const kind = String(formData.get("kind") ?? "") as MysBudgetIncomeKind;
  if (!KINDS.includes(kind)) throw new Error("Invalid income kind");
  const amount = numberOrNull(formData.get("amount"));
  if (amount == null || amount < 0) throw new Error(t("error_mys_budget_amount"));
  const months = [...new Set(formData.getAll("month").map(Number))].filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).sort((a, b) => a - b);
  if (months.length === 0) throw new Error(t("error_mys_budget_months"));
  return { name, kind, amount, months, notes: emptyToNull(formData.get("notes")) };
}

export async function addMysBudgetIncomeLine(year: number, formData: FormData) {
  const profile = await requireManagement("error_management_only_budget");
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("Invalid budget year");
  const fields = await parseIncomeLine(formData);
  const supabase = await createClient();
  const { error } = await supabase.from("mys_budget_income_lines").insert({ year, created_by: profile.id, ...fields });
  if (error) {
    console.error("addMysBudgetIncomeLine failed", { year, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}

export async function updateMysBudgetIncomeLine(lineId: string, formData: FormData) {
  await requireManagement("error_management_only_budget");
  const fields = await parseIncomeLine(formData);
  const supabase = await createClient();
  const { error } = await supabase
    .from("mys_budget_income_lines")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", lineId);
  if (error) {
    console.error("updateMysBudgetIncomeLine failed", { lineId, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}

export async function removeMysBudgetIncomeLine(lineId: string) {
  await requireManagement("error_management_only_budget");
  const supabase = await createClient();
  const { error } = await supabase.from("mys_budget_income_lines").delete().eq("id", lineId);
  if (error) {
    console.error("removeMysBudgetIncomeLine failed", { lineId, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}
