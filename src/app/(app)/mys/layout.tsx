import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { TabLink } from "@/components/tab-link";
import { MysSideNav } from "@/components/mys-side-nav";
import { getTranslator } from "@/lib/i18n/locale";

// Same persistent-tabs pattern a single boat's own pages use
// (boats/[id]/layout.tsx) - the nav used to live only on /mys/page.tsx
// itself, so switching from e.g. /mys/debts to /mys/invoices meant going
// back to the dashboard first instead of jumping tab to tab directly.
export default async function MysLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireProfile();
  if (profile.role !== "management") redirect("/");

  const { t } = await getTranslator();

  // One list drives the vertical menu; the horizontal row below keeps the
  // same tabs for phones.
  const sideItems = [
    { href: "/mys", label: t("mys_nav_dashboard"), icon: "dashboard", exact: true },
    { href: "/mys/expenses", label: t("mys_nav_expenses"), icon: "expenses" },
    {
      href: "/mys/income",
      label: t("mys_nav_income"),
      icon: "income",
      // Open right under Income while the pointer is over it.
      children: [
        { href: "/mys/debts", label: t("mys_nav_debts"), icon: "debts" },
        { href: "/mys/invoices", label: t("mys_nav_invoices"), icon: "invoices" },
        { href: "/mys/commissions", label: t("mys_nav_commissions"), icon: "commissions" },
      ],
    },
    { href: "/mys/salaries", label: t("mys_nav_salaries"), icon: "salaries" },
    { href: "/mys/budget", label: t("mys_nav_budget"), icon: "budget" },
    {
      href: "/mys/bank-reconciliation",
      label: t("mys_nav_bank_reconciliation"),
      icon: "bankReconciliation",
    },
  ] as const;

  return (
    // From md up: vertical menu pinned to the physical LEFT (rtl:flex-row-reverse
    // puts the first child on the left in RTL too); below md: the tab row.
    <div className="flex flex-col gap-6 md:flex-row md:items-start rtl:md:flex-row-reverse">
      <div className="hidden md:block">
        <MysSideNav items={[...sideItems]} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        {/* The tabs don't fit a phone width without breaking labels mid-word, so
          below sm each tab gets a readable minimum width and the row scrolls
          sideways (the active tab scrolls itself into view, see TabLink);
          from sm up the tabs share the full width exactly as before. */}
        <nav className="flex w-full snap-x md:hidden overflow-x-auto border-b border-fleet-border print:hidden max-sm:[&>a]:min-w-[4.75rem] max-sm:[&>a]:snap-start sm:overflow-visible">
          {/* order-first on both directions keeps the dashboard ahead of the
            bank tab (also order-first in RTL) - equal orders fall back to
            source order, and this one comes first. */}
          <TabLink
            href="/mys"
            label={t("mys_nav_dashboard")}
            icon="dashboard"
            exact
            className="order-first"
          />
          <TabLink
            href="/mys/expenses"
            label={t("mys_nav_expenses")}
            icon="expenses"
          />
          <TabLink
            href="/mys/income"
            label={t("mys_nav_income")}
            icon="income"
          />
          <TabLink href="/mys/debts" label={t("mys_nav_debts")} icon="debts" />
          <TabLink
            href="/mys/invoices"
            label={t("mys_nav_invoices")}
            icon="invoices"
          />
          <TabLink
            href="/mys/commissions"
            label={t("mys_nav_commissions")}
            icon="commissions"
          />
          {/* Clients is hidden from the main row on purpose - the page itself
            (/mys/clients) still exists and works, it's just not a top tab. */}
          <TabLink
            href="/mys/salaries"
            label={t("mys_nav_salaries")}
            icon="salaries"
          />
          <TabLink
            href="/mys/budget"
            label={t("mys_nav_budget")}
            icon="budget"
          />
          {/* Pinned to the physical far-right of the row in both directions
            (last in LTR, first in RTL). */}
          <TabLink
            href="/mys/bank-reconciliation"
            label={t("mys_nav_bank_reconciliation")}
            icon="bankReconciliation"
            className="ltr:order-last rtl:order-first"
          />
        </nav>
        {children}
      </div>
    </div>
  );
}
