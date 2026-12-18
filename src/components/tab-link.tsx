"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Settings, Wallet, CalendarCheck, ClipboardList, PieChart, Users, Tag, ReceiptEuro, TrendingUp, AlertCircle, FileText, Landmark, Percent, Contact, Wrench, Calendar, ChartColumn } from "lucide-react";

export const TAB_ICONS = {
  overview: Compass,
  maintenance: Settings,
  finance: Wallet,
  bookings: CalendarCheck,
  documents: ClipboardList,
  reports: PieChart,
  staff: Users,
  catalog: Tag,
  expenses: ReceiptEuro,
  income: TrendingUp,
  debts: AlertCircle,
  invoices: FileText,
  bankReconciliation: Landmark,
  commissions: Percent,
  clients: Contact,
  technicalIssues: Wrench,
  technicalCalendar: Calendar,
  salaries: Wallet,
  financialOverview: ChartColumn,
  budget: PieChart,
} as const;

export type TabIconName = keyof typeof TAB_ICONS;

export function TabLink({
  href,
  label,
  icon,
  exact = false,
  className = "",
}: {
  href: string;
  label: string;
  icon: TabIconName;
  exact?: boolean;
  className?: string;
}) {
  const pathname = usePathname();
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`));
  const Icon = TAB_ICONS[icon];
  const ref = useRef<HTMLAnchorElement>(null);

  // In a tab row that scrolls sideways (the MYS nav on a phone), keep the
  // current tab visible; a no-op when the row isn't scrollable.
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [active]);

  return (
    <Link
      ref={ref}
      href={href}
      className={`group relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-t-lg px-0.5 py-2 text-center transition-colors sm:gap-1.5 sm:py-3 lg:flex-row lg:justify-center lg:gap-2 lg:px-2 lg:py-2.5 ${
        active ? "text-fleet-navy" : "text-fleet-ink hover:bg-fleet-paper hover:text-fleet-navy"
      } ${className}`}
    >
      {/* Small on mobile so all 6-7 tabs fit on one line without wrapping/
          overlapping. From lg up (wide screens) the icon sits beside its label
          (not above it), which makes the tab row about 26px shorter and keeps more of
          the screen for content. strokeWidth bumped
          slightly above lucide's default (2) - every icon here already
          renders at the exact same box size (the className below, not the
          size prop, wins), but a thin-lined glyph (e.g. TrendingUp) reads
          visually smaller than a bulkier one (e.g. Settings) at an
          identical box size, so a touch more line weight brings the sparser
          icons closer to the denser ones instead of changing anyone's size. */}
      <Icon
        size={14}
        strokeWidth={2.25}
        className={`h-3.5 w-3.5 shrink-0 sm:h-5 sm:w-5 lg:h-[18px] lg:w-[18px] ${active ? "text-fleet-navy" : undefined}`}
      />
      {/* break-words: a long single word (e.g. "Maintenance") has no space
          to wrap at and would otherwise overflow its own flex-1 cell into
          the neighboring tab's label instead of wrapping onto a 2nd line. */}
      <span className="break-words text-3xs font-semibold leading-[1.1] [hyphens:auto] max-lg:w-full lg:min-w-0 sm:text-sm">{label}</span>
      {/* A short, centered pill instead of a full-width underline - reads as
          a single deliberate indicator rather than a heavy rule spanning the
          whole tab cell. */}
      <span
        className={`absolute bottom-0 h-0.5 w-5 rounded-full bg-fleet-navy transition-opacity ${
          active ? "opacity-100" : "opacity-0"
        }`}
      />
    </Link>
  );
}
