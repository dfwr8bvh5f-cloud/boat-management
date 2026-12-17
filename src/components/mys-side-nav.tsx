"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TAB_ICONS, type TabIconName } from "@/components/tab-link";

export type MysSideNavItem = { href: string; label: string; icon: TabIconName };

// Vertical menu for the MYS section (wide screens only - the layout keeps the
// horizontal TabLink row on phones). Boat pages never use this component.
export function MysSideNav({ items }: { items: MysSideNavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex w-52 shrink-0 flex-col gap-1 self-start print:hidden">
      {items.map(({ href, label, icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        const Icon = TAB_ICONS[icon];
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
              active ? "bg-fleet-paper text-fleet-navy" : "text-fleet-ink hover:bg-fleet-paper hover:text-fleet-navy"
            }`}
          >
            <Icon size={18} strokeWidth={2.25} className="h-[18px] w-[18px] shrink-0" />
            <span className="min-w-0 break-words">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
