// Pure-SVG charts for the printable MYS budget report (no client JS, prints
// as vector). Every value is computed from the arrays passed in.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const f0 = (v: number) => Math.round(v).toLocaleString("en-US");
export const REPORT_PALETTE = ["#0b1f38", "#4c6585", "#8fa3bd", "#5b6472", "#c98787", "#b9b750", "#78bb7a", "#7b1e2e"];

const X0 = 50;
const W = 640;

// Round the axis top up to a clean step so bars never clip.
function niceMax(v: number): { max: number; step: number } {
  const step = v <= 20000 ? 5000 : v <= 60000 ? 10000 : 20000;
  return { max: Math.max(step, Math.ceil(v / step) * step), step };
}

function Grid({ lo, max, step, y0, h }: { lo: number; max: number; step: number; y0: number; h: number }) {
  const ticks: number[] = [];
  for (let v = lo; v <= max + 1e-9; v += step) ticks.push(v);
  return (
    <>
      {ticks.map((v) => {
        const y = y0 + h - ((v - lo) / (max - lo)) * h;
        return (
          <g key={v}>
            <line x1={X0} x2={X0 + W} y1={y} y2={y} stroke="#e3e6ec" />
            <text x={X0 - 6} y={y + 3} textAnchor="end" fontSize="9" fill="#5b6472">{f0(v)}</text>
          </g>
        );
      })}
    </>
  );
}

function Legend({ items, y }: { items: { name: string; color: string }[]; y: number }) {
  // x of each entry = start + the widths of the entries before it.
  const xs = items.map((_, i) => X0 + items.slice(0, i).reduce((sum, it) => sum + 22 + it.name.length * 5.6, 0));
  return (
    <>
      {items.map((it, i) => (
        <g key={it.name}>
          <rect x={xs[i]} y={y} width="9" height="9" fill={it.color} />
          <text x={xs[i] + 13} y={y + 8} fontSize="10" fill="#0b1f38">{it.name}</text>
        </g>
      ))}
    </>
  );
}

export function IncomeVsExpensesChart({ income, expenses }: { income: number[]; expenses: number[] }) {
  const y0 = 20, h = 170, b = W / 12;
  const { max, step } = niceMax(Math.max(...income, ...expenses));
  return (
    <svg viewBox="0 0 700 250" width="100%" role="img" aria-label="Income vs expenses by month">
      <Grid lo={0} max={max} step={step} y0={y0} h={h} />
      {MON.map((m, i) => {
        const bx = X0 + i * b;
        const r = income[i] - expenses[i];
        return (
          <g key={m}>
            <rect x={bx + b * 0.12} y={y0 + h - (expenses[i] / max) * h} width={b * 0.36} height={(expenses[i] / max) * h} fill="#c98787" />
            <rect x={bx + b * 0.5} y={y0 + h - (income[i] / max) * h} width={b * 0.36} height={(income[i] / max) * h} fill="#0b1f38" />
            <text x={bx + b / 2} y={y0 + h + 13} textAnchor="middle" fontSize="10" fill="#5b6472">{m}</text>
            <text x={bx + b / 2} y={y0 + h + 27} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={r < 0 ? "#a6524f" : "#3b763d"}>
              {r < 0 ? "−" : ""}{f0(Math.abs(r))}
            </text>
          </g>
        );
      })}
      <text x={X0 - 6} y={y0 + h + 27} textAnchor="end" fontSize="9" fill="#5b6472">Result</text>
      <Legend y={y0 + h + 38} items={[{ name: "Income", color: "#0b1f38" }, { name: "Expenses", color: "#c98787" }]} />
    </svg>
  );
}

export function CumulativeResultChart({ income, expenses }: { income: number[]; expenses: number[] }) {
  const y0 = 15, h = 170, b = W / 12;
  const cum: number[] = [];
  for (let i = 0; i < income.length; i++) cum.push((cum[i - 1] ?? 0) + income[i] - expenses[i]);
  const lo = Math.min(0, ...cum);
  const hi = Math.max(0, ...cum);
  const span = hi - lo || 1;
  const step = span <= 40000 ? 10000 : span <= 120000 ? 30000 : 60000;
  const loAxis = Math.floor(lo / step) * step;
  const hiAxis = Math.max(step + loAxis, Math.ceil(hi / step) * step);
  const pts = cum.map((v, i) => ({ x: X0 + i * b + b / 2, y: y0 + h - ((v - loAxis) / (hiAxis - loAxis)) * h, v }));
  return (
    <svg viewBox="0 0 700 215" width="100%" role="img" aria-label="Cumulative result by month">
      <Grid lo={loAxis} max={hiAxis} step={step} y0={y0} h={h} />
      {MON.map((m, i) => (
        <text key={m} x={X0 + i * b + b / 2} y={y0 + h + 13} textAnchor="middle" fontSize="10" fill="#5b6472">{m}</text>
      ))}
      <polyline fill="none" stroke="#4c6585" strokeWidth="2" points={pts.map((p) => `${p.x},${p.y}`).join(" ")} />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r="2.5" fill="#4c6585" />
          {(i === 0 || i === 5 || i === 11) && (
            <text x={p.x} y={p.y + (p.v < 0 ? 14 : -8)} textAnchor="middle" fontSize="9.5" fontWeight="700" fill={p.v < 0 ? "#a6524f" : "#3b763d"}>
              {p.v < 0 ? "−" : ""}{f0(Math.abs(p.v))}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function StackedMonthlyChart({ series, label }: { series: { name: string; values: number[] }[]; label: string }) {
  const y0 = 15, h = 170, b = W / 12;
  const totals = MON.map((_, i) => series.reduce((s, x) => s + x.values[i], 0));
  const { max, step } = niceMax(Math.max(...totals));
  const rows = Math.ceil(series.length / 4);
  return (
    <svg viewBox={`0 0 700 ${215 + rows * 14}`} width="100%" role="img" aria-label={label}>
      <Grid lo={0} max={max} step={step} y0={y0} h={h} />
      {MON.map((m, i) => {
        let base = 0;
        return (
          <g key={m}>
            {series.map((s, j) => {
              const v = s.values[i];
              if (v <= 0) return null;
              const rect = <rect key={s.name} x={X0 + i * b + b * 0.2} y={y0 + h - ((base + v) / max) * h} width={b * 0.6} height={(v / max) * h} fill={REPORT_PALETTE[j % REPORT_PALETTE.length]} />;
              base += v;
              return rect;
            })}
            <text x={X0 + i * b + b / 2} y={y0 + h + 13} textAnchor="middle" fontSize="10" fill="#5b6472">{m}</text>
            <text x={X0 + i * b + b / 2} y={y0 + h + 25} textAnchor="middle" fontSize="9" fontWeight="700" fill="#0b1f38">{f0(totals[i])}</text>
          </g>
        );
      })}
      {Array.from({ length: rows }, (_, r) => (
        <Legend
          key={r}
          y={y0 + h + 36 + r * 14}
          items={series.slice(r * 4, r * 4 + 4).map((s, k) => ({ name: s.name, color: REPORT_PALETTE[(r * 4 + k) % REPORT_PALETTE.length] }))}
        />
      ))}
    </svg>
  );
}
