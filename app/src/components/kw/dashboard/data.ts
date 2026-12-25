import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { R1_KPI_MEASURES, columnIndex, isLastYearKey, numberOrNull, optional, r1Query, type R1KpiKey, type TableLike } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readTrend } from "@/lib/kw/r1-visuals";

export type DashboardKpis = Record<R1KpiKey, number | null> & { periodStatus: string | null };

export function readKpis(t: TableLike | undefined): DashboardKpis | null | undefined {
    if (!t) return undefined;
    if (t.rows.length === 0) return null;
    const row = t.rows[0];
    const out = {} as DashboardKpis;
    for (const key of Object.keys(R1_KPI_MEASURES) as R1KpiKey[]) out[key] = numberOrNull(isLastYearKey(key) ? optional(t, row, `kpi_${key}`) : row[columnIndex(t, `kpi_${key}`)]); // LY can be blank for every row, or not asked for (ITD)
    const s = row[columnIndex(t, "kpi_periodStatus")];
    out.periodStatus = typeof s === "string" ? s : null;
    return out;
}

/** R-1 data: one query for cards, sparklines and trend. */
export function useDashboard() {
    const { filters, pickedMonth } = useFilters();
    // Sent at once (no wait for the reporting-month lookup): no month filter unless the user picked
    // a month; the model then anchors on [Reporting month].
    const q = useKwQuery(r1Query({ ...filters, month: pickedMonth }));
    const kpis = useMemo(() => readKpis(q.table), [q.table]);
    const trend = useMemo(() => readTrend(q.table), [q.table]);
    return { kpis, trend, isLoading: q.isLoading, error: q.error };
}
