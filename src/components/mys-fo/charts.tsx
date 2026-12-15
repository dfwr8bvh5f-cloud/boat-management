"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, ComposedChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/money";

// The approved fleet tokens only (see DESIGN_SYSTEM.md) - cycled for
// categorical series, never extended with ad-hoc colours.
export const CHART_COLORS = [
  "var(--color-fleet-navy)",
  "var(--color-fleet-brass)",
  "var(--color-fleet-moss)",
  "var(--color-fleet-coral)",
  "var(--color-fleet-amber)",
  "var(--color-fleet-moss-text)",
  "var(--color-fleet-coral-text)",
  "var(--color-fleet-amber-text)",
  "var(--color-fleet-ink)",
];

const AXIS = { fontSize: 11, fill: "#5b6472" };
const money = (v: unknown) => formatCurrency(Number(v));
const short = (v: unknown) => {
  const n = Number(v);
  return Math.abs(n) >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n);
};

export type Series = { key: string; label: string; color: string; line?: boolean };

export function BarsChart({
  data,
  xKey,
  series,
  stacked = false,
  height = 260,
  sign = false,
}: {
  data: Record<string, string | number>[];
  xKey: string;
  series: Series[];
  stacked?: boolean;
  height?: number;
  // colour a single series by sign (profit chart)
  sign?: boolean;
}) {
  const bars = series.filter((s) => !s.line);
  const lines = series.filter((s) => s.line);
  return (
    <div className="w-full" style={{ height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e3e6ec" vertical={false} />
          <XAxis dataKey={xKey} tick={AXIS} axisLine={{ stroke: "#e3e6ec" }} tickLine={false} />
          <YAxis tick={AXIS} axisLine={false} tickLine={false} tickFormatter={short} width={44} />
          <Tooltip formatter={money} />
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {bars.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} stackId={stacked ? "a" : undefined} radius={stacked ? 0 : [3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false}>
              {sign && data.map((d, i) => <Cell key={i} fill={Number(d[s.key]) < 0 ? "var(--color-fleet-coral)" : "var(--color-fleet-moss)"} />)}
            </Bar>
          ))}
          {lines.map((s) => (
            <Line key={s.key} dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} dot={false} isAnimationActive={false} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HBarChart({ data, height }: { data: { name: string; value: number }[]; height?: number }) {
  const h = height ?? Math.max(160, data.length * 28 + 24);
  return (
    <div className="w-full" style={{ height: h }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#e3e6ec" horizontal={false} />
          <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={short} />
          <YAxis type="category" dataKey="name" tick={AXIS} axisLine={false} tickLine={false} width={110} />
          <Tooltip formatter={money} />
          <Bar dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={18} isAnimationActive={false}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.value < 0 ? "var(--color-fleet-coral)" : "var(--color-fleet-navy)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DonutChart({ data, height = 240 }: { data: { name: string; value: number }[]; height?: number }) {
  const positive = data.filter((d) => d.value > 0);
  return (
    <div className="flex flex-col items-center gap-2 sm:flex-row" dir="ltr">
      <div className="w-full sm:w-1/2" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={positive} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="90%" paddingAngle={1} isAnimationActive={false}>
              {positive.map((_, i) => (
                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip formatter={money} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex w-full flex-col gap-1 text-xs sm:w-1/2">
        {positive.map((d, i) => (
          <li key={d.name} className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
              <span className="truncate text-fleet-navy">{d.name}</span>
            </span>
            <span className="tabular-nums text-fleet-ink">{formatCurrency(d.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Top N categories + a single "other" slice, so a long tail never needs more
// colours than the approved palette has.
export function topSlices(rows: { name: string; value: number }[], n: number, otherLabel: string) {
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= n) return sorted;
  const head = sorted.slice(0, n - 1);
  const rest = sorted.slice(n - 1).reduce((s, r) => s + r.value, 0);
  return [...head, { name: otherLabel, value: Math.round(rest * 100) / 100 }];
}
