import type { NoiMonth } from "@/components/kw/trend/data";
import type { PropertyRow } from "@/lib/kw/comparison";
import { COLOURS } from "@/lib/kw/constants";
import type { MonthRow } from "@/lib/kw/operations";
import type { TrendRow } from "@/lib/kw/r1-visuals";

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
    { key: "actual", label: "NOI", colour: COLOURS.accent, kind: "area" },
    { key: "budget", label: "NOI budget", colour: COLOURS.actual, kind: "dashed" },
];

/** Monthly NOI against budget (Dashboard and Trend). */
export const monthlyNoi = (rows: Pick<TrendRow | NoiMonth, "month" | "preliminary" | "noi" | "noiBudget">[]): MonthRow<NoiKey>[] =>
    rows.map((r) => ({ month: r.month, preliminary: r.preliminary, values: { actual: r.noi, budget: r.noiBudget } }));

/** Trailing 12 months NOI against budget (Trend). */
export const trailingNoi = (rows: Pick<NoiMonth, "month" | "preliminary" | "noiT12" | "noiBudgetT12">[]): MonthRow<NoiKey>[] =>
    rows.map((r) => ({ month: r.month, preliminary: r.preliminary, values: { actual: r.noiT12, budget: r.noiBudgetT12 } }));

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
