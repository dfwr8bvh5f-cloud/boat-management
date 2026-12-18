"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TAB_ICONS, type TabIconName } from "@/components/tab-link";

export type MysSideNavItem = { href: string; label: string; icon: TabIconName };

// Vertical menu for the MYS section (wide screens only - the layout keeps the
// horizontal TabLink row on phones). Boat pages never use this component.
//
// Behaves like a cupboard door: at rest only a narrow strip of icons shows
// (a fixed w-11 column, so the page content never shifts); hovering it (or
// keyboard focus inside it) slides the full menu out over the content, and
// moving away slides it back in. The panel is always laid out at its full
// width and revealed with a clip-path, so the animation is a pure CSS
// transition. dir="ltr" keeps the icons on the visible left edge in Hebrew
// too (the menu is pinned to the physical left in both directions).
export function MysSideNav({ items }: { items: MysSideNavItem[] }) {
  const pathname = usePathname();
  return (
    <div className="group relative w-11 shrink-0 self-stretch print:hidden">
      <nav
        dir="ltr"
        className="absolute left-0 top-0 z-20 flex w-52 flex-col gap-1 rounded-xl border border-fleet-border bg-white p-1 transition-[clip-path] delay-150 duration-300 ease-in-out [clip-path:inset(0_10rem_0_0_round_0.75rem)] group-hover:delay-0 group-hover:[clip-path:inset(0_0_0_0_round_0.75rem)] group-focus-within:delay-0 group-focus-within:[clip-path:inset(0_0_0_0_round_0.75rem)] motion-reduce:transition-none"
      >
        {items.map(({ href, label, icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          const Icon = TAB_ICONS[icon];
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              title={label}
              className={`flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm font-semibold transition-colors ${
                active ? "bg-fleet-paper text-fleet-navy" : "text-fleet-ink hover:bg-fleet-paper hover:text-fleet-navy"
              }`}
            >
              <Icon size={18} strokeWidth={2.25} className="h-[18px] w-[18px] shrink-0" />
              <span className="min-w-0 whitespace-nowrap">{label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
