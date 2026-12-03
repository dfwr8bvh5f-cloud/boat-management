import { Check } from "lucide-react";

// `onCheck` (optional) adds a small check button at the end of the row; the
// caller owns what it does (e.g. acknowledge and drop the row).
export type TileDetailRow = {
  key: string;
  label: string;
  value: string | number;
  onCheck?: () => void;
  checkLabel?: string;
  checkDisabled?: boolean;
};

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
          <span className="flex shrink-0 items-center gap-1">
            <span dir="ltr" className="text-fleet-ink">
              {r.value}
            </span>
            {r.onCheck && (
              <span
                role="button"
                tabIndex={0}
                aria-label={r.checkLabel}
                title={r.checkLabel}
                aria-disabled={r.checkDisabled}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!r.checkDisabled) r.onCheck?.();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!r.checkDisabled) r.onCheck?.();
                  }
                }}
                className={`-m-1 flex items-center justify-center p-1 text-fleet-ink hover:text-fleet-moss-text ${
                  r.checkDisabled ? "opacity-50" : ""
                }`}
              >
                <Check size={12} />
              </span>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}
