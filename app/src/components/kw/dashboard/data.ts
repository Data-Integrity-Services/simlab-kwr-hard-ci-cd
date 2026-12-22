import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { R1_KPI_MEASURES, columnIndex, numberOrNull, r1Query, type R1KpiKey, type TableLike } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";
import { readTrend } from "@/lib/kw/r1-visuals";

export type DashboardKpis = Record<R1KpiKey, number | null> & { periodStatus: string | null };

function readKpis(t: TableLike | undefined): DashboardKpis | undefined {
    if (!t || t.rows.length === 0) return undefined;
    const row = t.rows[0];
    const out = {} as DashboardKpis;
    for (const key of Object.keys(R1_KPI_MEASURES) as R1KpiKey[]) out[key] = numberOrNull(row[columnIndex(t, `kpi_${key}`)]);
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
    // The last trend month is the anchor month, so the label is right even before the reporting-month lookup returns.
    const shownMonth = filters.month ?? (trend.length ? trend[trend.length - 1].month : null);
    const periodLabel = `${filters.period}${shownMonth ? ` to ${formatMonth(shownMonth)}` : ""}`;
    return { kpis, trend, periodLabel, isLoading: q.isLoading, error: q.error };
}
