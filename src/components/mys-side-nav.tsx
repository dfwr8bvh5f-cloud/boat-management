"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { TAB_ICONS, type TabIconName } from "@/components/tab-link";

export type MysSideNavItem = { href: string; label: string; icon: TabIconName };

// Vertical menu for the MYS section (wide screens only - the layout keeps the
// horizontal TabLink row on phones). Boat pages never use this component.
//
// At rest the menu is fully closed - only a hairline edge handle is left.
// Hovering the edge (or keyboard focus inside it) opens it: the container
// widens and PUSHES the page content aside (nothing is overlaid), and moving
// away closes it again. The menu has no card of its own (no border/background),
// so it reads as part of the page. dir="ltr" keeps it on the physical left in
// Hebrew too.
export function MysSideNav({ items }: { items: MysSideNavItem[] }) {
  const pathname = usePathname();
  return (
    <div className="group relative w-2 shrink-0 self-stretch transition-[width] delay-150 duration-300 ease-in-out hover:w-52 hover:delay-0 focus-within:w-52 focus-within:delay-0 motion-reduce:transition-none print:hidden">
      {/* Invisible hover zone: the whole empty margin to the left of the menu
          (the page is a centred max-w-6xl column with px-4), so reaching the
          left edge of the screen opens it, not only the hairline itself. */}
      <span aria-hidden className="absolute inset-y-0 right-full w-[calc(max(0px,(100vw-72rem)/2)+0.5rem)]" />
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-px bg-fleet-border transition-opacity duration-200 group-hover:opacity-0 group-focus-within:opacity-0"
      />
      <div className="h-full w-52 overflow-hidden">
      <nav dir="ltr" className="flex w-52 flex-col gap-1 py-1 pl-0.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-hover:delay-100 group-focus-within:opacity-100">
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
                active ? "bg-fleet-navy/5 text-fleet-navy" : "text-fleet-ink hover:bg-fleet-navy/5 hover:text-fleet-navy"
              }`}
            >
              <Icon size={18} strokeWidth={2.25} className="h-[18px] w-[18px] shrink-0" />
              <span className="min-w-0 whitespace-nowrap">{label}</span>
            </Link>
          );
        })}
      </nav>
      </div>
    </div>
  );
}
