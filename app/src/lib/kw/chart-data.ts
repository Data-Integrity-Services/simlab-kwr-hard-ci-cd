import type { NoiMonth } from "@/components/kw/trend/data";
import { shade } from "@/lib/kw/chart-style";
import type { PropertyRow } from "@/lib/kw/comparison";
import { AGE_BUCKETS, BUCKET_KEYS, COLOURS, LOAD_AGE_AMBER, LOAD_AGE_RED, LOAD_AGE_SERIES, OCCUPANCY_LABEL, RENEWAL_COLOUR, RENEWAL_STATUS, TENANT_LABEL, type RenewalStatus } from "@/lib/kw/constants";
import { columnIndex, monthKey, numberOrNull, type TableLike } from "@/lib/kw/dax";
import { formatMonth } from "@/lib/kw/format";
import type { MonthRow } from "@/lib/kw/operations";
import type { TrendRow } from "@/lib/kw/r1-visuals";
import type { ExpiringMonth } from "@/lib/kw/vacancy";

/**
 * What the charts draw: the model values from the query results, only re-shaped (BI-03, no calculations).
 * chart-data.spec.ts checks each one against the columns of its query result.
 */

/** One series: `key` is the name in a row's `values`. */
export interface ChartSeries<K extends string = string> {
    key: K;
    label: string;
    colour: string;
    /** area = gradient fill, dashed = comparison line, dots = line with a dot per month. */
    kind: "area" | "dashed" | "line" | "dots";
}

export type NoiKey = "actual" | "budget";
export const NOI_SERIES: ChartSeries<NoiKey>[] = [
    { key: "actual", label: "NOI", colour: COLOURS.actual, kind: "area" },
    { key: "budget", label: "NOI budget", colour: COLOURS.second, kind: "dashed" },
];

/** Monthly NOI against budget (Dashboard and Trend). */
export const monthlyNoi = (rows: Pick<TrendRow | NoiMonth, "month" | "preliminary" | "noi" | "noiBudget">[]): MonthRow<NoiKey>[] =>
    rows.map((r) => ({ month: r.month, preliminary: r.preliminary, values: { actual: r.noi, budget: r.noiBudget } }));

/** Trailing 12 months NOI against budget (Trend). */
export const trailingNoi = (rows: Pick<NoiMonth, "month" | "preliminary" | "noiT12" | "noiBudgetT12">[]): MonthRow<NoiKey>[] =>
    rows.map((r) => ({ month: r.month, preliminary: r.preliminary, values: { actual: r.noiT12, budget: r.noiBudgetT12 } }));

/** Occupancy: physical as an area, leased as a line; the dots by name use the same two series. */
export const OCCUPANCY_CHART: ChartSeries<"Physical" | "Leased">[] = [
    { key: "Physical", label: OCCUPANCY_LABEL.Physical, colour: COLOURS.actual, kind: "area" },
    { key: "Leased", label: OCCUPANCY_LABEL.Leased, colour: COLOURS.second, kind: "line" },
];

/** Leasing: new leases and renewals stacked, and trade-out % as lines with dots. */
export const LEASE_CHART: ChartSeries<"New" | "Renewals">[] = [
    { key: "New", label: "New leases", colour: COLOURS.actual, kind: "line" },
    { key: "Renewals", label: "Renewals", colour: COLOURS.second, kind: "line" },
];
export const TRADE_OUT_CHART: ChartSeries<"TradeOutNew" | "TradeOutRenewal" | "TradeOutBlended">[] = [
    { key: "TradeOutNew", label: "New", colour: COLOURS.second, kind: "dots" },
    { key: "TradeOutRenewal", label: "Renewal", colour: COLOURS.budget, kind: "dots" },
    { key: "TradeOutBlended", label: "Blended", colour: COLOURS.actual, kind: "dots" },
];

/** Arrears by property: current and former tenants stacked. */
export const TENANT_CHART: ChartSeries<"Current" | "Former">[] = [
    { key: "Current", label: TENANT_LABEL.current, colour: COLOURS.actual, kind: "line" },
    { key: "Former", label: TENANT_LABEL.former, colour: COLOURS.second, kind: "line" },
];

export interface AgePart {
    bucket: string;
    amount: number | null;
    colour: string;
}

/** Donut parts for one group of tenants: the model amount per age bucket, darker = older. */
export const ageParts = (values: Record<(typeof BUCKET_KEYS)[number], number | null>): AgePart[] =>
    BUCKET_KEYS.map((k, i) => ({ bucket: `${AGE_BUCKETS[i]} days`, amount: values[k], colour: i === 0 ? COLOURS.second : shade((i + 1) / BUCKET_KEYS.length) }));

/** Data trust: the limit that the hours since the last load have passed. */
export const loadAgeBand = (hours: number) => LOAD_AGE_SERIES[hours > LOAD_AGE_RED ? 2 : hours > LOAD_AGE_AMBER ? 1 : 0];

/** Vacancy outlook: leases ending per month by renewal status. */
export const RENEWAL_CHART: Pick<ChartSeries<RenewalStatus>, "key" | "label" | "colour">[] = RENEWAL_STATUS.map((s) => ({ key: s, label: s, colour: RENEWAL_COLOUR[s] }));
export const expiringRows = (rows: ExpiringMonth[]) => rows.map((r) => ({ month: r.month, name: formatMonth(r.month), values: r.counts }));

export interface Heatmap {
    months: string[];
    rows: { code: string; name: string; values: (number | null)[] }[];
    low: number;
    high: number;
}

/** Physical occupancy % by property and month, with the properties in the given order. */
export function readHeatmap(t: TableLike | undefined, order: { code: string; name: string }[]): Heatmap {
    const empty = { months: [], rows: [], low: 0, high: 1 };
    if (!t) return empty;
    const c = columnIndex(t, "PropertyCode"), m = columnIndex(t, "MonthDate"), v = columnIndex(t, "Physical");
    const cells = new Map(t.rows.map((r) => [`${String(r[c])}|${monthKey(r[m])}`, numberOrNull(r[v])]));
    const months = [...new Set(t.rows.map((r) => monthKey(r[m])).filter((k): k is string => k !== null))].sort();
    const rows = order
        .map(({ code, name }) => ({ code, name, values: months.map((k) => cells.get(`${code}|${k}`) ?? null) }))
        .filter((r) => r.values.some((x) => x !== null));
    const known = rows.flatMap((r) => r.values).filter((x): x is number => x !== null);
    return known.length === 0 ? empty : { months, rows, low: Math.min(...known), high: Math.max(...known) };
}

/** Comparison bubbles: the r3 rows with a variance % and a margin. NOI is the size; a negative NOI gets the smallest bubble. */
export function propertyBubbles(rows: PropertyRow[]): { bubbles: (PropertyRow & { size: number })[]; left: number } {
    const bubbles = rows
        .filter((r) => r.noiVariancePct !== null && r.noiMargin !== null)
        .map((r) => ({ ...r, size: Math.max(0, r.noi ?? 0) }))
        .sort((a, b) => b.size - a.size); // small bubbles on top
    return { bubbles, left: rows.length - bubbles.length };
}

/** Where the preliminary months (after the reporting month) are shaded: from the last closed month to the end. */
export function preliminaryRange(rows: { month: string; preliminary: boolean }[]): { from: string; to: string } | null {
    const first = rows.findIndex((r) => r.preliminary);
    if (first < 0) return null;
    return { from: rows[Math.max(0, first - 1)].month, to: rows[rows.length - 1].month };
}
