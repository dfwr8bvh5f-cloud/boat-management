import { round2 } from "@/lib/money";

export { round2 };

export const MONTH_KEYS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

export const ym = (isoDate: string) => isoDate.slice(0, 7);

export function yearMonths(year: number): string[] {
  return MONTH_KEYS.map((m) => `${year}-${String(m).padStart(2, "0")}`);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}`;
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 600; m = addMonths(m, 1)) out.push(m);
  return out;
}

export function endOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

export const sum = (xs: number[]) => round2(xs.reduce((s, x) => s + x, 0));

// Letters/digits only, case- and accent-insensitive - how every name in the
// report is compared ("Roga-Li", "ROGA LI" and "roga li" are one yacht).
export function normName(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

export type NameIndex = { name: string; key: string }[];

export function buildNameIndex(names: string[]): NameIndex {
  const seen = new Set<string>();
  const out: NameIndex = [];
  for (const name of names) {
    const key = normName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, key });
  }
  // Longest first so "MA BELLE II" wins over "MA BELLE".
  return out.sort((a, b) => b.key.length - a.key.length);
}

// Exact match on the whole text first; otherwise the longest known name
// (4+ letters, to avoid accidental hits) contained in it.
export function findName(text: string | null | undefined, index: NameIndex): string | null {
  const key = normName(text);
  if (!key) return null;
  const exact = index.find((n) => n.key === key);
  if (exact) return exact.name;
  const contained = index.find((n) => n.key.length >= 4 && key.includes(n.key));
  return contained?.name ?? null;
}

const MONTH_WORDS: [RegExp, number][] = [
  [/\bjan(uary)?\b|ינואר|ιανουάριο/i, 1],
  [/\bfeb(ruary)?\b|פברואר|φεβρουάριο/i, 2],
  [/\bmar(ch)?\b|מרץ|מרס|μάρτιο/i, 3],
  [/\bapr(il)?\b|אפריל|απρίλιο/i, 4],
  [/\bmay\b|מאי|μάιο/i, 5],
  [/\bjun(e)?\b|יוני|ιούνιο/i, 6],
  [/\bjul(y)?\b|יולי|ιούλιο/i, 7],
  [/\baug(ust)?\b|אוגוסט|αύγουστο/i, 8],
  [/\bsep(t(ember)?)?\b|ספטמבר|σεπτέμβριο/i, 9],
  [/\boct(ober)?\b|אוקטובר|οκτώβριο/i, 10],
  [/\bnov(ember)?\b|נובמבר|νοέμβριο/i, 11],
  [/\bdec(ember)?\b|דצמבר|δεκέμβριο/i, 12],
];

// The service month a fee description names ("Management fees November"),
// or null when it names none. The year is the explicit one in the text, else
// the receipt year (previous year when the named month is far ahead of the
// receipt month, i.e. a December fee paid in January).
export function parseServiceMonth(description: string, receiptDate: string): string | null {
  const hit = MONTH_WORDS.find(([re]) => re.test(description));
  if (!hit) return null;
  const month = hit[1];
  const explicit = description.match(/\b(20\d{2})\b/);
  const [ry, rm] = receiptDate.split("-").map(Number);
  let year = explicit ? Number(explicit[1]) : ry;
  if (!explicit && month - rm > 6) year = ry - 1;
  return `${year}-${String(month).padStart(2, "0")}`;
}

export const pct = (part: number, whole: number): number | null => (whole > 0 ? round2((part / whole) * 100) : null);
