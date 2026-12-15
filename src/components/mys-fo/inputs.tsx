"use client";

import { useState } from "react";
import { INPUT_CLASS_INLINE } from "@/lib/ui-classes";
import { formatAmount } from "@/lib/money";
import { useFo } from "./ctx";

// Editable cells are inputs on screen and plain text in print / the partner
// report, so the printed document never shows form controls.
export function NumInput({
  value,
  onChange,
  step = 1,
  width = "w-24",
  allowNull = false,
  suffix,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  step?: number;
  width?: string;
  allowNull?: boolean;
  suffix?: string;
}) {
  const { mode } = useFo();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === null ? "" : String(value));
  const text = value === null ? "-" : `${formatAmount(value)}${suffix ?? ""}`;
  if (mode === "partner") return <span dir="ltr">{text}</span>;
  return (
    <>
      <input
        type="number"
        inputMode="decimal"
        step={step}
        dir="ltr"
        value={shown}
        onChange={(e) => {
          setDraft(e.target.value);
          if (e.target.value === "") {
            if (allowNull) onChange(null);
            return;
          }
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
        onBlur={() => setDraft(null)}
        className={`${INPUT_CLASS_INLINE} ${width} text-end tabular-nums print:hidden`}
      />
      <span dir="ltr" className="hidden print:inline">
        {text}
      </span>
    </>
  );
}

export function TextInput({ value, onChange, width = "w-36", placeholder }: { value: string; onChange: (v: string) => void; width?: string; placeholder?: string }) {
  const { mode } = useFo();
  if (mode === "partner") return <span>{value}</span>;
  return (
    <>
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`${INPUT_CLASS_INLINE} ${width} print:hidden`} />
      <span className="hidden print:inline">{value}</span>
    </>
  );
}

export function MonthInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <input type="month" dir="ltr" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} className={`${INPUT_CLASS_INLINE} w-36 print:hidden`} />;
}
