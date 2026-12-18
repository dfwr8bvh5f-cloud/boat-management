"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { TAB_ICONS, type TabIconName } from "@/components/tab-link";

export type MysSideNavLeaf = { href: string; label: string; icon: TabIconName; exact?: boolean };
// A group has a main page of its own plus pages that open right under it
// while the pointer is over the group (in the menu itself, not a separate panel).
export type MysSideNavItem = MysSideNavLeaf & { children?: readonly MysSideNavLeaf[] };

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
  // The group that was opened by hovering it stays open until the pointer leaves
  // the whole menu. Collapsing it as soon as the pointer left the group made the
  // rows below (Salaries...) slide up away from the pointer heading for them.
  const [openHref, setOpenHref] = useState<string | null>(null);
  // Choosing a page closes the menu right away: the pointer is still over it
  // and the clicked link keeps focus, so hover/focus-within alone would hold
  // it open. Lifted again once the pointer leaves the menu.
  const [closed, setClosed] = useState(false);
  return (
    <div
      onMouseLeave={() => {
        setOpenHref(null);
        setClosed(false);
      }}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest("a")) {
          setClosed(true);
          setOpenHref(null);
          (document.activeElement as HTMLElement | null)?.blur();
        }
      }}
      className={`group relative w-2 shrink-0 self-stretch transition-[width] delay-150 duration-300 ease-in-out motion-reduce:transition-none print:hidden ${
        closed ? "" : "hover:w-52 hover:delay-0 focus-within:w-52 focus-within:delay-0"
      }`}
    >
      {/* Invisible hover zone: the whole empty margin to the left of the menu
          (the page is a centred max-w-6xl column with px-4), so reaching the
          left edge of the screen opens it, not only the hairline itself. */}
      <span aria-hidden className="absolute inset-y-0 right-full w-[calc(max(0px,(100vw-72rem)/2)+0.5rem)]" />
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-px bg-fleet-border transition-opacity duration-200 group-hover:opacity-0 group-focus-within:opacity-0"
      />
      {/* Bleeds 12px past the container's left edge so the nav can sit 8px left of it: the row icons then line up with the "All boats" label in the header while the hover highlight keeps its own left padding. */}
      <div className="-ml-3 h-full w-[13.75rem] overflow-hidden pl-3">
      <nav dir="ltr" className={`${closed ? "pointer-events-none !opacity-0 " : ""}-ml-2 flex w-52 flex-col gap-1 py-1 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-hover:delay-100 group-focus-within:opacity-100`}>
        {items.map((item) => {
          const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
          const row = ({ href, label, icon }: MysSideNavLeaf, active: boolean, nested = false) => {
            const Icon = TAB_ICONS[icon];
            return (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? "page" : undefined}
                title={label}
                className={`flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm font-semibold transition-colors ${nested ? "ps-8 font-medium" : ""} ${
                  active ? "bg-fleet-navy/5 text-fleet-navy" : "text-fleet-ink hover:bg-fleet-navy/5 hover:text-fleet-navy"
                }`}
              >
                <Icon size={18} strokeWidth={2.25} className="h-[18px] w-[18px] shrink-0" />
                <span className="min-w-0 whitespace-nowrap">{label}</span>
              </Link>
            );
          };
          if (!item.children?.length) return row(item, item.exact ? pathname === item.href : isActive(item.href));
          const childActive = item.children.some((c) => isActive(c.href));
          return (
            <div key={item.href} onMouseEnter={() => setOpenHref(item.href)} className="group/sub flex flex-col gap-1">
              {row(item, isActive(item.href) || childActive)}
              {/* The pages under the group slide open below it on hover / keyboard focus and stay open while the pointer is anywhere in the menu. */}
              <div className={`grid transition-[grid-template-rows] duration-200 ease-in-out group-focus-within/sub:grid-rows-[1fr] motion-reduce:transition-none ${openHref === item.href ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                <div className="flex min-h-0 flex-col gap-1 overflow-hidden">{item.children.map((c) => row(c, isActive(c.href), true))}</div>
              </div>
            </div>
          );
        })}
      </nav>
      </div>
    </div>
  );
}
