"use client";

import { CALENDAR_FREE_COLOR, USAGE_TYPE_COLORS } from "@/lib/labels";

// The green (active) / red (inactive) switch with its coloured status text,
// as on a boat's own form (BoatStatusToggle) and on the crew cards. Controlled:
// the caller decides what a click does (e.g. ask for confirmation first).
export function ActiveSwitch({
  active,
  onToggle,
  activeLabel,
  inactiveLabel,
  disabled,
}: {
  active: boolean;
  onToggle: () => void;
  activeLabel: string;
  inactiveLabel: string;
  disabled?: boolean;
}) {
  const color = active ? CALENDAR_FREE_COLOR : USAGE_TYPE_COLORS.charter;
  const label = active ? activeLabel : inactiveLabel;
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={active}
        dir="ltr"
        disabled={disabled}
        onClick={onToggle}
        title={label}
        aria-label={label}
        style={{ background: color }}
        className="relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60"
      >
        <span
          className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${active ? "translate-x-5" : "translate-x-0"}`}
        />
      </button>
      <span className="text-sm font-bold" style={{ color }}>
        {label}
      </span>
    </div>
  );
}
