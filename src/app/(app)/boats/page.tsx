import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { QuickExpenseForm } from "@/components/quick-expense-form";
import { QuickIssueForm } from "@/components/quick-issue-form";
import { TileDetailRows } from "@/components/tile-detail-rows";
import { FinancialApprovalTile, type FinancialApprovalItem } from "@/components/financial-approval-tile";
import { approveExpense } from "@/lib/actions/expenses";
import { approveStaff } from "@/lib/actions/staff";
import { approveIncome } from "@/lib/actions/incomes";
import { approveCashTransaction } from "@/lib/actions/cash";
import { formatCurrency } from "@/lib/money";
import { getCashTxLabels } from "@/lib/labels";
import { DefectStatusRows, DEFECT_SUMMARY_STATUSES, type DefectSummaryStatus } from "@/components/fleet-defects-breakdown";
import { FleetBoatList } from "@/components/fleet-boat-list";
import { DotsLoader } from "@/components/dots-loader";
import { Plus, Wrench, Settings, ClipboardCheck } from "lucide-react";
import { getTranslator } from "@/lib/i18n/locale";
import { ExpiringDocsTile } from "@/components/expiring-docs-tile";
import { UpcomingServicesTile } from "@/components/upcoming-services-tile";
import { getFleetUpcomingServices } from "@/lib/fleet-upcoming-services";
import type { DocumentType } from "@/lib/types/database";

// Roughly matches a real boat card's height so the fleet list streaming in
// doesn't shift the page once it lands.
const FLEET_LIST_SKELETON = (
  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
    {[0, 1, 2].map((i) => (
      <div key={i} className="flex h-[92px] items-center justify-center rounded-xl border border-fleet-border bg-white p-3">
        <DotsLoader size="sm" className="text-fleet-border" />
      </div>
    ))}
  </div>
);

const FINANCIAL_TILE_ROWS = 5;

function daysUntil(dateStr: string) {
  return Math.round((new Date(dateStr).getTime() - Date.now()) / 86_400_000);
}

export default async function BoatsPage() {
  const profile = await requireProfile();

  if (profile.role !== "management") {
    redirect(profile.boat_id ? `/boats/${profile.boat_id}` : "/");
  }

  const { t, locale } = await getTranslator();
  const supabase = await createClient();
  const [
    { data: boats },
    pendingIssueRows,
    pendingExpensesRes,
    pendingStaffRes,
    pendingIncomesRes,
    pendingCashRes,
    expiringDocs,
    { data: technicians },
  ] = await Promise.all([
    supabase.from("boats").select("*").order("name"),
    fetchAllRows<{ boat_id: string }>((from, to) => supabase.from("issues").select("boat_id").eq("status", "pending").range(from, to)),
    // Exact total + the oldest few records of each kind (the tile lists the
    // first FINANCIAL_TILE_ROWS overall, oldest first, with a quick approve).
    supabase.from("expenses").select("id, boat_id, description, amount, created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(FINANCIAL_TILE_ROWS),
    supabase.from("staff").select("id, boat_id, name, created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(FINANCIAL_TILE_ROWS),
    supabase.from("incomes").select("id, boat_id, source, amount, created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(FINANCIAL_TILE_ROWS),
    supabase.from("cash_transactions").select("id, boat_id, type, amount, created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(FINANCIAL_TILE_ROWS),
    fetchAllRows<{
      id: string;
      boat_id: string;
      name: string;
      doc_type: DocumentType;
      expiry_date: string | null;
      expiry_ack_date: string | null;
    }>((from, to) =>
      supabase
        .from("documents")
        .select("id, boat_id, name, doc_type, expiry_date, expiry_ack_date")
        .not("expiry_date", "is", null)
        .range(from, to)
    ),
    supabase.from("technicians").select("*").order("name"),
  ]);

  // Same rule as the fleet defects list: inactive boats' defects don't count.
  const inactiveBoatIds = (boats ?? []).filter((b) => b.status === "inactive").map((b) => b.id);
  let openIssuesQuery = supabase.from("issues").select("id", { count: "exact", head: true }).not("op_status", "in", "(completed,cancelled)");
  if (inactiveBoatIds.length > 0) openIssuesQuery = openIssuesQuery.not("boat_id", "in", `(${inactiveBoatIds.join(",")})`);
  // One head-count per category (legacy "not_started" rows read as pending).
  const defectCountQueries = DEFECT_SUMMARY_STATUSES.map((s) => {
    let q = supabase
      .from("issues")
      .select("id", { count: "exact", head: true })
      .in("op_status", s === "pending" ? ["pending", "not_started"] : [s]);
    if (inactiveBoatIds.length > 0) q = q.not("boat_id", "in", `(${inactiveBoatIds.join(",")})`);
    return q;
  });
  const [{ count: fleetOpenIssuesCount }, upcomingServices, defectCountResults] = await Promise.all([
    openIssuesQuery,
    getFleetUpcomingServices(supabase, boats ?? []).catch((e) => {
      console.error("boats page: upcoming services failed", e);
      return [];
    }),
    Promise.all(defectCountQueries),
  ]);
  const defectCounts = Object.fromEntries(
    DEFECT_SUMMARY_STATUSES.map((s, i) => {
      const { count, error } = defectCountResults[i];
      if (error) console.error(`boats page: defect count failed for ${s}`, error);
      return [s, count ?? 0];
    })
  ) as Record<DefectSummaryStatus, number>;

  for (const [name, res] of [["expenses", pendingExpensesRes], ["staff", pendingStaffRes], ["incomes", pendingIncomesRes], ["cash_transactions", pendingCashRes]] as const) {
    if (res.error) console.error(`boats page: pending ${name} query failed`, res.error);
  }
  const pendingFinancialCount = (pendingExpensesRes.count ?? 0) + (pendingStaffRes.count ?? 0) + (pendingIncomesRes.count ?? 0) + (pendingCashRes.count ?? 0);
  const boatNameById = new Map((boats ?? []).map((b) => [b.id, b.name]));

  // Detail lines shown inside the approval tiles. Biggest group first.
  const pendingIssuesCount = pendingIssueRows.length;
  const pendingIssuesByBoat = new Map<string, number>();
  for (const r of pendingIssueRows) pendingIssuesByBoat.set(r.boat_id, (pendingIssuesByBoat.get(r.boat_id) ?? 0) + 1);
  const technicalApprovalRows = [...pendingIssuesByBoat.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([boatId, n]) => ({ key: boatId, label: boatNameById.get(boatId) ?? "", value: n }));
  const cashTxLabels = getCashTxLabels(locale);
  const boatLabel = (id: string) => boatNameById.get(id) ?? "";
  const financialApprovalItems: (FinancialApprovalItem & { createdAt: string })[] = [
    ...(pendingExpensesRes.data ?? []).map((e) => ({
      key: `expense-${e.id}`,
      createdAt: e.created_at,
      label: `${boatLabel(e.boat_id)} · ${e.description}`,
      amount: formatCurrency(e.amount),
      approveAction: approveExpense.bind(null, e.boat_id, e.id),
    })),
    ...(pendingStaffRes.data ?? []).map((m) => ({
      key: `staff-${m.id}`,
      createdAt: m.created_at,
      label: `${boatLabel(m.boat_id)} · ${m.name}`,
      amount: null,
      approveAction: approveStaff.bind(null, m.boat_id, m.id),
    })),
    ...(pendingIncomesRes.data ?? []).map((i) => ({
      key: `income-${i.id}`,
      createdAt: i.created_at,
      label: `${boatLabel(i.boat_id)} · ${i.source}`,
      amount: formatCurrency(i.amount),
      approveAction: approveIncome.bind(null, i.boat_id, i.id),
    })),
    ...(pendingCashRes.data ?? []).map((c) => ({
      key: `cash-${c.id}`,
      createdAt: c.created_at,
      label: `${boatLabel(c.boat_id)} · ${cashTxLabels[c.type as keyof typeof cashTxLabels] ?? c.type}`,
      amount: formatCurrency(c.amount),
      approveAction: approveCashTransaction.bind(null, c.boat_id, c.id),
    })),
  ]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, FINANCIAL_TILE_ROWS);
  const fleetExpiringDocs = (expiringDocs ?? [])
    .filter(
      (d): d is typeof d & { expiry_date: string } =>
        d.expiry_date != null && daysUntil(d.expiry_date) <= 30 && d.expiry_ack_date !== d.expiry_date
    )
    .map((d) => ({
      id: d.id,
      name: d.name,
      docType: d.doc_type,
      expiryDate: d.expiry_date,
      boatId: d.boat_id,
      boatName: boatNameById.get(d.boat_id) ?? "",
    }))
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  // Sub-boats don't run their own finance (same rule as the per-boat quick
  // expense shortcut), so they're left out of the fleet-wide picker.
  const expenseBoats = (boats ?? [])
    .filter((b) => !b.parent_boat_id)
    .map((b) => ({ id: b.id, name: b.name, boat_type: b.boat_type }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="flex flex-col gap-3">
      <PageHeader title={t("fleet_title")} actions={<>
<Link
          href="/boats/new"
          className="flex items-center gap-1.5 rounded-full bg-fleet-navy px-3.5 py-2 text-sm font-semibold text-fleet-paper transition-transform hover:opacity-90 active:scale-[0.97]"
        >
          <Plus size={16} /> {t("add_boat")}
        </Link>
</>} />

      <div className="flex flex-col gap-1.5">
        <div className="text-xs font-bold text-fleet-ink">{t("fleet_overview")}</div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
          <Link
            href="/approvals?type=technical"
            className={`rounded-xl border p-2 hover:shadow-sm ${pendingIssuesCount > 0 ? "border-fleet-brass bg-fleet-highlight" : "border-fleet-border bg-white"}`}
          >
            <div className="flex items-center gap-1 text-3xs leading-tight text-fleet-ink">
              <Wrench size={14} className="shrink-0" /> <span>{t("approvals_technical")}</span>
            </div>
            <div className={`mt-1 text-base font-bold ${pendingIssuesCount > 0 ? "text-fleet-brass" : "text-fleet-moss-text"}`}>
              {pendingIssuesCount}
            </div>
            <TileDetailRows rows={technicalApprovalRows} />
          </Link>
          <FinancialApprovalTile total={pendingFinancialCount} items={financialApprovalItems} locale={locale} />
          <Link
            href="/technical/issues"
            className={`rounded-xl border p-2 hover:shadow-sm ${(fleetOpenIssuesCount ?? 0) > 0 ? "border-fleet-coral bg-fleet-coral/5" : "border-fleet-border bg-white"}`}
          >
            <div className="flex items-center gap-1 text-3xs leading-tight text-fleet-ink">
              <ClipboardCheck size={14} className="shrink-0" /> <span>{t("open_issues")}</span>
            </div>
            <div className={`mt-1 text-base font-bold ${(fleetOpenIssuesCount ?? 0) > 0 ? "text-fleet-coral-text" : "text-fleet-moss-text"}`}>
              {fleetOpenIssuesCount ?? 0}
            </div>
            <DefectStatusRows counts={defectCounts} locale={locale} />
          </Link>
          <UpcomingServicesTile items={upcomingServices} locale={locale} />
          <ExpiringDocsTile docs={fleetExpiringDocs} locale={locale} />
        </div>
      </div>

      {expenseBoats.length > 0 && (
        <div className="group flex items-stretch gap-2 transition-[gap] duration-300 has-[details[open]]:gap-0">
          {/* Hebrew is RTL (first DOM child renders rightmost); English/Greek
              are LTR, where the same physical "right" position is the last
              DOM child - order-last flips it there without touching dir.
              Collapses away (width/opacity/border, all transitioned) the
              moment either quick-add form below opens, via :has() on the
              native <details open> those forms already use - no client
              state needed here to know a sibling form expanded. */}
          <Link
            href="/technical"
            aria-label={t("nav_maintenance")}
            title={t("nav_maintenance")}
            className={`flex w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-fleet-border bg-white text-fleet-navy transition-all duration-300 hover:bg-fleet-paper group-has-[details[open]]:w-0 group-has-[details[open]]:border-0 group-has-[details[open]]:opacity-0 ${
              locale === "he" ? "" : "order-last"
            }`}
          >
            <Settings size={16} className="shrink-0" />
          </Link>
          <div className="flex flex-1 flex-col gap-2">
            <QuickExpenseForm boats={expenseBoats} locale={locale} />
            <QuickIssueForm boats={expenseBoats} technicians={technicians ?? []} locale={locale} isManagement />
          </div>
        </div>
      )}

      <Suspense fallback={FLEET_LIST_SKELETON}>
        <FleetBoatList boats={boats ?? []} locale={locale} />
      </Suspense>
    </div>
  );
}
