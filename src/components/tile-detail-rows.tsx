export type TileDetailRow = { key: string; label: string; value: string | number };

// Small detail list under a fleet-overview tile's number: one single-line row
// per item (label left, value right), capped at `max` with a "+N" for the rest.
export function TileDetailRows({ rows, max = 3 }: { rows: TileDetailRow[]; max?: number }) {
  if (rows.length === 0) return null;
  const shown = rows.slice(0, max);
  const hidden = rows.length - shown.length;
  return (
    <div className="mt-1.5 flex flex-col gap-0.5 border-t border-fleet-border pt-1.5">
      {shown.map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-2 text-3xs leading-tight">
          <span className="min-w-0 truncate text-fleet-ink">{r.label}</span>
          <span dir="ltr" className="shrink-0 font-bold text-fleet-navy">
            {r.value}
          </span>
        </div>
      ))}
      {hidden > 0 && <div className="text-3xs leading-tight text-fleet-ink/70">+{hidden}</div>}
    </div>
  );
}
