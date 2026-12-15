"use client";

import { formatCurrency } from "@/lib/money";
import { useFo } from "./ctx";
import type { MonthStatus } from "@/lib/mys-fo/engine";
import type { KpiTag } from "@/lib/mys-fo/views";

export const CARD = "rounded-xl border border-fleet-border bg-white shadow-sm print:shadow-none print:break-inside-avoid";
export const TH = "border-b border-fleet-border px-2 py-2 text-start text-xs font-semibold tracking-wide text-fleet-ink uppercase whitespace-nowrap";
export const TD = "border-b border-fleet-border/70 px-2 py-1.5 text-sm tabular-nums";
export const TD_NUM = `${TD} text-end whitespace-nowrap`;

export function Section({
  id,
  title,
  subtitle,
  internalOnly = false,
  actions,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  internalOnly?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { mode } = useFo();
  if (internalOnly && mode === "partner") return null;
  return (
    <section id={id} className="flex scroll-mt-4 flex-col gap-3 print:break-before-auto">
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-fleet-border pb-2">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-fleet-navy print:break-after-avoid print:text-lg">{title}</h2>
          {subtitle && <p className="text-xs text-fleet-ink">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Money({ v, className = "" }: { v: number | null | undefined; className?: string }) {
  if (v === null || v === undefined) return <span className="text-fleet-ink">-</span>;
  return (
    <span dir="ltr" className={`tabular-nums whitespace-nowrap ${v < 0 ? "text-fleet-coral-text" : ""} ${className}`}>
      {formatCurrency(v)}
    </span>
  );
}

export function Pct({ v }: { v: number | null | undefined }) {
  if (v === null || v === undefined) return <span className="text-fleet-ink">-</span>;
  return (
    <span dir="ltr" className="tabular-nums">
      {v.toFixed(1)}%
    </span>
  );
}

const TAG_CLASS: Record<KpiTag, string> = {
  actual: "border-fleet-moss/50 bg-fleet-moss/10 text-fleet-moss-text",
  estimate: "border-fleet-brass/40 bg-fleet-highlight text-fleet-brass",
  projection: "border-fleet-amber/60 bg-fleet-amber/10 text-fleet-amber-text",
};

export function Tag({ kind }: { kind: KpiTag }) {
  const { t } = useFo();
  return (
    <span className={`rounded-full border px-1.5 py-px text-3xs font-semibold tracking-wide uppercase ${TAG_CLASS[kind]}`}>
      {t(kind === "actual" ? "tag_actual" : kind === "estimate" ? "tag_estimate" : "tag_projection")}
    </span>
  );
}

export function Kpi({ label, value, tag, sub, tone = "neutral" }: { label: string; value: React.ReactNode; tag?: KpiTag; sub?: React.ReactNode; tone?: "neutral" | "positive" | "negative" }) {
  const toneClass = tone === "positive" ? "text-fleet-moss-text" : tone === "negative" ? "text-fleet-coral-text" : "text-fleet-navy";
  return (
    <div className={`${CARD} flex flex-col gap-1 p-3`}>
      <div className="flex items-start justify-between gap-2">
        <div className="text-2xs font-medium tracking-wide text-fleet-ink uppercase">{label}</div>
        {tag && <Tag kind={tag} />}
      </div>
      <div className={`text-lg font-semibold tabular-nums whitespace-nowrap print:text-base ${toneClass}`} dir="ltr">
        {value}
      </div>
      {sub && <div className="text-xs text-fleet-ink">{sub}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warning"; children: React.ReactNode }) {
  const cls = tone === "warning" ? "border-fleet-amber/60 bg-fleet-amber/10 text-fleet-amber-text" : "border-fleet-border bg-fleet-highlight text-fleet-ink";
  return <div className={`rounded-lg border px-3 py-2 text-xs ${cls} print:break-inside-avoid`}>{children}</div>;
}

export function Details({ summary, children, defaultOpen = false }: { summary: React.ReactNode; children: React.ReactNode; defaultOpen?: boolean }) {
  const { mode } = useFo();
  if (mode === "partner") return null;
  return (
    <details open={defaultOpen} className="rounded-lg border border-fleet-border bg-white print:hidden">
      <summary className="cursor-pointer px-3 py-2 text-sm font-semibold text-fleet-navy">{summary}</summary>
      <div className="overflow-x-auto px-3 pb-3">{children}</div>
    </details>
  );
}

export function TableWrap({ children }: { children: React.ReactNode }) {
  return <div className={`${CARD} overflow-x-auto`}>{children}</div>;
}

const STATUS_CLASS: Record<MonthStatus, string> = {
  actual: "",
  incomplete: "bg-fleet-amber/10 text-fleet-amber-text",
  future: "bg-fleet-highlight text-fleet-ink",
  nodata: "bg-fleet-highlight text-fleet-ink",
};

export function monthLabel(month: string, intl: string, long = false): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(intl, { month: long ? "long" : "short", timeZone: "UTC" });
}

export function MonthHead({ month, status, estimate }: { month: string; status?: MonthStatus; estimate?: boolean }) {
  const { intl, t } = useFo();
  const flag = status === "incomplete" ? t("month_incomplete") : status === "nodata" ? t("month_nodata") : status === "future" ? t("month_future") : estimate ? t("tag_estimate") : null;
  return (
    <th className={`${TH} text-end ${status ? STATUS_CLASS[status] : ""}`}>
      <div>{monthLabel(month, intl)}</div>
      {flag && <div className="text-3xs font-medium normal-case tracking-normal">{flag}</div>}
    </th>
  );
}

export function EmptyRow({ cols, children }: { cols: number; children: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={cols} className="px-3 py-6 text-center text-sm text-fleet-ink">
        {children}
      </td>
    </tr>
  );
}
