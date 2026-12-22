const MONTH_LABEL = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

/** "2026-10-01" -> "Oct 2026". */
export const formatMonth = (key: string): string => MONTH_LABEL.format(new Date(`${key}T00:00:00Z`));

/** Difference between two ratios in percentage points: 0.0063 -> "+0.6 pts". */
export function formatPoints(diff: number): string {
    const pts = Math.round(diff * 1000) / 10;
    if (pts === 0) return "0.0 pts";
    return `${pts > 0 ? "+" : "-"}${Math.abs(pts).toFixed(1)} pts`;
}

const AMOUNT = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const PERCENT = new Intl.NumberFormat("en-US", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Full dollar amount, $#,0.00 (-$1,234.56); blank shows as an em dash. */
export const formatAmount = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : AMOUNT.format(v));
/** Model format 0.0%; blank shows as an em dash. */
export const formatPercent = (v: number | null | undefined): string => {
    if (v === null || v === undefined) return "—";
    const s = PERCENT.format(v);
    return s === "-0.0%" ? "0.0%" : s; // no "-0.0%" for tiny negatives
};

/** Whole numbers, model format #,0; blank shows as an em dash. */
export const formatCount = (v: number | null | undefined): string => (v === null || v === undefined ? "—" : Math.round(v).toLocaleString("en-US"));
/** "+1.4%", "-0.2%", "0.0%". */
export const formatChangePercent = (v: number | null | undefined): string => {
    const s = formatPercent(v);
    return v !== null && v !== undefined && v > 0 && s !== "0.0%" ? `+${s}` : s;
};

/**
 * Short money for KPI cards: 71234567 -> "$71.2M", 58823.87 -> "$58.8K".
 * `signed` adds "+" for positive values (variances): "+$1.4M". Always 1 decimal for K/M/B. Never accounting brackets.
 */
export function formatMoneyShort(v: number | null | undefined, opts: { decimals?: number; signed?: boolean } = {}): string {
    if (v === null || v === undefined || !Number.isFinite(v)) return "—";
    const d = opts.decimals ?? 1;
    const a = Math.abs(v);
    const [n, unit] = a >= 1e9 ? [a / 1e9, "B"] : a >= 1e6 ? [a / 1e6, "M"] : a >= 1e3 ? [a / 1e3, "K"] : [a, ""];
    const text = n.toFixed(unit ? d : 0);
    const body = `$${text}${unit}`;
    if (Number(text) === 0) return body;
    if (v < 0) return `-${body}`;
    return opts.signed ? `+${body}` : body;
}
