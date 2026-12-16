"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireManagement } from "@/lib/auth";
import { emptyToNull, numberOrNull } from "@/lib/form-utils";
import { MYS_EXPENSE_CATEGORIES, MYS_SUBCATEGORIES_BY_CATEGORY } from "@/lib/labels";
import { getTranslator } from "@/lib/i18n/locale";
import type { MysExpenseCategory } from "@/lib/types/database";

const PATH = "/mys/budget";

function assertYear(year: number) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("Invalid budget year");
}

async function parseLine(category: MysExpenseCategory, formData: FormData) {
  const { t } = await getTranslator();
  if (!MYS_EXPENSE_CATEGORIES.includes(category)) throw new Error("Invalid category");
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error(t("error_subcat_name_required"));

  const amount = numberOrNull(formData.get("amount"));
  if (amount == null || amount < 0) throw new Error(t("error_mys_budget_amount"));

  const months = [...new Set(formData.getAll("month").map(Number))].filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).sort((a, b) => a - b);
  if (months.length === 0) throw new Error(t("error_mys_budget_months"));

  const sub = emptyToNull(formData.get("subcategory"));
  const subcategory = sub && MYS_SUBCATEGORIES_BY_CATEGORY[category]?.includes(sub) ? sub : null;

  // Billing is only meaningful for behalf payments, and stays null (not 0)
  // when left empty so an unpriced line is never read as "billed at zero".
  const clientAmount = category === "boat_payment" ? numberOrNull(formData.get("client_amount")) : null;
  if (clientAmount != null && clientAmount < 0) throw new Error(t("error_mys_budget_amount"));

  return { name, amount, months, subcategory, client_amount: clientAmount, notes: emptyToNull(formData.get("notes")) };
}

export async function addMysBudgetLine(year: number, category: MysExpenseCategory, formData: FormData) {
  const profile = await requireManagement("error_management_only_budget");
  assertYear(year);
  const fields = await parseLine(category, formData);
  const supabase = await createClient();
  const { error } = await supabase.from("mys_budget_lines").insert({ year, category, created_by: profile.id, ...fields });
  if (error) {
    console.error("addMysBudgetLine failed", { year, category, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}

export async function updateMysBudgetLine(lineId: string, category: MysExpenseCategory, formData: FormData) {
  await requireManagement("error_management_only_budget");
  const fields = await parseLine(category, formData);
  const supabase = await createClient();
  const { error } = await supabase
    .from("mys_budget_lines")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", lineId);
  if (error) {
    console.error("updateMysBudgetLine failed", { lineId, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}

export async function removeMysBudgetLine(lineId: string) {
  await requireManagement("error_management_only_budget");
  const supabase = await createClient();
  const { error } = await supabase.from("mys_budget_lines").delete().eq("id", lineId);
  if (error) {
    console.error("removeMysBudgetLine failed", { lineId, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}

// Starts `toYear` as a copy of the previous year's lines. Refuses when
// `toYear` already has lines, so it can never overwrite or double up.
export async function copyMysBudgetFromYear(toYear: number) {
  const profile = await requireManagement("error_management_only_budget");
  assertYear(toYear);
  const supabase = await createClient();
  const [{ count }, { data: prev, error: prevErr }] = await Promise.all([
    supabase.from("mys_budget_lines").select("*", { count: "exact", head: true }).eq("year", toYear),
    supabase.from("mys_budget_lines").select("category, subcategory, name, amount, months, client_amount, notes").eq("year", toYear - 1).order("created_at"),
  ]);
  if (prevErr) throw new Error(prevErr.message);
  if ((count ?? 0) > 0) throw new Error(`Budget ${toYear} already has data`);
  if (!prev || prev.length === 0) return;
  const { error } = await supabase.from("mys_budget_lines").insert(prev.map((r) => ({ ...r, year: toYear, created_by: profile.id })));
  if (error) {
    console.error("copyMysBudgetFromYear failed", { toYear, error });
    throw new Error(error.message);
  }
  revalidatePath(PATH);
}
