import { columnIndex, monthKey, numberOrNull, type TableLike } from "@/lib/kw/dax";

/** R-1 data shaping (pure, unit tested). */

export interface TrendRow {
    month: string;
    noi: number | null;
    noiBudget: number | null;
    revenue: number | null;
    opex: number | null;
    /** Properties with actuals that month (null when the query has no such column). */
    properties: number | null;
    preliminary: boolean;
}

export function readTrend(t: TableLike | undefined): TrendRow[] {
    if (!t) return [];
    const m = columnIndex(t, "MonthDate"), n = columnIndex(t, "NOI"), nb = columnIndex(t, "NOI budget");
    const r = columnIndex(t, "Total revenue"), o = columnIndex(t, "Total operating expenses"), s = columnIndex(t, "Period status");
    const pc = t.columns.some((c) => /Properties\]?$/.test(c.name)) ? columnIndex(t, "Properties") : -1;
    return t.rows
        .map((row) => ({
            month: monthKey(row[m]) ?? "",
            noi: numberOrNull(row[n]),
            noiBudget: numberOrNull(row[nb]),
            revenue: numberOrNull(row[r]),
            opex: numberOrNull(row[o]),
            properties: pc >= 0 ? numberOrNull(row[pc]) : null,
            preliminary: row[s] === "Preliminary",
        }))
        .filter((x) => x.month !== "");
}
