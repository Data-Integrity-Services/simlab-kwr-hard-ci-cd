import { PAGE_FILTERS, PAGE_TITLE, type PageId } from "@/lib/kw/constants";
import type { Period } from "@/lib/kw/dax";
import { formatAmount, formatCount, formatMonth, formatPercent } from "@/lib/kw/format";

/** Export of what a card shows: the values already loaded, unrounded, below one line with the filters used (pure, unit tested). */

export type ExportValue = string | number | null;
/** month and date values are yyyy-mm-dd text. */
export type ValueKind = "text" | "amount" | "percent" | "count" | "number" | "month" | "date";

export interface ExportColumn<T> {
    label: string;
    kind?: ValueKind;
    value: (row: T) => ExportValue;
}

export interface ExportTable {
    columns: { label: string; kind: ValueKind }[];
    rows: ExportValue[][];
    /** Every row or column is a month on its own, so the period chosen does not apply. */
    monthly?: boolean;
}

/** One sheet of a file with several. */
export interface ExportSheet {
    name: string;
    title: string;
    table: ExportTable;
}

export const exportTable = <T>(columns: ExportColumn<T>[], rows: T[], monthly = false): ExportTable => ({
    columns: columns.map(({ label, kind = "text" }) => ({ label, kind })),
    rows: rows.map((r) => columns.map((c) => c.value(r))),
    monthly,
});

/** The value as a table cell shows it. */
export function displayValue(v: ExportValue, kind: ValueKind = "text"): string {
    if (v === null || v === "") return "—";
    if (typeof v === "string") return kind === "month" ? formatMonth(v) : v;
    if (kind === "amount") return formatAmount(v);
    if (kind === "percent") return formatPercent(v);
    return kind === "count" ? formatCount(v) : String(v);
}

export interface ExportContext {
    page: PageId;
    portfolio: string;
    property: string;
    month: string | null;
    period: Period;
}

const MONTHLY = "Monthly";
/** Null on a page without a period. */
const periodOf = (c: ExportContext, t: ExportTable): string | null => (!PAGE_FILTERS[c.page].includes("period") ? null : t.monthly ? MONTHLY : c.period);

/** "Occupancy | By property | Portfolio: All portfolios | Property: All properties | Month: Oct 2026 | Period: YTD" */
export function filterLine(title: string, c: ExportContext, t: ExportTable): string {
    const period = periodOf(c, t);
    return [
        PAGE_TITLE[c.page],
        title,
        `Portfolio: ${c.portfolio}`,
        PAGE_FILTERS[c.page].includes("property") && `Property: ${c.property}`,
        c.month && `Month: ${formatMonth(c.month)}`,
        period && `Period: ${period === MONTHLY ? "each month on its own" : period}`,
    ].filter(Boolean).join(" | ");
}

const slug = (s: string) => s.normalize("NFKD").replace(/[^\w]+/g, "-").replace(/_/g, "-").replace(/^-+|-+$/g, "");

/** page_card_portfolio_period_month, without the period on a page that has none; no card when the file is the whole page. */
export function fileName(c: ExportContext, t: ExportTable, ext: "csv" | "xlsx", card?: string): string {
    return `${[PAGE_TITLE[c.page], card, c.portfolio, periodOf(c, t), c.month?.slice(0, 7)].filter((x): x is string => !!x).map(slug).join("_")}.${ext}`;
}

/** Quoted where needed. Text that a spreadsheet would run as a formula gets a leading apostrophe; numbers are left alone. */
function csvCell(v: ExportValue): string {
    if (v === null) return "";
    if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
    const s = /^(?:[\t\r]|\s*[=+\-@])/.test(v) ? `'${v}` : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Starts with a byte order mark, so Excel reads it as UTF-8. */
export function toCsv(title: string, c: ExportContext, t: ExportTable): string {
    const lines: ExportValue[][] = [[filterLine(title, c, t)], t.columns.map((x) => x.label), ...t.rows];
    return `\uFEFF${lines.map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export interface ExportState {
    loading?: boolean;
    error?: string | boolean;
    empty?: boolean;
}

/** Null when ready to export; otherwise the reason shown as the button's title. */
export function exportDisabledReason({ loading, error, empty }: ExportState): string | null {
    if (loading) return "Export is unavailable while data is loading";
    if (error) return "Export is unavailable because loading failed";
    if (empty) return "No rows to export";
    return null;
}
