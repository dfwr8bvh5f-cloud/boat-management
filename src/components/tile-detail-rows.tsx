export type TileDetailRow = { key: string; label: string; value: string | number };

// Small detail list under a fleet-overview tile's number: one single-line row
// per item (label left, value right). Shows every item - the tile grows to fit
// (the other tiles in the row stretch to match its height).
export function TileDetailRows({ rows }: { rows: TileDetailRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-col gap-0.5">
      {rows.map((r) => (
        <div key={r.key} className="flex items-center justify-between gap-2 text-3xs leading-tight">
          <span className="min-w-0 truncate text-fleet-ink">{r.label}</span>
          <span dir="ltr" className="shrink-0 text-fleet-ink">
            {r.value}
          </span>
        </div>
      ))}
    </div>
  );
}
